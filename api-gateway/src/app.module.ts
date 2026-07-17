import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import Joi from 'joi';
import configuration from './config/configuration';
import { ProxyModule } from './proxy/proxy.module';
import { AuthModule } from './auth/auth.module';
import { RoutesModule } from './routes/routes.module';
import { HealthModule } from './health/health.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      load: [configuration],
      validationSchema: Joi.object({
        PORT: Joi.number().port().default(3000),
        JWT_SECRET: Joi.string().min(32).required().messages({
          'string.min': 'JWT_SECRET must be at least 32 characters long',
          'any.required': 'JWT_SECRET is required',
        }),
        AUTH_SERVICE_URL: Joi.string().uri().required(),
        PATIENT_SERVICE_URL: Joi.string().uri().required(),
        DOCTOR_SERVICE_URL: Joi.string().uri().required(),
        APPOINTMENT_SERVICE_URL: Joi.string().uri().required(),
        NOTIFICATION_SERVICE_URL: Joi.string().uri().required(),
        RECORDS_SERVICE_URL: Joi.string().uri().required(),
      }),
    }),
    ProxyModule,
    AuthModule,
    RoutesModule,
    HealthModule,
  ],
})
export class AppModule {}
