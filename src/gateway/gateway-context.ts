import { Request } from 'express';
import { ApiKey } from '../entities/api-key.entity';
import { Route } from '../entities/route.entity';

/**
 * Per-request state shared between the gateway guards, interceptor, and
 * proxy handler. Populated by ApiKeyGuard, read by everything downstream.
 */
export interface GatewayContext {
  route: Route;
  apiKey: ApiKey | null;
}

export type GatewayRequest = Request & { gatewayCtx?: GatewayContext };
