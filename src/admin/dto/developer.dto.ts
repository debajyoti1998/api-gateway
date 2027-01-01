import { IsBoolean, IsIn, IsOptional } from 'class-validator';
import { TIERS } from '../../developer/tiers';

export class UpdateDeveloperDto {
  /** Disable to block the developer's access (login + their keys keep failing). */
  @IsOptional()
  @IsBoolean()
  active?: boolean;

  /** Admin override of the developer's subscription tier. */
  @IsOptional()
  @IsIn(Object.keys(TIERS), {
    message: `tier must be one of: ${Object.keys(TIERS).join(', ')}`,
  })
  tier?: string;
}
