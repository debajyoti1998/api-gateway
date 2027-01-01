import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { MoreThan, Repository } from 'typeorm';
import { ApiKey } from '../entities/api-key.entity';
import { Developer } from '../entities/developer.entity';
import { RequestLog } from '../entities/request-log.entity';
import { Route } from '../entities/route.entity';

@Injectable()
export class StatsService {
  constructor(
    @InjectRepository(RequestLog)
    private readonly logs: Repository<RequestLog>,
    @InjectRepository(Route)
    private readonly routes: Repository<Route>,
    @InjectRepository(ApiKey)
    private readonly keys: Repository<ApiKey>,
    @InjectRepository(Developer)
    private readonly developers: Repository<Developer>,
  ) {}

  async overview() {
    const since = new Date(Date.now() - 24 * 60 * 60 * 1000);

    const [totalRequests, requests24h, totalRoutes, totalKeys, totalDevelopers] =
      await Promise.all([
        this.logs.count(),
        this.logs.count({ where: { createdAt: MoreThan(since) } }),
        this.routes.count(),
        this.keys.count(),
        this.developers.count(),
      ]);

    // Requests grouped by status class (2xx, 4xx, 5xx) over the last 24h.
    const statusRows = await this.logs
      .createQueryBuilder('log')
      .select('(log.statusCode / 100)', 'bucket')
      .addSelect('COUNT(*)', 'count')
      .where('log.createdAt > :since', { since })
      .groupBy('bucket')
      .getRawMany<{ bucket: string; count: string }>();

    const byStatusClass: Record<string, number> = {};
    for (const row of statusRows) {
      byStatusClass[`${row.bucket}xx`] = parseInt(row.count, 10);
    }

    // Top routes by request count over the last 24h.
    const topRoutes = await this.logs
      .createQueryBuilder('log')
      .select('log.routeId', 'routeId')
      .addSelect('COUNT(*)', 'count')
      .addSelect('AVG(log.durationMs)', 'avgMs')
      .where('log.createdAt > :since', { since })
      .andWhere('log.routeId IS NOT NULL')
      .groupBy('log.routeId')
      .orderBy('count', 'DESC')
      .limit(10)
      .getRawMany<{ routeId: string; count: string; avgMs: string }>();

    const routeMap = new Map(
      (await this.routes.find()).map((r) => [r.id, r]),
    );

    return {
      totalRequests,
      requests24h,
      totalRoutes,
      totalKeys,
      totalDevelopers,
      byStatusClass,
      topRoutes: topRoutes.map((t) => ({
        routeId: t.routeId,
        name: routeMap.get(t.routeId)?.name ?? '(deleted route)',
        pathPrefix: routeMap.get(t.routeId)?.pathPrefix ?? null,
        count: parseInt(t.count, 10),
        avgMs: Math.round(parseFloat(t.avgMs)),
      })),
    };
  }

  recentLogs(limit = 50) {
    return this.logs.find({
      order: { createdAt: 'DESC' },
      take: Math.min(limit, 200),
    });
  }
}
