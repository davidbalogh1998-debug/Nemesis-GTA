import { Injectable, OnModuleDestroy } from '@nestjs/common';
import Redis from 'ioredis';
import { config } from '../config/config';

@Injectable()
export class RedisService implements OnModuleDestroy {
  readonly client = new Redis(config.redisUrl, { maxRetriesPerRequest: 2, lazyConnect: false });
  /** Fix ablakos rate limit. true = engedélyezett. */
  async hit(key: string, limit: number, windowSec: number): Promise<boolean> {
    if (!config.rateLimit) return true;
    const k = `rl:${key}`;
    const n = await this.client.incr(k);
    if (n === 1) await this.client.expire(k, windowSec);
    return n <= limit;
  }
  async onModuleDestroy() { this.client.disconnect(); }
}
