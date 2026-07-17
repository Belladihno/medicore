import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import request from 'supertest';
import { App } from 'supertest/types';
import nock from 'nock';
import { AppModule } from './../src/app.module';
import { HttpExceptionFilter } from './../src/filters/http-exception.filter';

describe('API Gateway (e2e)', () => {
  let app: INestApplication<App>;
  let jwtService: JwtService;
  let authUrl: string;
  let patientUrl: string;
  let doctorUrl: string;
  let appointmentUrl: string;
  let notificationUrl: string;
  let recordsUrl: string;

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    );
    app.useGlobalFilters(new HttpExceptionFilter());
    await app.init();

    const config = app.get(ConfigService);
    authUrl = config.get<string>('authServiceUrl')!;
    patientUrl = config.get<string>('patientServiceUrl')!;
    doctorUrl = config.get<string>('doctorServiceUrl')!;
    appointmentUrl = config.get<string>('appointmentServiceUrl')!;
    notificationUrl = config.get<string>('notificationServiceUrl')!;
    recordsUrl = config.get<string>('recordsServiceUrl')!;
    jwtService = app.get(JwtService);

    nock.disableNetConnect();
    nock.enableNetConnect(/127\.0\.0\.1|localhost/);
  });

  beforeEach(() => {
    nock.cleanAll();
  });

  afterAll(async () => {
    nock.cleanAll();
    nock.restore();
    await app.close();
  }, 15000);

  const patientToken = () =>
    jwtService.sign({ sub: 'patient-uuid', role: 'patient' });
  const doctorToken = () =>
    jwtService.sign({ sub: 'doctor-uuid', role: 'doctor' });

  const signToken = (payload: Record<string, unknown>, secret?: string) => {
    const svc = secret ? new JwtService({ secret }) : jwtService;
    return svc.sign(payload);
  };

  describe('Public routes', () => {
    it('POST /auth/register passes without token', async () => {
      nock(authUrl)
        .post('/auth/register', { email: 'a@b.com', password: 'secret' })
        .reply(201, { id: 'user-1' });

      const res = await request(app.getHttpServer())
        .post('/auth/register')
        .send({ email: 'a@b.com', password: 'secret' })
        .expect(201);

      expect(res.body).toEqual({ id: 'user-1' });
    });

    it('POST /auth/login passes without token', async () => {
      nock(authUrl)
        .post('/auth/login', { email: 'a@b.com', password: 'secret' })
        .reply(200, { accessToken: 'jwt' });

      const res = await request(app.getHttpServer())
        .post('/auth/login')
        .send({ email: 'a@b.com', password: 'secret' })
        .expect(200);

      expect(res.body).toEqual({ accessToken: 'jwt' });
    });

    it('POST /auth/refresh passes without token', async () => {
      nock(authUrl)
        .post('/auth/refresh', { refreshToken: 'rt' })
        .reply(200, { accessToken: 'new-jwt' });

      const res = await request(app.getHttpServer())
        .post('/auth/refresh')
        .send({ refreshToken: 'rt' })
        .expect(200);

      expect(res.body).toEqual({ accessToken: 'new-jwt' });
    });

    it('GET /health returns 200 when all services are healthy', async () => {
      nock(authUrl).get('/health').reply(200, { status: 'ok' });
      nock(patientUrl).get('/health').reply(200, { status: 'ok' });
      nock(doctorUrl).get('/health').reply(200, { status: 'ok' });
      nock(appointmentUrl).get('/health').reply(200, { status: 'ok' });
      nock(notificationUrl).get('/health').reply(200, { status: 'ok' });
      nock(recordsUrl).get('/health').reply(200, { status: 'ok' });

      const res = await request(app.getHttpServer()).get('/health').expect(200);

      expect(res.body.status).toBe('ok');
      expect(res.body.message).toBe('All services healthy');
    });

    it('GET /health returns 503 when a service is down', async () => {
      nock(authUrl).get('/health').reply(200);
      nock(patientUrl).get('/health').reply(200);
      nock(doctorUrl).get('/health').reply(503);
      nock(appointmentUrl).get('/health').reply(200);
      nock(notificationUrl).get('/health').reply(200);
      nock(recordsUrl).get('/health').reply(200);

      const res = await request(app.getHttpServer()).get('/health').expect(503);

      expect(res.body.status).toBe('error');
      expect(res.body.statusCode).toBe(503);
      expect(res.body.message).toContain('Doctor Service');
    });
  });

  describe('Protected routes', () => {
    it('POST /auth/logout returns 401 without token', async () => {
      await request(app.getHttpServer()).post('/auth/logout').expect(401);
    });

    it('GET /patients/:id returns 401 without token', async () => {
      await request(app.getHttpServer()).get('/patients/123').expect(401);
    });

    it('POST /appointments/book returns 401 without token', async () => {
      await request(app.getHttpServer())
        .post('/appointments/book')
        .send({ doctorId: 'doc-1' })
        .expect(401);
    });

    it('returns 401 with an invalid JWT signature', async () => {
      const badToken = signToken(
        { sub: 'u-1', role: 'patient' },
        'different-secret-not-matching',
      );

      await request(app.getHttpServer())
        .post('/auth/logout')
        .set('Authorization', `Bearer ${badToken}`)
        .expect(401);
    });

    it('returns 401 with an expired JWT', async () => {
      const expiredToken = jwtService.sign(
        { sub: 'u-1', role: 'patient' },
        { expiresIn: -1 },
      );

      await request(app.getHttpServer())
        .post('/auth/logout')
        .set('Authorization', `Bearer ${expiredToken}`)
        .expect(401);
    });

    it('returns 401 with a malformed Authorization header', async () => {
      await request(app.getHttpServer())
        .post('/auth/logout')
        .set('Authorization', 'NotBearer token')
        .expect(401);
    });
  });

  describe('Role-based access control', () => {
    it('allows patient to book an appointment', async () => {
      nock(appointmentUrl)
        .post('/appointments/book', { doctorId: 'doc-1' })
        .reply(201, { id: 'apt-1' });

      const res = await request(app.getHttpServer())
        .post('/appointments/book')
        .set('Authorization', `Bearer ${patientToken()}`)
        .send({ doctorId: 'doc-1' })
        .expect(201);

      expect(res.body).toEqual({ id: 'apt-1' });
    });

    it('blocks patient from completing an appointment (doctor only)', async () => {
      await request(app.getHttpServer())
        .patch('/appointments/1/complete')
        .set('Authorization', `Bearer ${patientToken()}`)
        .expect(403);
    });

    it('allows doctor to complete an appointment', async () => {
      nock(appointmentUrl)
        .patch('/appointments/1/complete', { notes: 'All good' })
        .reply(200, { id: 'apt-1', status: 'completed' });

      const res = await request(app.getHttpServer())
        .patch('/appointments/1/complete')
        .set('Authorization', `Bearer ${doctorToken()}`)
        .send({ notes: 'All good' })
        .expect(200);

      expect(res.body.status).toBe('completed');
    });

    it('allows patient or doctor to cancel an appointment', async () => {
      nock(appointmentUrl)
        .patch('/appointments/1/cancel', { reason: 'Sick' })
        .reply(200, { id: 'apt-1', status: 'cancelled' });

      const res = await request(app.getHttpServer())
        .patch('/appointments/1/cancel')
        .set('Authorization', `Bearer ${patientToken()}`)
        .send({ reason: 'Sick' })
        .expect(200);

      expect(res.body.status).toBe('cancelled');
    });

    it('blocks patient from creating a doctor profile', async () => {
      await request(app.getHttpServer())
        .post('/doctors')
        .set('Authorization', `Bearer ${patientToken()}`)
        .send({ name: 'Dr. X' })
        .expect(403);
    });

    it('allows doctor to create a doctor profile', async () => {
      nock(doctorUrl)
        .post('/doctors', { name: 'Dr. X' })
        .reply(201, { id: 'doc-1' });

      const res = await request(app.getHttpServer())
        .post('/doctors')
        .set('Authorization', `Bearer ${doctorToken()}`)
        .send({ name: 'Dr. X' })
        .expect(201);

      expect(res.body).toEqual({ id: 'doc-1' });
    });
  });

  describe('Proxy error handling', () => {
    it('forwards 4xx from downstream as-is', async () => {
      nock(authUrl)
        .post('/auth/login', { email: 'x@y.com', password: 'wrong' })
        .reply(401, { status: 'error', message: 'Invalid credentials' });

      const res = await request(app.getHttpServer())
        .post('/auth/login')
        .send({ email: 'x@y.com', password: 'wrong' })
        .expect(401);

      expect(res.body.message).toBe('Invalid credentials');
    });

    it('returns 503 when downstream times out', async () => {
      nock(authUrl).post('/auth/login').delay(6000).reply(200);

      const res = await request(app.getHttpServer())
        .post('/auth/login')
        .send({ email: 'a@b.com', password: 'secret' })
        .expect(503);

      expect(res.body.status).toBe('error');
      expect(res.body.statusCode).toBe(503);
    }, 25000);

    it('returns 503 when downstream is unreachable', async () => {
      nock(authUrl).post('/auth/login').replyWithError('ECONNREFUSED');

      const res = await request(app.getHttpServer())
        .post('/auth/login')
        .send({ email: 'a@b.com', password: 'secret' })
        .expect(503);

      expect(res.body.status).toBe('error');
      expect(res.body.statusCode).toBe(503);
    });
  });

  describe('Identity forwarding', () => {
    it('forwards x-user-id and x-user-role headers to downstream', async () => {
      nock(appointmentUrl)
        .post('/appointments/book', { doctorId: 'doc-1' })
        .matchHeader('x-user-id', 'patient-uuid')
        .matchHeader('x-user-role', 'patient')
        .reply(201, { id: 'apt-1' });

      await request(app.getHttpServer())
        .post('/appointments/book')
        .set('Authorization', `Bearer ${patientToken()}`)
        .send({ doctorId: 'doc-1' })
        .expect(201);
    });

    it('does not forward client-provided x-user-id', async () => {
      nock(appointmentUrl)
        .post('/appointments/book', { doctorId: 'doc-1' })
        .matchHeader('x-user-id', 'patient-uuid')
        .reply(201, { id: 'apt-1' });

      await request(app.getHttpServer())
        .post('/appointments/book')
        .set('Authorization', `Bearer ${patientToken()}`)
        .set('x-user-id', 'injected-uuid')
        .send({ doctorId: 'doc-1' })
        .expect(201);
    });
  });

  describe('Public routes error shape', () => {
    it('returns 404 in uniform shape for unknown routes', async () => {
      const res = await request(app.getHttpServer())
        .get('/nonexistent')
        .expect(404);

      expect(res.body).toMatchObject({
        status: 'error',
        statusCode: 404,
        message: expect.any(String),
        timestamp: expect.any(String),
        path: '/nonexistent',
      });
    });
  });
});
