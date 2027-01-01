import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { assertSafeUpstreamUrl } from '../common/ssrf';
import { Route } from '../entities/route.entity';
import { CreateDevRouteDto, UpdateDevRouteDto } from './dto/route.dto';

function normalizePrefix(prefix: string): string {
  if (prefix.length > 1 && prefix.endsWith('/')) return prefix.slice(0, -1);
  return prefix;
}

/**
 * Lets a developer manage their OWN routes (their API behind the gateway).
 * Every operation is scoped to the developer so they can never see or touch
 * platform routes or another developer's routes.
 */
@Injectable()
export class DeveloperRoutesService {
  constructor(
    @InjectRepository(Route)
    private readonly repo: Repository<Route>,
    private readonly config: ConfigService,
  ) {}

  private assertSafe(upstreamUrl: string) {
    return assertSafeUpstreamUrl(
      upstreamUrl,
      this.config.get<boolean>('allowPrivateUpstreams'),
    );
  }

  list(developerId: string): Promise<Route[]> {
    return this.repo.find({
      where: { ownerDeveloperId: developerId },
      order: { createdAt: 'DESC' },
    });
  }

  async create(developerId: string, dto: CreateDevRouteDto): Promise<Route> {
    const pathPrefix = normalizePrefix(dto.pathPrefix);
    await this.assertSafe(dto.upstreamUrl);
    await this.assertPrefixFree(developerId, pathPrefix);
    return this.repo.save(
      this.repo.create({
        ownerDeveloperId: developerId,
        name: dto.name,
        pathPrefix,
        upstreamUrl: dto.upstreamUrl,
        stripPrefix: dto.stripPrefix ?? true,
      }),
    );
  }

  async update(
    developerId: string,
    id: string,
    dto: UpdateDevRouteDto,
  ): Promise<Route> {
    const route = await this.findOwned(developerId, id);
    if (dto.upstreamUrl) await this.assertSafe(dto.upstreamUrl);
    Object.assign(route, dto);
    if (dto.pathPrefix) {
      route.pathPrefix = normalizePrefix(dto.pathPrefix);
      await this.assertPrefixFree(developerId, route.pathPrefix, id);
    }
    return this.repo.save(route);
  }

  async remove(developerId: string, id: string): Promise<void> {
    const route = await this.findOwned(developerId, id);
    await this.repo.delete(route.id);
  }

  private async findOwned(developerId: string, id: string): Promise<Route> {
    const route = await this.repo.findOne({
      where: { id, ownerDeveloperId: developerId },
    });
    if (!route) throw new NotFoundException('Route not found');
    return route;
  }

  private async assertPrefixFree(
    developerId: string,
    prefix: string,
    exceptId?: string,
  ) {
    const existing = await this.repo.findOne({
      where: { ownerDeveloperId: developerId, pathPrefix: prefix },
    });
    if (existing && existing.id !== exceptId) {
      throw new ConflictException(
        `You already have a route with prefix "${prefix}"`,
      );
    }
  }
}
