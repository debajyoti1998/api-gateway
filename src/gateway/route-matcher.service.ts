import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Route } from '../entities/route.entity';

/**
 * Resolves an incoming request path to a configured route.
 *
 * Active routes are cached in memory for a few seconds so the hot proxy path
 * does not hit the database on every request. Admin changes take effect within
 * the TTL without a restart.
 */
@Injectable()
export class RouteMatcherService {
  private cache: Route[] = [];
  private cacheExpiresAt = 0;
  private readonly ttlMs: number;

  constructor(
    @InjectRepository(Route)
    private readonly repo: Repository<Route>,
    config: ConfigService,
  ) {
    this.ttlMs = config.get<number>('routeCacheTtlMs') ?? 5000;
  }

  private async getRoutes(): Promise<Route[]> {
    const now = Date.now();
    if (now < this.cacheExpiresAt) return this.cache;

    this.cache = await this.repo.find({ where: { active: true } });
    this.cacheExpiresAt = now + this.ttlMs;
    return this.cache;
  }

  /**
   * Returns the active route with the longest matching prefix, scoped to the
   * caller, or null.
   *
   * Candidates = platform routes (ownerDeveloperId null) plus the caller's own
   * routes (ownerDeveloperId === developerId). On an equal-length prefix tie, a
   * developer's own route wins over a platform route (their namespace).
   */
  async match(path: string, developerId: string | null): Promise<Route | null> {
    const routes = await this.getRoutes();
    let best: Route | null = null;

    for (const route of routes) {
      const owned =
        route.ownerDeveloperId === null ||
        route.ownerDeveloperId === developerId;
      if (!owned) continue;

      const prefix = route.pathPrefix;
      const matches =
        path === prefix ||
        path.startsWith(prefix.endsWith('/') ? prefix : prefix + '/');
      if (!matches) continue;

      if (
        !best ||
        prefix.length > best.pathPrefix.length ||
        (prefix.length === best.pathPrefix.length &&
          route.ownerDeveloperId !== null &&
          best.ownerDeveloperId === null)
      ) {
        best = route;
      }
    }
    return best;
  }
}
