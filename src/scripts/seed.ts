/**
 * Seeds a demo route and an API key so you can try the gateway immediately.
 * Run with: npm run seed
 */
import 'reflect-metadata';
import { randomBytes, createHash } from 'crypto';
import { DataSource } from 'typeorm';
import { ApiKey } from '../entities/api-key.entity';
import { RequestLog } from '../entities/request-log.entity';
import { Route } from '../entities/route.entity';

function env(name: string, fallback: string): string {
  return process.env[name] ?? fallback;
}

async function main() {
  const ds = new DataSource({
    type: 'postgres',
    host: env('DB_HOST', 'localhost'),
    port: parseInt(env('DB_PORT', '5432'), 10),
    username: env('DB_USERNAME', 'gateway'),
    password: env('DB_PASSWORD', 'gateway'),
    database: env('DB_NAME', 'gateway'),
    entities: [Route, ApiKey, RequestLog],
    synchronize: true,
  });

  await ds.initialize();
  const routes = ds.getRepository(Route);
  const keys = ds.getRepository(ApiKey);

  // Demo route: anything under /demo is proxied to httpbin.org (a public echo service).
  const prefix = '/demo';
  let route = await routes.findOne({ where: { pathPrefix: prefix } });
  if (!route) {
    route = await routes.save(
      routes.create({
        name: 'Demo (httpbin)',
        pathPrefix: prefix,
        upstreamUrl: 'https://httpbin.org',
        stripPrefix: true,
        isPublic: false,
        active: true,
      }),
    );
    console.log(`Created route ${prefix} -> https://httpbin.org`);
  } else {
    console.log(`Route ${prefix} already exists`);
  }

  // Demo API key.
  const secret = 'gw_' + randomBytes(24).toString('hex');
  await keys.save(
    keys.create({
      name: 'Demo key',
      keyHash: createHash('sha256').update(secret).digest('hex'),
      keyPrefix: secret.slice(0, 10),
      rateLimitPerMinute: 60,
    }),
  );

  console.log('\n=== Demo API key (save this — it is shown only once) ===');
  console.log(secret);
  console.log('\nTry it:');
  console.log(
    `  curl -H "x-api-key: ${secret}" http://localhost:${env('PORT', '3000')}/demo/get`,
  );

  await ds.destroy();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
