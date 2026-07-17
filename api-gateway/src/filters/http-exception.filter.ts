import {
  ExceptionFilter,
  Catch,
  ArgumentsHost,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import type { Request, Response } from 'express';

@Catch()
export class HttpExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(HttpExceptionFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();
    const request = ctx.getRequest<Request>();

    const body: Record<string, unknown> = {
      status: 'error',
      statusCode: HttpStatus.INTERNAL_SERVER_ERROR,
      message: 'Internal server error',
      timestamp: new Date().toISOString(),
      path: request.path,
    };

    if (exception instanceof HttpException) {
      const status = exception.getStatus();
      const exceptionResponse = exception.getResponse();

      if (this.isObject(exceptionResponse)) {
        Object.assign(body, exceptionResponse);
      } else {
        body.message = exceptionResponse;
      }

      body.statusCode = body.statusCode || status;
      body.status = body.status || 'error';
      body.timestamp = body.timestamp || new Date().toISOString();
      body.path = request.path;

      response.status(status).json(body);

      if (status >= 500) {
        this.logger.error(
          `${request.method} ${request.path} -> ${status}`,
          exception.stack,
        );
      }

      return;
    }

    if (exception instanceof Error) {
      this.logger.error(
        `Unhandled exception: ${request.method} ${request.path}`,
        exception.stack,
      );
    } else {
      this.logger.error(
        `Unknown exception type: ${request.method} ${request.path}`,
      );
    }

    response.status(HttpStatus.INTERNAL_SERVER_ERROR).json(body);
  }

  private isObject(value: unknown): value is Record<string, unknown> {
    return Object.prototype.toString.call(value) === '[object Object]';
  }
}
