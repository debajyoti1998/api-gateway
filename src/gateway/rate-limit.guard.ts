import {
  CanActivate,
  ExecutionContext,
  HttpException,
  HttpStatus,
  Injectable,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Response } from 'express';
import { GatewayRequest } from './gateway-context';
import { RateLimitService } from './rate-limit.service';

/**
 * Second guard on the proxy path. Runs after ApiKeyGuard, so the resolved
 * route and key are available on the request. Emits standard X-RateLimit-*
 * headers and returns 429 when the window is exceeded.
 */
@Injectable()
export class RateLimitGuard implements CanActivate {
  constructor(
    private readonly limiter: RateLimitService,
    private readonly config: ConfigService,
  ) {}

  canActivate(context: ExecutionContext): boolean {
    const http = context.switchToHttp();
    const req = http.getRequest<GatewayRequest>();
    const res = http.getResponse<Response>();
    const ctx = req.gatewayCtx!;

    // Per-route override wins; otherwise the key's own limit; otherwise default.
    const limit =
      ctx.route.rateLimitPerMinute ??
      ctx.apiKey?.rateLimitPerMinute ??
      this.config.get<number>('defaultRateLimitPerMinute')!;

    // Identify by API key when present, else by client IP (public routes).
    const identity = ctx.apiKey
      ? `key:${ctx.apiKey.id}`
      : `ip:${req.ip}:${ctx.route.id}`;

    const result = this.limiter.hit(identity, limit);

    res.setHeader('X-RateLimit-Limit', result.limit);
    res.setHeader('X-RateLimit-Remaining', result.remaining);
    res.setHeader('X-RateLimit-Reset', result.resetAt);

    if (!result.allowed) {
      const retryAfter = Math.max(0, result.resetAt - Math.ceil(Date.now() / 1000));
      res.setHeader('Retry-After', retryAfter);
      throw new HttpException(
        'Rate limit exceeded',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
    return true;
  }
}
