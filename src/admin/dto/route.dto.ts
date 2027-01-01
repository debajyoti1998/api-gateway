import { Type } from 'class-transformer';
import {
  IsBoolean,
  IsInt,
  IsObject,
  IsOptional,
  IsString,
  IsUrl,
  Matches,
  Min,
  ValidateNested,
} from 'class-validator';

/**
 * Credentials the gateway injects into the upstream request. Values are secrets
 * (e.g. a backend API key) and are encrypted before being stored.
 */
export class InjectDto {
  /** Headers to add/overwrite, e.g. { "Authorization": "Bearer sk-..." }. */
  @IsOptional()
  @IsObject()
  headers?: Record<string, string>;

  /** Query params to add, e.g. { "appid": "abc123" }. */
  @IsOptional()
  @IsObject()
  query?: Record<string, string>;
}

export class CreateRouteDto {
  @IsString()
  name: string;

  /** Must start with "/" and contain no spaces, e.g. "/weather". */
  @Matches(/^\/[^\s]*$/, {
    message: 'pathPrefix must start with "/" and contain no spaces',
  })
  pathPrefix: string;

  @IsUrl({ require_tld: false, require_protocol: true })
  upstreamUrl: string;

  @IsOptional()
  @IsBoolean()
  stripPrefix?: boolean;

  @IsOptional()
  @IsBoolean()
  isPublic?: boolean;

  @IsOptional()
  @IsInt()
  @Min(1)
  rateLimitPerMinute?: number | null;

  @IsOptional()
  @IsBoolean()
  active?: boolean;

  @IsOptional()
  @ValidateNested()
  @Type(() => InjectDto)
  inject?: InjectDto;
}

export class UpdateRouteDto {
  @IsOptional()
  @IsString()
  name?: string;

  @IsOptional()
  @Matches(/^\/[^\s]*$/, {
    message: 'pathPrefix must start with "/" and contain no spaces',
  })
  pathPrefix?: string;

  @IsOptional()
  @IsUrl({ require_tld: false, require_protocol: true })
  upstreamUrl?: string;

  @IsOptional()
  @IsBoolean()
  stripPrefix?: boolean;

  @IsOptional()
  @IsBoolean()
  isPublic?: boolean;

  @IsOptional()
  @IsInt()
  @Min(1)
  rateLimitPerMinute?: number | null;

  @IsOptional()
  @IsBoolean()
  active?: boolean;

  @IsOptional()
  @ValidateNested()
  @Type(() => InjectDto)
  inject?: InjectDto;
}
