import { Injectable, OnModuleDestroy } from '@nestjs/common';

export interface RateLimitResult {
  allowed: boolean;
  limit: number;
  remaining: number;
  /** Unix epoch (seconds) when the current window resets. */
  resetAt: number;
}

interface Bucket {
  count: number;
  windowStart: number;
}

const WINDOW_MS = 60_000;

/**
 * In-memory fixed-window rate limiter (per-minute).
 *
 * NOTE: counters live in this process only. For multi-instance deployments,
 * back this with Redis so limits are shared across replicas.
 */
@Injectable()
export class RateLimitService implements OnModuleDestroy {
  private readonly buckets = new Map<string, Bucket>();
  private readonly sweep: NodeJS.Timeout;

  constructor() {
    // Drop stale buckets periodically so memory does not grow unbounded.
    this.sweep = setInterval(() => this.cleanup(), WINDOW_MS);
    this.sweep.unref?.();
  }

  onModuleDestroy() {
    clearInterval(this.sweep);
  }

  hit(identity: string, limit: number): RateLimitResult {
    const now = Date.now();
    let bucket = this.buckets.get(identity);

    if (!bucket || now - bucket.windowStart >= WINDOW_MS) {
      bucket = { count: 0, windowStart: now };
      this.buckets.set(identity, bucket);
    }

    bucket.count += 1;
    const resetAt = Math.ceil((bucket.windowStart + WINDOW_MS) / 1000);
    const remaining = Math.max(0, limit - bucket.count);

    return {
      allowed: bucket.count <= limit,
      limit,
      remaining,
      resetAt,
    };
  }

  private cleanup() {
    const now = Date.now();
    for (const [key, bucket] of this.buckets) {
      if (now - bucket.windowStart >= WINDOW_MS * 2) {
        this.buckets.delete(key);
      }
    }
  }
}
