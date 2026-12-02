import 'reflect-metadata';
import { type ArgumentsHost, Catch, type ExceptionFilter, HttpException, Logger, Module } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import express, { type Response } from 'express';
import helmet from 'helmet';
import { Database } from '@darb/database';
import { Administration } from './admin';
import { Auth } from './auth';
import { TransportBooking } from './booking';
import { AdminController, AuthController, BookingController, GroupsController, HealthController,
  NotificationsController, OperatorController, TrackingController } from './controllers';
import { Groups } from './groups';
import { Operator } from './operator';
import { Documents } from './storage';
import { Tracking } from './tracking';
import { installMetrics } from './metrics';

@Module({
  controllers: [HealthController, AuthController, BookingController, OperatorController, GroupsController,
    TrackingController, NotificationsController, AdminController],
  providers: [{ provide: Database, useFactory: () => new Database() }, Auth, TransportBooking, Operator, Groups, Tracking, Documents, Administration],
})
class ApiModule {}

@Catch()
class PublicErrors implements ExceptionFilter {
  catch(error: unknown, host: ArgumentsHost) {
    const response = host.switchToHttp().getResponse<Response>();
    if (error instanceof HttpException) {
      const result = error.getResponse();
      response.status(error.getStatus()).json(typeof result === 'object' && 'code' in result
        ? result : { code: error.getStatus() === 404 ? 'not_found' : 'request_failed' });
      return;
    }
    const code = error && typeof error === 'object' && 'code' in error && /^[A-Z0-9]{5}$/.test(String(error.code)) ? error.code : undefined;
    new Logger('API').error(`Unhandled request error${code ? ` (${code})` : ''}`);
    response.status(500).json({ code: 'internal_error' });
  }
}

export async function createApi(quiet = false) {
  const app = await NestFactory.create<NestExpressApplication>(ApiModule, { logger: quiet ? false : ['error','warn','log'], bodyParser: false });
  app.setGlobalPrefix('v1');
  if (process.env.TRUST_PROXY_HOPS) app.set('trust proxy', Number(process.env.TRUST_PROXY_HOPS));
  app.use(helmet());
  app.use((_request: express.Request, response: express.Response, next: express.NextFunction) => {
    response.setHeader('Cache-Control', 'no-store');
    next();
  });
  const server = app.getHttpAdapter().getInstance() as express.Application;
  installMetrics(server);
  app.use('/v1/operator/organizations/:org/documents', express.json({ limit: '7mb' }));
  app.use(express.json({ limit: '96kb' }));
  app.useGlobalFilters(new PublicErrors());
  const settings = new DocumentBuilder().setTitle('DARB API').setVersion('1').addBearerAuth().build();
  const spec = SwaggerModule.createDocument(app, settings);
  server.get('/v1/openapi.json', (_request, response) => response.json(spec));
  await app.init();
  const sockets = app.get(Tracking).sockets(app.getHttpServer());
  return { app, db: app.get(Database), close: async () => {
    for (const socket of sockets.clients) socket.terminate();
    sockets.close();
    await app.close();
    await app.get(Database).close();
  } };
}
