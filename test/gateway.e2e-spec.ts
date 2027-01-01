/**
 * End-to-end tests for the gateway. These boot the real Nest app (with the same
 * configureApp() used in production) against a Postgres database and a small
 * local "upstream" HTTP server, then drive it over HTTP with supertest.
 *
 * Requires a reachable Postgres. See README "Running the tests".
 */
import { INestApplication } from '@nestjs/common';
import { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { createServer, Server } from 'http';
import { AddressInfo } from 'net';
import request from 'supertest';
import { DataSource } from 'typeorm';

const ADMIN = 'test-admin-token';

// Configure the app to use the test database and behave deterministically.
process.env.ADMIN_TOKEN = ADMIN;
process.env.DB_HOST = process.env.TEST_DB_HOST ?? 'localhost';
process.env.DB_PORT = process.env.TEST_DB_PORT ?? '55433';
process.env.DB_USERNAME = 'gateway';
process.env.DB_PASSWORD = 'gateway';
process.env.DB_NAME = 'gateway_test';
process.env.DB_SYNCHRONIZE = 'true';
process.env.ROUTE_CACHE_TTL_MS = '0'; // always read fresh routes
process.env.ENCRYPTION_KEY = 'test-encryption-key';
process.env.JWT_SECRET = 'test-jwt-secret';
process.env.AUTH_THROTTLE_LIMIT = '50'; // high enough for the suite; a dedicated test trips it
process.env.ALLOW_PRIVATE_UPSTREAMS = 'true'; // tests use a local upstream; SSRF logic tested separately

// Import AFTER env is set so configuration() reads the test values.
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/app-setup';
import { MailerService } from '../src/common/mailer.service';
import { assertSafeUpstreamUrl, isBlockedIp } from '../src/common/ssrf';

// SSRF validation is pure logic — test it directly (no app/DB needed).
describe('SSRF upstream validation', () => {
  const block = (u: string) =>
    expect(assertSafeUpstreamUrl(u, false)).rejects.toThrow();
  const allow = (u: string) =>
    expect(assertSafeUpstreamUrl(u, false)).resolves.toBeUndefined();

  it('blocks private, loopback, link-local and metadata addresses', async () => {
    await block('http://127.0.0.1');
    await block('http://169.254.169.254/latest/meta-data'); // cloud metadata
    await block('http://10.0.0.5');
    await block('http://192.168.1.1');
    await block('http://172.16.0.1');
    await block('http://[::1]');
    await block('http://localhost:5432');
  });

  it('blocks non-http(s) schemes', async () => {
    await block('file:///etc/passwd');
    await block('ftp://example.com');
    await block('gopher://127.0.0.1');
  });

  it('allows public IP literals', async () => {
    await allow('http://1.1.1.1');
    await allow('https://8.8.8.8');
  });

  it('allows anything (scheme aside) when private upstreams are permitted', async () => {
    await expect(
      assertSafeUpstreamUrl('http://127.0.0.1', true),
    ).resolves.toBeUndefined();
  });

  it('classifies IPs correctly', () => {
    expect(isBlockedIp('127.0.0.1')).toBe(true);
    expect(isBlockedIp('169.254.169.254')).toBe(true);
    expect(isBlockedIp('1.1.1.1')).toBe(false);
    expect(isBlockedIp('::1')).toBe(true);
  });
});

// Captures "sent" emails so tests can read verification/reset tokens from them.
const sentMails: { to: string; subject: string; text: string }[] = [];
const fakeMailer = {
  send: async (mail: { to: string; subject: string; text: string }) => {
    sentMails.push(mail);
  },
};
const lastTokenFor = (kind: 'verify' | 'reset', to: string): string => {
  const mail = [...sentMails].reverse().find((m) => m.to === to);
  return new RegExp(`${kind}=([a-f0-9]+)`).exec(mail?.text ?? '')?.[1] ?? '';
};

describe('API Gateway (e2e)', () => {
  let app: INestApplication;
  let http: ReturnType<typeof request>;
  let upstream: Server;
  let upstreamUrl: string;
  let lastUpstreamHeaders: Record<string, string | string[] | undefined> = {};

  beforeAll(async () => {
    // A tiny upstream that echoes back what it received.
    upstream = createServer((req, res) => {
      lastUpstreamHeaders = req.headers;
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ method: req.method, url: req.url }));
    });
    await new Promise<void>((resolve) => upstream.listen(0, resolve));
    upstreamUrl = `http://127.0.0.1:${(upstream.address() as AddressInfo).port}`;

    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(MailerService)
      .useValue(fakeMailer)
      .compile();

    app = moduleRef.createNestApplication<NestExpressApplication>({
      bodyParser: false,
    });
    configureApp(app as NestExpressApplication);
    await app.init();
    http = request(app.getHttpServer());

    // Start each run from a clean slate.
    const ds = app.get(DataSource);
    await ds.query(
      'TRUNCATE "routes", "api_keys", "request_logs" RESTART IDENTITY CASCADE',
    );
  });

  afterAll(async () => {
    await app?.close();
    await new Promise<void>((resolve) => upstream.close(() => resolve()));
  });

  const createRoute = (body: Record<string, unknown>) =>
    http.post('/admin/routes').set('x-admin-token', ADMIN).send(body);

  const createKey = (body: Record<string, unknown>) =>
    http.post('/admin/keys').set('x-admin-token', ADMIN).send(body);

  it('GET /health reports the database is up', async () => {
    const res = await http.get('/health').expect(200);
    expect(res.body.status).toBe('ok');
    expect(res.body.db).toBe('up');
  });

  it('rejects admin calls without the admin token', async () => {
    await http.get('/admin/routes').expect(401);
  });

  it('allows admin calls with the admin token', async () => {
    await http.get('/admin/routes').set('x-admin-token', ADMIN).expect(200);
  });

  it('validates route input', async () => {
    await createRoute({ name: 'bad', pathPrefix: 'no-slash', upstreamUrl: 'nope' })
      .expect(400);
  });

  it('rejects a proxied request with no API key (401)', async () => {
    await createRoute({
      name: 'Echo',
      pathPrefix: '/echo',
      upstreamUrl: upstreamUrl,
      stripPrefix: true,
    }).expect(201);

    await http.get('/echo/thing').expect(401);
  });

  it('proxies a request with a valid key and strips the prefix', async () => {
    const key = (await createKey({ name: 'Valid' }).expect(201)).body.secret;

    const res = await http
      .get('/echo/thing?x=1')
      .set('x-api-key', key)
      .expect(200);

    // Prefix "/echo" was stripped before forwarding.
    expect(res.body.url).toBe('/thing?x=1');
    expect(res.body.method).toBe('GET');
  });

  it('does NOT leak the gateway API key to the upstream', async () => {
    const key = (await createKey({ name: 'NoLeak' }).expect(201)).body.secret;
    await http.get('/echo/thing').set('x-api-key', key).expect(200);
    expect(lastUpstreamHeaders['x-api-key']).toBeUndefined();
  });

  it('rejects an invalid API key (401)', async () => {
    await http.get('/echo/thing').set('x-api-key', 'gw_not_a_real_key').expect(401);
  });

  it('enforces the rate limit (429 after the window is exhausted)', async () => {
    await createRoute({
      name: 'Limited',
      pathPrefix: '/limited',
      upstreamUrl: upstreamUrl,
      stripPrefix: true,
      rateLimitPerMinute: 2,
    }).expect(201);
    const key = (await createKey({ name: 'RL' }).expect(201)).body.secret;

    const codes: number[] = [];
    for (let i = 0; i < 3; i++) {
      const res = await http.get('/limited/x').set('x-api-key', key);
      codes.push(res.status);
    }
    expect(codes).toEqual([200, 200, 429]);
  });

  it('sets X-RateLimit-* headers', async () => {
    const key = (await createKey({ name: 'Headers' }).expect(201)).body.secret;
    const res = await http.get('/echo/h').set('x-api-key', key).expect(200);
    expect(res.headers['x-ratelimit-limit']).toBeDefined();
    expect(res.headers['x-ratelimit-remaining']).toBeDefined();
  });

  it('injects upstream credentials and never exposes them via the admin API', async () => {
    await createRoute({
      name: 'Injected',
      pathPrefix: '/inj',
      upstreamUrl: upstreamUrl,
      stripPrefix: true,
      inject: {
        headers: { 'x-upstream-key': 'SUPER_SECRET_123' },
        query: { appid: 'QKEY_456' },
      },
    }).expect(201);
    const key = (await createKey({ name: 'Inj' }).expect(201)).body.secret;

    const res = await http.get('/inj/path?a=1').set('x-api-key', key).expect(200);

    // Upstream received the injected query param and header.
    expect(res.body.url).toBe('/path?a=1&appid=QKEY_456');
    expect(lastUpstreamHeaders['x-upstream-key']).toBe('SUPER_SECRET_123');

    // The admin API masks the secrets — only names, never values.
    const routes = (
      await http.get('/admin/routes').set('x-admin-token', ADMIN).expect(200)
    ).body;
    const route = routes.find((r: { pathPrefix: string }) => r.pathPrefix === '/inj');
    expect(route.hasInjectedCredentials).toBe(true);
    expect(route.inject.headers).toContain('x-upstream-key');
    expect(route.inject.query).toContain('appid');
    expect(JSON.stringify(routes)).not.toContain('SUPER_SECRET_123');
    expect(JSON.stringify(routes)).not.toContain('QKEY_456');
  });

  it('returns 404 for a path with no matching route', async () => {
    const key = (await createKey({ name: 'NoRoute' }).expect(201)).body.secret;
    await http.get('/nothing-here').set('x-api-key', key).expect(404);
  });

  it('serves the dashboard HTML', async () => {
    const res = await http.get('/dashboard').expect(200);
    expect(res.text).toContain('API Gateway');
  });

  // ---- Self-serve developer signup ----

  it('lets a developer sign up, log in, and self-issue a working key', async () => {
    // Sign up
    const signup = await http
      .post('/developer/signup')
      .send({ email: 'dev@example.com', password: 'supersecret', name: 'Dev' })
      .expect(201);
    expect(signup.body.token).toBeDefined();
    expect(signup.body.developer.tier).toBe('free');

    // Log in returns a token too
    const login = await http
      .post('/developer/login')
      .send({ email: 'dev@example.com', password: 'supersecret' })
      .expect(200);
    const jwt = login.body.token;

    // Create a key for myself (rate limit comes from my tier)
    const created = await http
      .post('/developer/keys')
      .set('Authorization', `Bearer ${jwt}`)
      .send({ name: 'my app' })
      .expect(201);
    expect(created.body.secret).toMatch(/^gw_/);
    expect(created.body.rateLimitPerMinute).toBe(60); // free tier

    // The self-issued key actually works through the gateway (uses /echo route)
    await http
      .get('/echo/thing')
      .set('x-api-key', created.body.secret)
      .expect(200);

    // It appears in my key list, with the hash never exposed
    const keys = (
      await http.get('/developer/keys').set('Authorization', `Bearer ${jwt}`)
    ).body;
    expect(keys).toHaveLength(1);
    expect(JSON.stringify(keys)).not.toContain('keyHash');
  });

  it('rejects duplicate signup and bad login', async () => {
    await http
      .post('/developer/signup')
      .send({ email: 'dupe@example.com', password: 'supersecret' })
      .expect(201);
    await http
      .post('/developer/signup')
      .send({ email: 'dupe@example.com', password: 'supersecret' })
      .expect(409);
    await http
      .post('/developer/login')
      .send({ email: 'dupe@example.com', password: 'wrongpass' })
      .expect(401);
  });

  it('blocks portal access without a valid token', async () => {
    await http.get('/developer/keys').expect(401);
    await http.get('/developer/me').set('Authorization', 'Bearer garbage').expect(401);
  });

  it('serves the developer portal HTML', async () => {
    const res = await http.get('/portal').expect(200);
    expect(res.text).toContain('Developer Portal');
  });

  // ---- Billing (disabled in tests — no Stripe keys) ----

  it('reports billing disabled and gracefully blocks checkout without Stripe', async () => {
    const jwt = (
      await http
        .post('/developer/signup')
        .send({ email: 'billing@example.com', password: 'supersecret' })
        .expect(201)
    ).body.token;

    // Config says disabled.
    const cfg = (await http.get('/developer/billing/config')).body;
    expect(cfg.enabled).toBe(false);

    // Checkout is unavailable (503), not a crash.
    await http
      .post('/developer/billing/checkout')
      .set('Authorization', `Bearer ${jwt}`)
      .expect(503);

    // With billing off, direct upgrade still works (dev fallback) — covered by
    // the tier test; here we just confirm the webhook route rejects bad input.
    await http.post('/billing/webhook').send({}).expect(400);
  });

  // ---- Developer-owned routes (bring-your-own API) ----

  it('lets a developer register their own API, callable only by their key', async () => {
    // Developer A: signup + key + own route
    const a = (
      await http
        .post('/developer/signup')
        .send({ email: 'owner@example.com', password: 'supersecret' })
        .expect(201)
    ).body;
    const aAuth = { Authorization: `Bearer ${a.token}` };
    const aKey = (
      await http.post('/developer/keys').set(aAuth).send({ name: 'k' }).expect(201)
    ).body.secret;
    await http
      .post('/developer/routes')
      .set(aAuth)
      .send({
        name: 'Mine',
        pathPrefix: '/mine',
        upstreamUrl: upstreamUrl,
        stripPrefix: true,
      })
      .expect(201);

    // A's own key reaches A's route (prefix stripped).
    const res = await http.get('/mine/thing').set('x-api-key', aKey).expect(200);
    expect(res.body.url).toBe('/thing');

    // Developer B: a different key must NOT reach A's private route → 404.
    const b = (
      await http
        .post('/developer/signup')
        .send({ email: 'other@example.com', password: 'supersecret' })
        .expect(201)
    ).body;
    const bAuth = { Authorization: `Bearer ${b.token}` };
    const bKey = (
      await http.post('/developer/keys').set(bAuth).send({ name: 'k' }).expect(201)
    ).body.secret;
    await http.get('/mine/thing').set('x-api-key', bKey).expect(404);

    // B may reuse the SAME prefix for their own backend (per-owner isolation).
    await http
      .post('/developer/routes')
      .set(bAuth)
      .send({ name: 'BMine', pathPrefix: '/mine', upstreamUrl, stripPrefix: true })
      .expect(201);

    // Admin sees A's route attributed to the owning developer.
    const routes = (
      await http.get('/admin/routes').set('x-admin-token', ADMIN).expect(200)
    ).body;
    const mine = routes.filter((r: { pathPrefix: string }) => r.pathPrefix === '/mine');
    expect(mine.map((r: { ownerEmail: string }) => r.ownerEmail).sort()).toEqual([
      'other@example.com',
      'owner@example.com',
    ]);
  });

  // ---- Admin: developer management ----

  it('lets the admin list developers and disable one (blocking login)', async () => {
    await http
      .post('/developer/signup')
      .send({ email: 'managed@example.com', password: 'supersecret' })
      .expect(201);

    // Admin can see the developer (no password hash exposed).
    const devs = (
      await http.get('/admin/developers').set('x-admin-token', ADMIN).expect(200)
    ).body;
    const dev = devs.find((d: { email: string }) => d.email === 'managed@example.com');
    expect(dev).toBeDefined();
    expect(JSON.stringify(devs)).not.toContain('passwordHash');

    // Listing requires the admin token.
    await http.get('/admin/developers').expect(401);

    // Disable the developer → their login now fails.
    await http
      .patch(`/admin/developers/${dev.id}`)
      .set('x-admin-token', ADMIN)
      .send({ active: false })
      .expect(200);
    await http
      .post('/developer/login')
      .send({ email: 'managed@example.com', password: 'supersecret' })
      .expect(401);
  });

  // ---- Subscription tiers ----

  it('lists plans and switching tier re-applies the limit to existing keys', async () => {
    const jwt = (
      await http
        .post('/developer/signup')
        .send({ email: 'tiers@example.com', password: 'supersecret' })
        .expect(201)
    ).body.token;
    const auth = { Authorization: `Bearer ${jwt}` };

    // Plans include free (current) and pro.
    const plans = (await http.get('/developer/plans').set(auth)).body;
    const names = plans.map((p: { name: string }) => p.name);
    expect(names).toEqual(expect.arrayContaining(['free', 'pro']));
    expect(plans.find((p: { name: string }) => p.name === 'free').current).toBe(true);

    // Create a key on the free tier (60/min).
    const key = (
      await http.post('/developer/keys').set(auth).send({ name: 'k' }).expect(201)
    ).body;
    expect(key.rateLimitPerMinute).toBe(60);

    // Upgrade to pro.
    const sub = await http
      .post('/developer/subscription')
      .set(auth)
      .send({ tier: 'pro' })
      .expect(200);
    expect(sub.body.rateLimitPerMinute).toBe(1000);

    // /me reflects pro, and the EXISTING key's limit was bumped to 1000.
    const me = (await http.get('/developer/me').set(auth)).body;
    expect(me.tier).toBe('pro');
    const keys = (await http.get('/developer/keys').set(auth)).body;
    expect(keys[0].rateLimitPerMinute).toBe(1000);
  });

  it('rejects an unknown tier', async () => {
    const jwt = (
      await http
        .post('/developer/signup')
        .send({ email: 'badtier@example.com', password: 'supersecret' })
        .expect(201)
    ).body.token;
    await http
      .post('/developer/subscription')
      .set('Authorization', `Bearer ${jwt}`)
      .send({ tier: 'enterprise' })
      .expect(400);
  });

  // ---- Auth hardening ----

  it('verifies email via the emailed token', async () => {
    const email = 'verify@example.com';
    await http
      .post('/developer/signup')
      .send({ email, password: 'supersecret' })
      .expect(201);

    const token = lastTokenFor('verify', email);
    expect(token).not.toBe('');

    await http.post('/developer/email/verify').send({ token }).expect(200);
    await http
      .post('/developer/email/verify')
      .send({ token: 'bogus' })
      .expect(400);
  });

  it('resets a password via the emailed token, and the new password works', async () => {
    const email = 'reset@example.com';
    await http
      .post('/developer/signup')
      .send({ email, password: 'oldpassword' })
      .expect(201);

    // Forgot always returns 200 (never reveals whether the email exists).
    await http.post('/developer/password/forgot').send({ email }).expect(200);
    await http
      .post('/developer/password/forgot')
      .send({ email: 'nobody@example.com' })
      .expect(200);

    const token = lastTokenFor('reset', email);
    expect(token).not.toBe('');

    await http
      .post('/developer/password/reset')
      .send({ token, password: 'brandnewpass' })
      .expect(200);

    // Old password fails, new one works.
    await http
      .post('/developer/login')
      .send({ email, password: 'oldpassword' })
      .expect(401);
    await http
      .post('/developer/login')
      .send({ email, password: 'brandnewpass' })
      .expect(200);

    // A used/invalid reset token is rejected.
    await http
      .post('/developer/password/reset')
      .send({ token, password: 'again123' })
      .expect(400);
  });

  // NOTE: keep this LAST — it intentionally exhausts the auth rate limit for the
  // test's client IP, which would 429 any auth calls that ran after it.
  it('rate-limits auth endpoints (429 after too many attempts)', async () => {
    const codes: number[] = [];
    for (let i = 0; i < 60; i++) {
      const res = await http
        .post('/developer/login')
        .send({ email: 'brute@example.com', password: 'x' });
      codes.push(res.status);
    }
    expect(codes).toContain(429);
  });
});
