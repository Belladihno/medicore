import { Controller, Post, Body, Req, Res } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Request, Response } from 'express';
import { AppConfig } from '../config/configuration';
import { ProxyService } from '../proxy/proxy.service';
import { Public } from '../auth/public.decorator';

@Controller('auth')
export class AuthController {
  private readonly targetUrl: string;

  constructor(
    private readonly proxyService: ProxyService,
    private readonly configService: ConfigService<AppConfig>,
  ) {
    this.targetUrl = this.configService.get<string>('authServiceUrl')!;
  }

  @Post('register')
  @Public()
  async register(
    @Body() body: unknown,
    @Req() request: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const result = await this.proxyService.forward({
      targetUrl: this.targetUrl,
      method: 'POST',
      path: request.originalUrl,
      headers: request.headers as Record<string, string>,
      body,
    });
    res.status(result.status);
    return result.data;
  }

  @Post('login')
  @Public()
  async login(
    @Body() body: unknown,
    @Req() request: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const result = await this.proxyService.forward({
      targetUrl: this.targetUrl,
      method: 'POST',
      path: request.originalUrl,
      headers: request.headers as Record<string, string>,
      body,
    });
    res.status(result.status);
    return result.data;
  }

  @Post('refresh')
  @Public()
  async refresh(
    @Body() body: unknown,
    @Req() request: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const result = await this.proxyService.forward({
      targetUrl: this.targetUrl,
      method: 'POST',
      path: request.originalUrl,
      headers: request.headers as Record<string, string>,
      body,
    });
    res.status(result.status);
    return result.data;
  }

  @Post('logout')
  async logout(
    @Body() body: unknown,
    @Req() request: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const result = await this.proxyService.forward({
      targetUrl: this.targetUrl,
      method: 'POST',
      path: request.originalUrl,
      headers: request.headers as Record<string, string>,
      body,
      userId: request.user?.sub,
      userRole: request.user?.role,
    });
    res.status(result.status);
    return result.data;
  }
}
