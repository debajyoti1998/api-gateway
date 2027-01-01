import {
  CallHandler,
  ExecutionContext,
  Injectable,
  NestInterceptor,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Response } from 'express';
import { Observable } from 'rxjs';
import { Repository } from 'typeorm';
import { ApiKey } from '../entities/api-key.entity';
import { RequestLog } from '../entities/request-log.entity';
import { GatewayRequest } from './gateway-context';

/**
 * Records one request_log row per proxied request once the response finishes,
 * and lazily refreshes the API key's lastUsedAt (at most once per minute).
 */
@Injectable()
export class UsageInterceptor implements NestInterceptor {
  constructor(
    @InjectRepository(RequestLog)
    private readonly logs: Repository<RequestLog>,
    @InjectRepository(ApiKey)
    private readonly keys: Repository<ApiKey>,
  ) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const http = context.switchToHttp();
    const req = http.getRequest<GatewayRequest>();
    const res = http.getResponse<Response>();
    const start = Date.now();
    // Capture the original client path now — the proxy rewrites req.url later
    // (prefix stripping), which would otherwise change what we log.
    const clientPath = req.originalUrl.split('?')[0];

    res.on('finish', () => {
      const ctx = req.gatewayCtx;
      void this.logs
        .insert({
          apiKeyId: ctx?.apiKey?.id ?? null,
          routeId: ctx?.route?.id ?? null,
          method: req.method,
          path: clientPath,
          statusCode: res.statusCode,
          durationMs: Date.now() - start,
          ip: req.ip,
        })
        .catch(() => undefined);

      const apiKey = ctx?.apiKey;
      if (apiKey) {
        const last = apiKey.lastUsedAt?.getTime() ?? 0;
        if (Date.now() - last > 60_000) {
          void this.keys
            .update(apiKey.id, { lastUsedAt: new Date() })
            .catch(() => undefined);
        }
      }
    });

    return next.handle();
  }
}
