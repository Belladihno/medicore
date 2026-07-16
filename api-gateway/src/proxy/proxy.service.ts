import { Injectable, Logger, HttpException, HttpStatus } from '@nestjs/common';
import { HttpService } from '@nestjs/axios';
import { lastValueFrom } from 'rxjs';
import { AxiosError, AxiosRequestConfig } from 'axios';
import * as crypto from 'node:crypto';

export interface ProxyForwardOptions {
  targetUrl: string;
  method: string;
  path: string;
  headers?: Record<string, string>;
  body?: unknown;
  userId?: string;
  userRole?: string;
}

export interface ProxyResponse {
  status: number;
  data: unknown;
}

const SENSITIVE_HEADERS = new Set([
  'authorization',
  'cookie',
  'set-cookie',
  'x-user-id',
  'x-user-role',
  'host',
  'transfer-encoding',
]);

@Injectable()
export class ProxyService {
  private readonly logger = new Logger(ProxyService.name);
  private readonly maxRetries = 2;
  private readonly retryBaseDelayMs = 200;

  constructor(private readonly httpService: HttpService) {}

  async forward(options: ProxyForwardOptions): Promise<ProxyResponse> {
    const {
      targetUrl,
      method,
      path,
      headers = {},
      body,
      userId,
      userRole,
    } = options;

    this.validatePath(path);

    const url = this.buildUrl(targetUrl, path);
    const forwardedHeaders = this.buildForwardedHeaders(
      headers,
      userId,
      userRole,
    );

    const config: AxiosRequestConfig = {
      method,
      url,
      headers: forwardedHeaders,
      data: body,
    };

    return this.makeRequestWithRetry(config, options);
  }

  private validatePath(path: string): void {
    if (path.includes('..')) {
      throw new HttpException(
        {
          status: 'error',
          statusCode: HttpStatus.BAD_REQUEST,
          message: 'Invalid path',
          timestamp: new Date().toISOString(),
        },
        HttpStatus.BAD_REQUEST,
      );
    }
  }

  private buildUrl(targetUrl: string, path: string): string {
    const base = targetUrl.replace(/\/+$/, '');
    const cleanPath = path.startsWith('/') ? path : `/${path}`;
    return `${base}${cleanPath}`;
  }

  private buildForwardedHeaders(
    incomingHeaders: Record<string, string>,
    userId?: string,
    userRole?: string,
  ): Record<string, string> {
    const headers: Record<string, string> = {};

    for (const [key, value] of Object.entries(incomingHeaders)) {
      if (!SENSITIVE_HEADERS.has(key.toLowerCase())) {
        headers[key] = value;
      }
    }

    if (userId) {
      headers['x-user-id'] = userId;
    }
    if (userRole) {
      headers['x-user-role'] = userRole;
    }

    headers['x-request-id'] =
      incomingHeaders['x-request-id'] || crypto.randomUUID();

    return headers;
  }

  private async makeRequestWithRetry(
    config: AxiosRequestConfig,
    options: ProxyForwardOptions,
    attempt = 0,
  ): Promise<ProxyResponse> {
    try {
      const response = await lastValueFrom(this.httpService.request(config));

      this.logger.log(
        `${config.method?.toUpperCase()} ${config.url} -> ${response.status}`,
      );

      return {
        status: response.status,
        data: response.data,
      };
    } catch (error: unknown) {
      if (!(error instanceof AxiosError)) {
        this.logger.error(
          `Unexpected error proxying to ${config.url}`,
          error instanceof Error ? error.stack : undefined,
        );
        throw new HttpException(
          {
            status: 'error',
            statusCode: HttpStatus.INTERNAL_SERVER_ERROR,
            message: 'An unexpected error occurred',
            timestamp: new Date().toISOString(),
          },
          HttpStatus.INTERNAL_SERVER_ERROR,
        );
      }

      return this.handleAxiosError(error, config, options, attempt);
    }
  }

  private async handleAxiosError(
    error: AxiosError,
    config: AxiosRequestConfig,
    options: ProxyForwardOptions,
    attempt: number,
  ): Promise<ProxyResponse> {
    if (error.response) {
      const status = error.response.status;
      const data = error.response.data as Record<string, unknown>;

      if (status >= 400 && status < 500) {
        throw new HttpException(data, status);
      }

      if (
        status === HttpStatus.SERVICE_UNAVAILABLE &&
        attempt < this.maxRetries
      ) {
        return this.retry(config, options, attempt);
      }

      throw new HttpException(data, status);
    }

    if (this.isRetryableNetworkError(error) && attempt < this.maxRetries) {
      return this.retry(config, options, attempt);
    }

    const serviceName = this.extractServiceName(options.targetUrl);
    this.logger.warn(
      `Downstream unreachable: ${serviceName} (${error.code || error.message})`,
    );

    throw new HttpException(
      {
        status: 'error',
        statusCode: HttpStatus.SERVICE_UNAVAILABLE,
        message: `${serviceName} is currently unavailable. Please try again later.`,
        timestamp: new Date().toISOString(),
      },
      HttpStatus.SERVICE_UNAVAILABLE,
    );
  }

  private isRetryableNetworkError(error: AxiosError): boolean {
    switch (error.code) {
      case 'ECONNREFUSED':
      case 'ECONNRESET':
      case 'ETIMEDOUT':
      case 'ENOTFOUND':
      case 'EAI_AGAIN':
        return true;
      default:
        return error.message?.toLowerCase().includes('timeout') ?? false;
    }
  }

  private async retry(
    config: AxiosRequestConfig,
    options: ProxyForwardOptions,
    attempt: number,
  ): Promise<ProxyResponse> {
    const delay = this.retryBaseDelayMs * Math.pow(2, attempt);
    this.logger.warn(
      `Retry ${attempt + 1}/${this.maxRetries} for ${config.url} in ${delay}ms`,
    );
    await new Promise((resolve) => setTimeout(resolve, delay));
    return this.makeRequestWithRetry(config, options, attempt + 1);
  }

  private extractServiceName(url: string): string {
    try {
      return new URL(url).hostname;
    } catch {
      return 'downstream service';
    }
  }
}
