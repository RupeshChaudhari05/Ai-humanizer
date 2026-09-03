import { Injectable, Inject, Logger } from '@nestjs/common';
import Redis from 'ioredis';
import { CacheService, REDIS_CLIENT } from './cache.service.interface';
import { sleep } from '../common/utils';

@Injectable()
export class RedisCacheService implements CacheService {
  private readonly logger = new Logger(RedisCacheService.name);

  constructor(@Inject(REDIS_CLIENT) private readonly redis: Redis) { }

  async get<T>(key: string): Promise<T | null> {
    const v = await this.redis.get(key);
    return v ? (JSON.parse(v) as T) : null;
  }

  async set<T>(key: string, value: T, ttlSec = 300): Promise<void> {
    await this.redis.set(key, JSON.stringify(value), 'EX', ttlSec);
  }

  async del(key: string): Promise<void> {
    await this.redis.del(key);
  }

  async delByPrefix(prefix: string): Promise<void> {
    let cursor = '0';
    let keys: string[] = [];
    do {
      [cursor, keys] = await this.redis.scan(cursor, 'MATCH', `${prefix}*`, 'COUNT', 500);
      if (keys.length) await this.redis.del(...keys);
    } while (cursor !== '0');
  }

  /** Single-flight cache: prevents stampede. */
  async cached<T>(key: string, ttl: number, loader: () => Promise<T>): Promise<T> {
    const hit = await this.get<T>(key);
    if (hit !== null) return hit;

    const lockKey = `lock:${key}`;
    const got = await this.redis.set(lockKey, '1', 'PX', 2000, 'NX');
    if (got === 'OK') {
      try {
        const val = await loader();
        await this.set(key, val, ttl);
        return val;
      } finally {
        await this.redis.del(lockKey);
      }
    }
    // Another worker is computing; wait & retry
    await sleep(50);
    return this.cached(key, ttl, loader);
  }

  getClient(): Redis {
    return this.redis;
  }
}
