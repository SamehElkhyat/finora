import type { NestExpressApplication } from '@nestjs/platform-express';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';
import { AppConfig } from './common/config.js';
import { CLIENT_HEADER } from './common/http.js';

/** Shared by the server and the integration tests, so both run the same stack. */
export function configureApp(app: NestExpressApplication): NestExpressApplication {
  const { env } = app.get(AppConfig);
  app.set('trust proxy', env.TRUST_PROXY_HOPS);
  app.set('query parser', 'simple');
  app.setGlobalPrefix('api/v1');
  app.use(helmet());
  app.use(cookieParser());
  app.useBodyParser('json', { limit: '200kb' });
  app.enableCors({ origin: env.WEB_ORIGIN, credentials: true, allowedHeaders: ['content-type', CLIENT_HEADER, 'idempotency-key'] });
  app.enableShutdownHooks();
  return app;
}
