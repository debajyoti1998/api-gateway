import {
  CanActivate,
  ExecutionContext,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { ApiKey } from '../entities/api-key.entity';
import { Developer } from '../entities/developer.entity';
import { hashKey } from '../admin/api-keys.service';
import { GatewayRequest } from './gateway-context';
import { RouteMatcherService } from './route-matcher.service';

/**
 * First guard on the proxy path. It:
 *   1. Validates the API key if one is present (resolving the calling developer).
 *   2. Matches the path to a route scoped to that caller (platform routes plus
 *      the caller's own routes).
 *   3. Enforces that non-public routes require a valid key.
 */
@Injectable()
export class ApiKeyGuard implements CanActivate {
  constructor(
    private readonly matcher: RouteMatcherService,
    @InjectRepository(ApiKey)
    private readonly keys: Repository<ApiKey>,
    @InjectRepository(Developer)
    private readonly developers: Repository<Developer>,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest<GatewayRequest>();

    // Resolve the key up front (if any) so route matching knows the caller.
    const raw = this.extractKey(req);
    let apiKey: ApiKey | null = null;
    if (raw) {
      apiKey = await this.keys.findOne({ where: { keyHash: hashKey(raw) } });
      if (!apiKey || !apiKey.active) {
        throw new UnauthorizedException('Invalid or disabled API key');
      }
      if (apiKey.expiresAt && apiKey.expiresAt.getTime() < Date.now()) {
        throw new UnauthorizedException('API key has expired');
      }
      // A key belonging to a disabled developer is rejected.
      if (apiKey.developerId) {
        const dev = await this.developers.findOne({
          where: { id: apiKey.developerId },
        });
        if (!dev || !dev.active) {
          throw new UnauthorizedException('Account is disabled');
        }
      }
    }

    const route = await this.matcher.match(
      req.path,
      apiKey?.developerId ?? null,
    );
    if (!route) {
      throw new NotFoundException(`No route configured for ${req.path}`);
    }

    if (route.isPublic) {
      req.gatewayCtx = { route, apiKey };
      return true;
    }

    if (!apiKey) {
      throw new UnauthorizedException(
        'Missing API key. Provide it via the "x-api-key" header.',
      );
    }

    req.gatewayCtx = { route, apiKey };
    return true;
  }

  private extractKey(req: GatewayRequest): string | undefined {
    const header = req.header('x-api-key');
    if (header) return header;
    const auth = req.header('authorization');
    if (auth?.startsWith('Bearer ')) return auth.slice(7);
    const q = req.query.api_key;
    return typeof q === 'string' ? q : undefined;
  }
}
