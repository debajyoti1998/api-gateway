import { ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NestExpressApplication } from '@nestjs/platform-express';
import { json, raw, urlencoded } from 'express';
import helmet from 'helmet';
import { AllExceptionsFilter } from './common/all-exceptions.filter';

/**
 * Shared runtime configuration applied to the Nest app. Used by both the real
 * bootstrap (main.ts) and the e2e tests so they behave identically.
 *
 * The app must be created with `{ bodyParser: false }` — body parsing is
 * re-enabled ONLY for /admin so the proxy can stream raw request bodies.
 */
export function configureApp(app: NestExpressApplication): void {
  const config = app.get(ConfigService);

  // Correct client IPs when running behind a trusted load balancer.
  app.set('trust proxy', config.get<boolean>('trustProxy'));

  // Secure response headers. CSP is disabled because the single-file dashboard
  // uses inline styles/scripts; the other headers (HSTS, noSniff, frameguard…)
  // still apply.
  app.use(helmet({ contentSecurityPolicy: false }));

  // The Stripe webhook needs the RAW body to verify its signature, so register
  // it BEFORE the JSON parsers below.
  app.use('/billing/webhook', raw({ type: '*/*' }));

  // Parse bodies for the admin and developer APIs only (with a size limit);
  // the gateway proxy path keeps the raw, unparsed request stream.
  const limit = config.get<string>('bodyLimit');
  for (const base of ['/admin', '/developer']) {
    app.use(base, json({ limit }));
    app.use(base, urlencoded({ extended: true, limit }));
  }

  app.enableCors();

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );

  app.useGlobalFilters(new AllExceptionsFilter());
}
