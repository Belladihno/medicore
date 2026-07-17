import { Controller, Get, Patch, Param, Body, Req, Res } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Request, Response } from 'express';
import { AppConfig } from '../config/configuration';
import { ProxyService } from '../proxy/proxy.service';
import { Roles } from '../auth/roles.decorator';

@Controller('patients')
export class PatientController {
  private readonly targetUrl: string;

  constructor(
    private readonly proxyService: ProxyService,
    private readonly configService: ConfigService<AppConfig>,
  ) {
    this.targetUrl = this.configService.get<string>('patientServiceUrl')!;
  }

  @Get(':id')
  @Roles('patient', 'doctor')
  async getPatient(
    @Param('id') id: string,
    @Req() request: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const result = await this.proxyService.forward({
      targetUrl: this.targetUrl,
      method: 'GET',
      path: request.originalUrl,
      headers: request.headers as Record<string, string>,
      userId: request.user?.sub,
      userRole: request.user?.role,
    });
    res.status(result.status);
    return result.data;
  }

  @Patch(':id')
  @Roles('patient')
  async updatePatient(
    @Param('id') id: string,
    @Body() body: unknown,
    @Req() request: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const result = await this.proxyService.forward({
      targetUrl: this.targetUrl,
      method: 'PATCH',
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
