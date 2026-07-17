import { NestFactory } from '@nestjs/core';
import { ValidationPipe, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import helmet from 'helmet';
import compression from 'compression';
import * as crypto from 'node:crypto';
import type { Request, Response, NextFunction } from 'express';
import { AppConfig } from './config/configuration';
import { AppModule } from './app.module';
import { HttpExceptionFilter } from './filters/http-exception.filter';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);

  app.use(helmet());

  app.enableCors({
    origin: ['http://localhost:3000'],
    methods: ['GET', 'POST', 'PATCH', 'DELETE'],
    allowedHeaders: ['Content-Type', 'Authorization', 'x-request-id'],
    exposedHeaders: ['x-request-id'],
    credentials: true,
  });

  app.use((req: Request, res: Response, next: NextFunction) => {
    const requestId =
      (req.headers['x-request-id'] as string) || crypto.randomUUID();
    req.headers['x-request-id'] = requestId;
    res.setHeader('x-request-id', requestId);
    next();
  });

  app.use((req: Request, res: Response, next: NextFunction) => {
    const cl = parseInt(req.headers['content-length'] || '0', 10);
    if (cl > 1_048_576) {
      res.status(413).json({
        status: 'error',
        statusCode: 413,
        message: 'Request entity too large',
        timestamp: new Date().toISOString(),
        path: req.path,
      });
      return;
    }
    next();
  });

  const logger = new Logger('HTTP');
  app.use((req: Request, res: Response, next: NextFunction) => {
    const start = Date.now();
    const requestId = req.headers['x-request-id'] as string;
    res.on('finish', () => {
      const duration = Date.now() - start;
      logger.log(
        `${req.method} ${req.originalUrl} ${res.statusCode} ${duration}ms [${requestId}]`,
      );
    });
    next();
  });

  app.use(compression());

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );

  app.useGlobalFilters(new HttpExceptionFilter());

  app.enableShutdownHooks();

  const configService = app.get(ConfigService<AppConfig>);
  const port = configService.get<number>('port')!;

  await app.listen(port);
  Logger.log(`API Gateway running on port ${port}`, 'Bootstrap');
}
void bootstrap();
