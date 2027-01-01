import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { ApiKey } from '../entities/api-key.entity';
import { Developer } from '../entities/developer.entity';
import { TierName, TIERS } from '../developer/tiers';
import { UpdateDeveloperDto } from './dto/developer.dto';

/** Admin view of a developer — never includes the password hash or tokens. */
function toView(dev: Developer, keyCount: number) {
  return {
    id: dev.id,
    email: dev.email,
    name: dev.name,
    tier: dev.tier,
    emailVerified: dev.emailVerified,
    active: dev.active,
    keyCount,
    createdAt: dev.createdAt,
  };
}

@Injectable()
export class DevelopersAdminService {
  constructor(
    @InjectRepository(Developer)
    private readonly developers: Repository<Developer>,
    @InjectRepository(ApiKey)
    private readonly keys: Repository<ApiKey>,
  ) {}

  private async keyCounts(): Promise<Map<string, number>> {
    const rows = await this.keys
      .createQueryBuilder('k')
      .select('k.developerId', 'developerId')
      .addSelect('COUNT(*)', 'count')
      .where('k.developerId IS NOT NULL')
      .groupBy('k.developerId')
      .getRawMany<{ developerId: string; count: string }>();
    return new Map(rows.map((r) => [r.developerId, parseInt(r.count, 10)]));
  }

  async findAll() {
    const [developers, counts] = await Promise.all([
      this.developers.find({ order: { createdAt: 'DESC' } }),
      this.keyCounts(),
    ]);
    return developers.map((d) => toView(d, counts.get(d.id) ?? 0));
  }

  async update(id: string, dto: UpdateDeveloperDto) {
    const dev = await this.developers.findOne({ where: { id } });
    if (!dev) throw new NotFoundException('Developer not found');

    if (dto.active !== undefined) dev.active = dto.active;
    if (dto.tier !== undefined) dev.tier = dto.tier;
    await this.developers.save(dev);

    // An admin tier change re-applies the new rate limit to the dev's keys.
    if (dto.tier !== undefined) {
      await this.keys.update(
        { developerId: id },
        { rateLimitPerMinute: TIERS[dto.tier as TierName].rateLimitPerMinute },
      );
    }

    const counts = await this.keyCounts();
    return toView(dev, counts.get(id) ?? 0);
  }
}
