import { Injectable, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { randomBytes, createHash } from 'crypto';
import { Repository } from 'typeorm';
import { ApiKey } from '../entities/api-key.entity';
import { CreateApiKeyDto, UpdateApiKeyDto } from './dto/api-key.dto';

export function hashKey(raw: string): string {
  return createHash('sha256').update(raw).digest('hex');
}

@Injectable()
export class ApiKeysService {
  constructor(
    @InjectRepository(ApiKey)
    private readonly repo: Repository<ApiKey>,
    private readonly config: ConfigService,
  ) {}

  findAll(): Promise<ApiKey[]> {
    return this.repo.find({ order: { createdAt: 'DESC' } });
  }

  async findOne(id: string): Promise<ApiKey> {
    const key = await this.repo.findOne({ where: { id } });
    if (!key) throw new NotFoundException('API key not found');
    return key;
  }

  /**
   * Creates a key and returns the entity plus the raw secret. The raw secret
   * is only available here — it is never stored and cannot be retrieved later.
   */
  async create(
    dto: CreateApiKeyDto,
  ): Promise<{ apiKey: ApiKey; secret: string }> {
    const secret = 'gw_' + randomBytes(24).toString('hex');
    const defaultLimit = this.config.get<number>('defaultRateLimitPerMinute')!;

    const apiKey = this.repo.create({
      name: dto.name,
      keyHash: hashKey(secret),
      keyPrefix: secret.slice(0, 10),
      rateLimitPerMinute: dto.rateLimitPerMinute ?? defaultLimit,
      expiresAt: dto.expiresAt ? new Date(dto.expiresAt) : null,
    });

    const saved = await this.repo.save(apiKey);
    return { apiKey: saved, secret };
  }

  async update(id: string, dto: UpdateApiKeyDto): Promise<ApiKey> {
    const key = await this.findOne(id);
    if (dto.name !== undefined) key.name = dto.name;
    if (dto.rateLimitPerMinute !== undefined)
      key.rateLimitPerMinute = dto.rateLimitPerMinute;
    if (dto.active !== undefined) key.active = dto.active;
    if (dto.expiresAt !== undefined)
      key.expiresAt = dto.expiresAt ? new Date(dto.expiresAt) : null;
    return this.repo.save(key);
  }

  async remove(id: string): Promise<void> {
    const result = await this.repo.delete(id);
    if (!result.affected) throw new NotFoundException('API key not found');
  }
}
