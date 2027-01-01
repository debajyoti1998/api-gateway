import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule } from './app.module';
import { configureApp } from './app-setup';

async function bootstrap() {
  // bodyParser is disabled globally so the proxy can pipe the raw request
  // stream upstream; configureApp() re-enables it only for /admin.
  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    bodyParser: false,
  });

  configureApp(app);

  // Flush in-flight work and close DB/proxy on SIGTERM/SIGINT.
  app.enableShutdownHooks();

  const config = app.get(ConfigService);
  const port = config.get<number>('port')!;
  await app.listen(port, '0.0.0.0');

  const logger = new Logger('Bootstrap');
  logger.log(`API Gateway listening on http://localhost:${port}`);
  logger.log(`Dashboard:  http://localhost:${port}/dashboard`);
  logger.log(`Health:     http://localhost:${port}/health`);
}

bootstrap();
