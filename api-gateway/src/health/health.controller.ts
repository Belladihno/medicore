import { Controller, Get, HttpException, HttpStatus } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { HttpService } from '@nestjs/axios';
import { lastValueFrom } from 'rxjs';
import { AppConfig } from '../config/configuration';
import { Public } from '../auth/public.decorator';

interface ServiceCheck {
  name: string;
  url: string;
}

@Controller('health')
export class HealthController {
  private readonly checks: ServiceCheck[];

  constructor(
    private readonly httpService: HttpService,
    private readonly configService: ConfigService<AppConfig>,
  ) {
    this.checks = [
      {
        name: 'Auth Service',
        url: `${this.configService.get<string>('authServiceUrl')!}/health`,
      },
      {
        name: 'Patient Service',
        url: `${this.configService.get<string>('patientServiceUrl')!}/health`,
      },
      {
        name: 'Doctor Service',
        url: `${this.configService.get<string>('doctorServiceUrl')!}/health`,
      },
      {
        name: 'Appointment Service',
        url: `${this.configService.get<string>('appointmentServiceUrl')!}/health`,
      },
      {
        name: 'Notification Service',
        url: `${this.configService.get<string>('notificationServiceUrl')!}/health`,
      },
      {
        name: 'Medical Records Service',
        url: `${this.configService.get<string>('recordsServiceUrl')!}/health`,
      },
    ];
  }

  @Get()
  @Public()
  async check() {
    const results = await Promise.allSettled(
      this.checks.map(({ url }) => lastValueFrom(this.httpService.get(url))),
    );

    const unhealthy = results
      .map((r, i) => (r.status === 'rejected' ? this.checks[i].name : null))
      .filter((n): n is string => n !== null);

    if (unhealthy.length > 0) {
      throw new HttpException(
        {
          status: 'error',
          statusCode: HttpStatus.SERVICE_UNAVAILABLE,
          message: `Unhealthy: ${unhealthy.join(', ')}`,
          timestamp: new Date().toISOString(),
        },
        HttpStatus.SERVICE_UNAVAILABLE,
      );
    }

    return {
      status: 'ok',
      statusCode: HttpStatus.OK,
      message: 'All services healthy',
      timestamp: new Date().toISOString(),
    };
  }
}
