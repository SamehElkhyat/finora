import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { Logger } from 'nestjs-pino';
import { AppModule } from './app.module.js';
import { configureApp } from './app.setup.js';
import { AppConfig } from './common/config.js';

const app = await NestFactory.create<NestExpressApplication>(AppModule, { bufferLogs: true });
app.useLogger(app.get(Logger));
configureApp(app);
const config = app.get(AppConfig);
if (!config.isProduction) {
  const document = new DocumentBuilder().setTitle('Finora API').setVersion('1').addCookieAuth('finora_access').build();
  SwaggerModule.setup('api/docs', app, () => SwaggerModule.createDocument(app, document));
}
const { API_PORT, API_HOST } = config.env;
await (API_HOST ? app.listen(API_PORT, API_HOST) : app.listen(API_PORT));
