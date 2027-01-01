export interface AppConfig {
  port: number;
  nodeEnv: string;
  adminToken: string;
  defaultRateLimitPerMinute: number;
  /** Express "trust proxy" setting — enable when behind a trusted load balancer. */
  trustProxy: boolean;
  /** Max JSON body size accepted on /admin endpoints. */
  bodyLimit: string;
  /** How long a matched route stays cached in memory (ms). */
  routeCacheTtlMs: number;
  /** Allow developer upstreams to point at private/internal IPs (dev only). */
  allowPrivateUpstreams: boolean;
  /** Upstream request timeout (ms) before returning 504. */
  proxyTimeoutMs: number;
  /** Secret used to encrypt injected upstream credentials at rest. */
  encryptionKey: string;
  /** Secret used to sign developer JWTs. */
  jwtSecret: string;
  /** Developer JWT lifetime, e.g. "7d". */
  jwtExpiresIn: string;
  /** Public base URL used to build links in emails (e.g. password reset). */
  appBaseUrl: string;
  /** When true, developers must verify their email before creating keys. */
  requireEmailVerification: boolean;
  /** Brute-force protection on auth endpoints: window (ms) and max requests. */
  authThrottleTtlMs: number;
  authThrottleLimit: number;
  stripe: {
    secretKey: string;
    webhookSecret: string;
    proPriceId: string;
    /** True only when the keys needed for checkout are present. */
    enabled: boolean;
  };
  db: {
    /** Full connection string (e.g. Railway's DATABASE_URL). Takes precedence. */
    url?: string;
    host: string;
    port: number;
    username: string;
    password: string;
    name: string;
    synchronize: boolean;
    ssl: boolean;
  };
}

export default (): AppConfig => ({
  port: parseInt(process.env.PORT ?? '3000', 10),
  nodeEnv: process.env.NODE_ENV ?? 'development',
  adminToken: process.env.ADMIN_TOKEN ?? 'change-me-admin-token',
  defaultRateLimitPerMinute: parseInt(
    process.env.DEFAULT_RATE_LIMIT_PER_MINUTE ?? '60',
    10,
  ),
  trustProxy: (process.env.TRUST_PROXY ?? 'false') === 'true',
  bodyLimit: process.env.BODY_LIMIT ?? '1mb',
  routeCacheTtlMs: parseInt(process.env.ROUTE_CACHE_TTL_MS ?? '5000', 10),
  allowPrivateUpstreams:
    (process.env.ALLOW_PRIVATE_UPSTREAMS ?? 'false') === 'true',
  proxyTimeoutMs: parseInt(process.env.PROXY_TIMEOUT_MS ?? '30000', 10),
  encryptionKey:
    process.env.ENCRYPTION_KEY ?? 'dev-insecure-encryption-key-change-me',
  jwtSecret: process.env.JWT_SECRET ?? 'dev-insecure-jwt-secret-change-me',
  jwtExpiresIn: process.env.JWT_EXPIRES_IN ?? '7d',
  appBaseUrl: process.env.APP_BASE_URL ?? 'http://localhost:3000',
  requireEmailVerification:
    (process.env.REQUIRE_EMAIL_VERIFICATION ?? 'false') === 'true',
  authThrottleTtlMs: parseInt(process.env.AUTH_THROTTLE_TTL_MS ?? '60000', 10),
  authThrottleLimit: parseInt(process.env.AUTH_THROTTLE_LIMIT ?? '10', 10),
  stripe: {
    secretKey: process.env.STRIPE_SECRET_KEY ?? '',
    webhookSecret: process.env.STRIPE_WEBHOOK_SECRET ?? '',
    proPriceId: process.env.STRIPE_PRICE_PRO ?? '',
    enabled: !!process.env.STRIPE_SECRET_KEY && !!process.env.STRIPE_PRICE_PRO,
  },
  db: {
    url: process.env.DATABASE_URL,
    host: process.env.DB_HOST ?? 'localhost',
    port: parseInt(process.env.DB_PORT ?? '5432', 10),
    username: process.env.DB_USERNAME ?? 'gateway',
    password: process.env.DB_PASSWORD ?? 'gateway',
    name: process.env.DB_NAME ?? 'gateway',
    synchronize: (process.env.DB_SYNCHRONIZE ?? 'true') === 'true',
    ssl: (process.env.DB_SSL ?? 'false') === 'true',
  },
});
