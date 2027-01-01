import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, IsNull, Repository } from 'typeorm';
import { EncryptionService } from '../common/encryption.service';
import { Developer } from '../entities/developer.entity';
import { Route } from '../entities/route.entity';
import { CreateRouteDto, InjectDto, UpdateRouteDto } from './dto/route.dto';

function normalizePrefix(prefix: string): string {
  // Strip a trailing slash (but keep a lone "/").
  if (prefix.length > 1 && prefix.endsWith('/')) {
    return prefix.slice(0, -1);
  }
  return prefix;
}

/** Route shape returned to admin clients — never includes plaintext secrets. */
export type RouteResponse = Omit<Route, 'injectedCredentials'> & {
  hasInjectedCredentials: boolean;
  inject: { headers: string[]; query: string[] } | null;
  /** Email of the owning developer, or null for platform/marketplace routes. */
  ownerEmail: string | null;
};

@Injectable()
export class RoutesService {
  constructor(
    @InjectRepository(Route)
    private readonly repo: Repository<Route>,
    @InjectRepository(Developer)
    private readonly developers: Repository<Developer>,
    private readonly encryption: EncryptionService,
  ) {}

  async findAll(): Promise<RouteResponse[]> {
    const routes = await this.repo.find({ order: { createdAt: 'DESC' } });
    const emails = await this.ownerEmails(routes);
    return routes.map((r) =>
      this.toResponse(r, emails.get(r.ownerDeveloperId ?? '') ?? null),
    );
  }

  async findOne(id: string): Promise<RouteResponse> {
    const route = await this.findEntity(id);
    return this.toResponse(route, await this.ownerEmail(route));
  }

  async create(dto: CreateRouteDto): Promise<RouteResponse> {
    const pathPrefix = normalizePrefix(dto.pathPrefix);
    await this.assertPlatformPrefixFree(pathPrefix);

    const { inject, ...rest } = dto;
    const route = this.repo.create({
      ...rest,
      pathPrefix,
      ownerDeveloperId: null, // admin-created routes are platform routes
      injectedCredentials: this.encodeInject(inject),
    });
    return this.toResponse(await this.save(route), null);
  }

  async update(id: string, dto: UpdateRouteDto): Promise<RouteResponse> {
    const route = await this.findEntity(id);
    const { inject, ...rest } = dto;
    Object.assign(route, rest);
    if (dto.pathPrefix) {
      route.pathPrefix = normalizePrefix(dto.pathPrefix);
      await this.assertPlatformPrefixFree(route.pathPrefix, id);
    }
    if (inject !== undefined) route.injectedCredentials = this.encodeInject(inject);
    return this.toResponse(await this.save(route), await this.ownerEmail(route));
  }

  async remove(id: string): Promise<void> {
    const result = await this.repo.delete(id);
    if (!result.affected) throw new NotFoundException('Route not found');
  }

  private async assertPlatformPrefixFree(prefix: string, exceptId?: string) {
    const existing = await this.repo.findOne({
      where: { pathPrefix: prefix, ownerDeveloperId: IsNull() },
    });
    if (existing && existing.id !== exceptId) {
      throw new ConflictException(
        `A platform route with prefix "${prefix}" already exists`,
      );
    }
  }

  private async ownerEmail(route: Route): Promise<string | null> {
    if (!route.ownerDeveloperId) return null;
    const dev = await this.developers.findOne({
      where: { id: route.ownerDeveloperId },
    });
    return dev?.email ?? null;
  }

  private async ownerEmails(routes: Route[]): Promise<Map<string, string>> {
    const ids = [
      ...new Set(routes.map((r) => r.ownerDeveloperId).filter(Boolean)),
    ] as string[];
    if (ids.length === 0) return new Map();
    const devs = await this.developers.find({ where: { id: In(ids) } });
    return new Map(devs.map((d) => [d.id, d.email]));
  }

  private async findEntity(id: string): Promise<Route> {
    const route = await this.repo.findOne({ where: { id } });
    if (!route) throw new NotFoundException('Route not found');
    return route;
  }

  private async save(route: Route): Promise<Route> {
    return this.repo.save(route);
  }

  private encodeInject(inject?: InjectDto): string | null {
    const hasHeaders = inject?.headers && Object.keys(inject.headers).length > 0;
    const hasQuery = inject?.query && Object.keys(inject.query).length > 0;
    if (!hasHeaders && !hasQuery) return null;
    return this.encryption.encrypt(JSON.stringify(inject));
  }

  private toResponse(route: Route, ownerEmail: string | null): RouteResponse {
    const { injectedCredentials, ...rest } = route;
    let inject: RouteResponse['inject'] = null;
    if (injectedCredentials) {
      try {
        const parsed = JSON.parse(
          this.encryption.decrypt(injectedCredentials),
        ) as InjectDto;
        inject = {
          headers: Object.keys(parsed.headers ?? {}),
          query: Object.keys(parsed.query ?? {}),
        };
      } catch {
        inject = { headers: [], query: [] };
      }
    }
    return {
      ...rest,
      hasInjectedCredentials: injectedCredentials != null,
      inject,
      ownerEmail,
    } as RouteResponse;
  }
}
