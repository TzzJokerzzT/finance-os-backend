import 'reflect-metadata';
import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module.js';
import { API_PREFIX, configureApp } from './app.setup.js';
import { AppConfig } from './shared/infrastructure/config/app-config.js';
import { DOCS_PATH } from './shared/presentation/http/swagger/setup-swagger.js';

async function bootstrap(): Promise<void> {
  const app = await NestFactory.create(AppModule);
  configureApp(app);

  const config = app.get(AppConfig);
  await app.listen(config.port, '0.0.0.0');

  Logger.log(
    `FinanceOS API escuchando en http://localhost:${config.port}/${API_PREFIX}`,
    'Bootstrap',
  );

  if (config.swaggerEnabled) {
    Logger.log(
      `Swagger UI disponible en http://localhost:${config.port}/${DOCS_PATH}`,
      'Bootstrap',
    );
  }
}

bootstrap().catch((error: unknown) => {
  console.error('No se pudo iniciar la API:', error);
  process.exitCode = 1;
});
