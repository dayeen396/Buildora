import 'reflect-metadata';

import { NestFactory } from '@nestjs/core';
import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { AppModule } from '../app.module';
import { buildOpenApiDocument } from '../swagger';

async function generateOpenApi(): Promise<void> {
  const app = await NestFactory.create(AppModule, {
    logger: false,
    abortOnError: true,
  });
  const document = buildOpenApiDocument(app);
  const outputPath = resolve(__dirname, '../../openapi.json');
  writeFileSync(outputPath, `${JSON.stringify(document, null, 2)}\n`, 'utf8');
  await app.close();
  process.stdout.write(`OpenAPI spec written to ${outputPath}\n`);
}

void generateOpenApi();
