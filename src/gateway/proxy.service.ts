import { Injectable, Logger, OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Request, Response } from 'express';
import httpProxy from 'http-proxy';
import { EncryptionService } from '../common/encryption.service';
import { Route } from '../entities/route.entity';

/**
 * Forwards a raw request stream to the route's upstream using http-proxy.
 *
 * The global Express body parser is disabled (see main.ts) so the request body
 * is still an unread stream here and can be piped straight through — this keeps
 * uploads and large payloads working without buffering them in memory.
 */
@Injectable()
export class ProxyService implements OnModuleDestroy {
  private readonly logger = new Logger(ProxyService.name);
  private readonly proxy: httpProxy;

  constructor(
    config: ConfigService,
    private readonly encryption: EncryptionService,
  ) {
    this.proxy = httpProxy.createProxyServer({
      changeOrigin: true,
      proxyTimeout: config.get<number>('proxyTimeoutMs') ?? 30_000,
      xfwd: true,
    });
  }

  onModuleDestroy() {
    this.proxy.close();
  }

  /** Decrypt and apply the route's injected headers/query params to `req`. */
  private injectCredentials(req: Request, route: Route): void {
    if (!route.injectedCredentials) return;
    try {
      const inject = JSON.parse(
        this.encryption.decrypt(route.injectedCredentials),
      ) as { headers?: Record<string, string>; query?: Record<string, string> };

      if (inject.headers) {
        for (const [name, value] of Object.entries(inject.headers)) {
          req.headers[name.toLowerCase()] = String(value);
        }
      }

      if (inject.query) {
        const [path, qs = ''] = req.url.split('?');
        const params = new URLSearchParams(qs);
        for (const [name, value] of Object.entries(inject.query)) {
          params.set(name, String(value));
        }
        req.url = `${path}?${params.toString()}`;
      }
    } catch (err) {
      this.logger.error(
        `Failed to inject credentials for ${route.pathPrefix}: ${(err as Error).message}`,
      );
    }
  }

  forward(req: Request, res: Response, route: Route): void {
    // Compute the upstream path, optionally stripping the matched prefix.
    let targetPath = req.originalUrl;
    if (route.stripPrefix && route.pathPrefix !== '/') {
      targetPath = req.originalUrl.slice(route.pathPrefix.length) || '/';
      if (!targetPath.startsWith('/')) targetPath = '/' + targetPath;
    }
    req.url = targetPath;

    // Inject the route's stored upstream credentials (decrypted) so the backend
    // is authenticated without the consumer ever seeing the real key.
    this.injectCredentials(req, route);

    // Do not leak the gateway's own credential to the upstream service.
    delete req.headers['x-api-key'];

    this.proxy.web(
      req,
      res,
      { target: route.upstreamUrl },
      (err: NodeJS.ErrnoException) => {
        // Distinguish an upstream that timed out (504) from one we couldn't
        // reach or that reset the connection (502).
        const timedOut =
          err.code === 'ETIMEDOUT' ||
          err.code === 'ESOCKETTIMEDOUT' ||
          err.code === 'ECONNRESET';
        const status = timedOut ? 504 : 502;
        const error = timedOut ? 'Gateway Timeout' : 'Bad Gateway';

        this.logger.error(
          `Upstream error (${status}) for ${route.pathPrefix} -> ${route.upstreamUrl}: ${err.message}`,
        );
        if (!res.headersSent) {
          res.status(status).json({
            statusCode: status,
            error,
            message: timedOut
              ? 'The upstream service did not respond in time.'
              : 'The upstream service could not be reached.',
          });
        }
      },
    );
  }
}
