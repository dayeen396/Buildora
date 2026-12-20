import 'reflect-metadata';

import { NestFactory } from '@nestjs/core';
import cookieParser from 'cookie-parser';
import { Logger } from 'nestjs-pino';

import { AppModule } from './app.module';
import { AppConfigService } from './common/config/app-config.service';
import { setupOpenApi } from './swagger';

async function bootstrap(): Promise<void> {
  const app = await NestFactory.create(AppModule, { bufferLogs: true });

  const logger = app.get(Logger);
  app.useLogger(logger);

  const config = app.get(AppConfigService);

  app.use(cookieParser());
  app.enableCors({
    origin: config.allowedOrigins,
    credentials: true,
  });

  if (!config.isProduction) {
    setupOpenApi(app);
  }

  app.enableShutdownHooks();

  await app.listen(config.port);
  logger.log(`Buildora API listening on port ${config.port}`);
}

void bootstrap();
