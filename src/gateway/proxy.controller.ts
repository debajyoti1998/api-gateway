import { All, Controller, Req, Res, UseGuards, UseInterceptors } from '@nestjs/common';
import { Response } from 'express';
import { ApiKeyGuard } from './api-key.guard';
import { GatewayRequest } from './gateway-context';
import { ProxyService } from './proxy.service';
import { RateLimitGuard } from './rate-limit.guard';
import { UsageInterceptor } from './usage.interceptor';

/**
 * Catch-all gateway entrypoint. Any request not handled by /admin, /health, or
 * the dashboard lands here. Guards run in order: authenticate, then rate-limit;
 * the interceptor records usage; finally the request is proxied upstream.
 */
@Controller()
@UseGuards(ApiKeyGuard, RateLimitGuard)
@UseInterceptors(UsageInterceptor)
export class ProxyController {
  constructor(private readonly proxy: ProxyService) {}

  @All('*')
  handle(@Req() req: GatewayRequest, @Res() res: Response): void {
    // gatewayCtx.route is guaranteed set by ApiKeyGuard.
    this.proxy.forward(req, res, req.gatewayCtx!.route);
  }
}
