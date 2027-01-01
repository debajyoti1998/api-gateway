import { IsBoolean, IsOptional, IsString, IsUrl, Matches } from 'class-validator';

export class CreateDevRouteDto {
  @IsString()
  name: string;

  @Matches(/^\/[^\s]*$/, {
    message: 'pathPrefix must start with "/" and contain no spaces',
  })
  pathPrefix: string;

  @IsUrl({ require_tld: false, require_protocol: true })
  upstreamUrl: string;

  @IsOptional()
  @IsBoolean()
  stripPrefix?: boolean;
}

export class UpdateDevRouteDto {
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
  active?: boolean;
}
