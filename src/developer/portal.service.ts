import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { randomBytes } from 'crypto';
import { In, MoreThan, Repository } from 'typeorm';
import { hashKey } from '../admin/api-keys.service';
import { ApiKey } from '../entities/api-key.entity';
import { Developer } from '../entities/developer.entity';
import { RequestLog } from '../entities/request-log.entity';
import { CreateDeveloperKeyDto } from './dto/auth.dto';
import { DEFAULT_TIER, isTier, TierName, TIERS } from './tiers';

/** Public-safe view of a key (never includes the hash). */
function publicKey(k: ApiKey) {
  return {
    id: k.id,
    name: k.name,
    keyPrefix: k.keyPrefix,
    rateLimitPerMinute: k.rateLimitPerMinute,
    active: k.active,
    lastUsedAt: k.lastUsedAt,
    createdAt: k.createdAt,
  };
}

@Injectable()
export class PortalService {
  constructor(
    @InjectRepository(ApiKey)
    private readonly keys: Repository<ApiKey>,
    @InjectRepository(RequestLog)
    private readonly logs: Repository<RequestLog>,
    @InjectRepository(Developer)
    private readonly developers: Repository<Developer>,
  ) {}

  private rateLimitFor(tier: string): number {
    const name = isTier(tier) ? tier : DEFAULT_TIER;
    return TIERS[name].rateLimitPerMinute;
  }

  /** All available plans, with the caller's current one flagged. */
  listPlans(currentTier: string) {
    return (Object.keys(TIERS) as TierName[]).map((name) => ({
      name,
      ...TIERS[name],
      current: name === currentTier,
    }));
  }

  /**
   * Switches the developer's plan and re-applies the new tier's rate limit to
   * all of their existing keys so the change takes effect immediately.
   */
  async changeTier(developer: Developer, tier: TierName) {
    developer.tier = tier;
    await this.developers.save(developer);
    await this.keys.update(
      { developerId: developer.id },
      { rateLimitPerMinute: TIERS[tier].rateLimitPerMinute },
    );
    return {
      tier,
      rateLimitPerMinute: TIERS[tier].rateLimitPerMinute,
      monthlyQuota: TIERS[tier].monthlyQuota,
    };
  }

  async listKeys(developerId: string) {
    const keys = await this.keys.find({
      where: { developerId },
      order: { createdAt: 'DESC' },
    });
    return keys.map(publicKey);
  }

  /** Creates a key for the developer; the raw secret is returned only once. */
  async createKey(developer: Developer, dto: CreateDeveloperKeyDto) {
    const secret = 'gw_' + randomBytes(24).toString('hex');
    const saved = await this.keys.save(
      this.keys.create({
        developerId: developer.id,
        name: dto.name,
        keyHash: hashKey(secret),
        keyPrefix: secret.slice(0, 10),
        rateLimitPerMinute: this.rateLimitFor(developer.tier),
      }),
    );
    return { ...publicKey(saved), secret };
  }

  async revokeKey(developerId: string, keyId: string) {
    const key = await this.keys.findOne({ where: { id: keyId, developerId } });
    if (!key) throw new NotFoundException('Key not found');
    await this.keys.delete(key.id);
  }

  /** Usage summary across all of this developer's keys. */
  async usage(developerId: string) {
    const keys = await this.keys.find({ where: { developerId } });
    const keyIds = keys.map((k) => k.id);
    if (keyIds.length === 0) {
      return { totalRequests: 0, requests24h: 0, keys: 0 };
    }
    const since = new Date(Date.now() - 24 * 60 * 60 * 1000);
    const [totalRequests, requests24h] = await Promise.all([
      this.logs.count({ where: { apiKeyId: In(keyIds) } }),
      this.logs.count({
        where: { apiKeyId: In(keyIds), createdAt: MoreThan(since) },
      }),
    ]);
    return { totalRequests, requests24h, keys: keyIds.length };
  }
}
