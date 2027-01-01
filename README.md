# API Gateway

A self-hostable API gateway built with **NestJS + TypeScript + Postgres**. Put it
in front of your (or others') backend services to get:

- **Reverse proxy / routing** — map a path prefix to any upstream URL.
- **API key auth** — issue keys to consumers; keys are stored hashed (SHA-256).
- **Rate limiting** — per-key (or per-IP for public routes) requests/minute, with
  standard `X-RateLimit-*` headers.
- **Upstream credential injection** — store a backend's real API key (encrypted
  with AES-256-GCM) and inject it as a header or query param per request, so your
  consumers authenticate to *your* gateway and never see the real credential.
- **Self-serve developer portal** — consumers sign up, log in (JWT), and create
  their own API keys at `/portal` — no manual key-handing. Keys inherit the
  developer's subscription tier's rate limit.
- **Subscription tiers** — Free/Pro plans with different rate limits & monthly
  quotas; switching a plan instantly re-applies the new limit to a developer's keys.
- **Two routing models at once** — *platform* routes (admin-created marketplace
  APIs any key can use) **and** *developer-owned* routes (each customer registers
  their own backend, reachable only by their keys). The API key identifies the
  caller, so the gateway matches platform routes plus that caller's own routes.
- **Stripe billing** — Pro upgrades go through Stripe Checkout; a webhook flips
  the developer to Pro on payment and back to Free on cancellation. Off by
  default (runs fine without keys); see `DEPLOY.md` to enable. Test-mode ready.
- **Admin API + dashboard** — manage routes & keys and watch live usage at `/dashboard`.
- **Usage logging** — every proxied request is recorded for stats.

---

## Quick start (Docker)

```bash
cp .env.example .env          # then edit ADMIN_TOKEN and DB password
docker compose up --build
```

This starts Postgres and the gateway. Open the dashboard:

- Dashboard: http://localhost:3000/dashboard
- Health:    http://localhost:3000/health

Sign in to the dashboard with your `ADMIN_TOKEN`.

## Quick start (local, without Docker)

You still need a Postgres instance. Point `.env` at it, then:

```bash
npm install
npm run start:dev      # watch mode
# optional: load a demo route + API key
npm run seed
```

---

## How it works

```
         ┌────────────────────────────────────────────────┐
  client │  POST /weather/today        x-api-key: gw_...   │
─────────▶                                                 │
         │  1. match route by longest path prefix          │
         │  2. ApiKeyGuard   → validate key (unless public)│
         │  3. RateLimitGuard→ per-key window + 429/headers │
         │  4. UsageInterceptor → log request              │
         │  5. proxy raw stream → upstreamUrl              │
         └───────────────────────────────┬────────────────┘
                                          ▼
                             https://api.weather.com/today
```

Requests to `/admin/*`, `/health`, and `/dashboard` are handled locally;
everything else is matched against your configured routes and proxied.

---

## Using the gateway

### 1. Create a route

Via the dashboard, or the admin API:

```bash
curl -X POST http://localhost:3000/admin/routes \
  -H "x-admin-token: $ADMIN_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"name":"Weather","pathPrefix":"/weather","upstreamUrl":"https://api.open-meteo.com","stripPrefix":true}'
```

- `stripPrefix: true` → `/weather/v1/forecast` is forwarded as `/v1/forecast`.
- `isPublic: true`    → no API key required for this route.
- `rateLimitPerMinute` → optional per-route override.

### 2. Create an API key

```bash
curl -X POST http://localhost:3000/admin/keys \
  -H "x-admin-token: $ADMIN_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"name":"Acme Corp","rateLimitPerMinute":120}'
# → returns { ..., "secret": "gw_xxxx" }   (shown ONCE)
```

### 3. Call through the gateway

```bash
curl -H "x-api-key: gw_xxxx" http://localhost:3000/weather/v1/forecast?latitude=35&longitude=139&current=temperature_2m
```

Keys can be sent as `x-api-key: <key>`, `Authorization: Bearer <key>`, or `?api_key=<key>`.

---

## Admin API reference

All admin routes require `x-admin-token: <ADMIN_TOKEN>` (or `Authorization: Bearer`).

| Method | Path                | Description                         |
|--------|---------------------|-------------------------------------|
| GET    | `/admin/routes`     | List routes                         |
| POST   | `/admin/routes`     | Create a route                      |
| PATCH  | `/admin/routes/:id` | Update a route                      |
| DELETE | `/admin/routes/:id` | Delete a route                      |
| GET    | `/admin/keys`       | List API keys                       |
| POST   | `/admin/keys`       | Create a key (returns secret once)  |
| PATCH  | `/admin/keys/:id`   | Update a key (rate, active, expiry) |
| DELETE | `/admin/keys/:id`   | Revoke a key                        |
| GET    | `/admin/stats`      | Usage overview                      |
| GET    | `/admin/stats/logs` | Recent request logs                 |
| GET    | `/admin/developers` | List developers who signed up       |
| PATCH  | `/admin/developers/:id` | Disable/enable or change a developer's tier |

### Developer portal API (self-serve, no admin token)

Signup/login are public; the rest require `Authorization: Bearer <token>`.

| Method | Path                  | Description                              |
|--------|-----------------------|------------------------------------------|
| POST   | `/developer/signup`   | Create an account → returns a JWT        |
| POST   | `/developer/login`    | Log in → returns a JWT                   |
| GET    | `/developer/me`       | Profile + tier + rate limit              |
| GET    | `/developer/keys`     | List my keys                             |
| POST   | `/developer/keys`     | Create a key (returns secret once)       |
| DELETE | `/developer/keys/:id` | Revoke my key                            |
| GET    | `/developer/usage`    | My usage summary                         |
| GET    | `/developer/plans`    | Available subscription tiers             |
| POST   | `/developer/subscription` | Switch tier (re-applies limit to keys) |
| GET    | `/developer/routes`   | List my own registered APIs              |
| POST   | `/developer/routes`   | Register my own backend as a route       |
| PATCH  | `/developer/routes/:id` | Update my route                        |
| DELETE | `/developer/routes/:id` | Delete my route                        |
| POST   | `/developer/email/verify`   | Verify email with the emailed token |
| POST   | `/developer/password/forgot` | Request a password-reset email     |
| POST   | `/developer/password/reset`  | Set a new password with the token  |

Tiers are defined in `src/developer/tiers.ts` (Free/Pro by default) — edit that
file to change limits, quotas, or prices.

The portal UI is served at **`/portal`**.

---

## Configuration

See `.env.example`. Key variables:

| Variable | Purpose |
|----------|---------|
| `PORT` | HTTP port (default 3000) |
| `ADMIN_TOKEN` | Secret for admin API + dashboard login |
| `DB_*` | Postgres connection |
| `DB_SYNCHRONIZE` | Auto-create tables from entities (dev only) |
| `DEFAULT_RATE_LIMIT_PER_MINUTE` | Default limit for new keys |
| `ENCRYPTION_KEY` | Secret that encrypts injected upstream credentials (keep stable!) |
| `JWT_SECRET` | Secret that signs developer-portal login tokens |
| `JWT_EXPIRES_IN` | Developer session length (default `7d`) |
| `TRUST_PROXY` | Trust `X-Forwarded-*` (enable only behind a trusted LB) |
| `BODY_LIMIT` | Max admin JSON body size (default `1mb`) |
| `ROUTE_CACHE_TTL_MS` | In-memory route cache TTL (default `5000`) |
| `PROXY_TIMEOUT_MS` | Upstream timeout before `504` (default `30000`) |

## Security & reliability built in

- **Secure headers** via Helmet (HSTS, `X-Content-Type-Options`, frameguard, …).
- **Body-size limit** on admin endpoints.
- **Upstream timeouts** → `504`; unreachable/reset upstream → `502`.
- **Consistent JSON errors** and no stack-trace leakage in production.
- **Graceful shutdown** (closes DB + proxy on `SIGTERM`/`SIGINT`).
- **API keys are never forwarded** to upstream services.
- **Auth hardening** — login/signup are rate-limited (brute-force protection),
  passwords are bcrypt-hashed, and email verification + password reset use
  single-use, expiring, hashed tokens.
- **SSRF protection** — developer-registered upstreams that point at private,
  loopback, link-local, or cloud-metadata addresses are rejected, so a customer
  can't use the gateway to reach your internal network. (Set
  `ALLOW_PRIVATE_UPSTREAMS=true` only for local development.)

> **Email delivery:** verification/reset links are sent via `MailerService`,
> which logs them to the console by default. For production, swap its `send()`
> for a real provider (Resend, SendGrid, SES, SMTP) — see
> `src/common/mailer.service.ts`.

## Running the tests

The e2e suite boots the real app against Postgres and a local upstream.

```bash
# start a throwaway Postgres for tests (host port 55433)
docker run -d --name gw-pg-tests -e POSTGRES_USER=gateway \
  -e POSTGRES_PASSWORD=gateway -e POSTGRES_DB=gateway_test \
  -p 55433:5432 postgres:16-alpine

npm test          # runs test/gateway.e2e-spec.ts (12 tests)
```

Override the test DB with `TEST_DB_HOST` / `TEST_DB_PORT` if needed.

---

## Deploying for others to use

The container is stateless apart from Postgres, so it runs anywhere that takes a
Docker image + a managed Postgres: **Railway, Render, Fly.io, a VPS**, etc.
Checklist before going public:

1. Set a strong `ADMIN_TOKEN` (`openssl rand -hex 32`).
2. Turn `DB_SYNCHRONIZE=false` and manage schema with migrations.
3. Terminate TLS in front of the gateway (platform load balancer / reverse proxy).
4. Scale note: rate-limit counters are **in-memory per instance**. If you run more
   than one replica, move them to Redis so limits are shared (see
   `src/gateway/rate-limit.service.ts`).

---

## Project layout

```
src/
  main.ts                 # bootstrap (body parser disabled for proxy streaming)
  app.module.ts           # config, TypeORM, static dashboard, module wiring
  config/                 # env → typed config
  entities/               # Route, ApiKey, RequestLog
  admin/                  # admin API: routes, keys, stats (+ AdminAuthGuard)
  gateway/                # route matching, auth/rate-limit guards, proxy, logging
  health/                 # /health
  scripts/seed.ts         # demo data
public/index.html         # admin dashboard (single file, no build step)
```

## License

MIT
