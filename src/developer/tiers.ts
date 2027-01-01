/**
 * Subscription tiers a developer can be on. For now they differ by rate limit;
 * monthly quotas and billing hook into this map in later phases.
 */
export interface Tier {
  label: string;
  rateLimitPerMinute: number;
  /** Max requests allowed per calendar month. */
  monthlyQuota: number;
  /** Price in the smallest currency unit (e.g. paise/cents); 0 = free. */
  pricePerMonth: number;
}

export const TIERS = {
  free: {
    label: 'Free',
    rateLimitPerMinute: 60,
    monthlyQuota: 10_000,
    pricePerMonth: 0,
  },
  pro: {
    label: 'Pro',
    rateLimitPerMinute: 1000,
    monthlyQuota: 1_000_000,
    pricePerMonth: 50_000,
  },
} satisfies Record<string, Tier>;

export type TierName = keyof typeof TIERS;

export const DEFAULT_TIER: TierName = 'free';

export function isTier(value: string): value is TierName {
  return value in TIERS;
}
