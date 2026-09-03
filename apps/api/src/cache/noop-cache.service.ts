import { Injectable, Logger } from '@nestjs/common';
import { CacheService } from './cache.service.interface';

@Injectable()
export class NoopCacheService implements CacheService {
  private readonly logger = new Logger(NoopCacheService.name);
  private readonly store = new Map<string, string>();

  async get<T>(key: string): Promise<T | null> {
    const value = this.store.get(key);
    return value ? (JSON.parse(value) as T) : null;
  }

  async set<T>(key: string, value: T, ttlSec = 300): Promise<void> {
    this.store.set(key, JSON.stringify(value));
  }

  async del(key: string): Promise<void> {
    this.store.delete(key);
  }

  async delByPrefix(prefix: string): Promise<void> {
    for (const key of Array.from(this.store.keys())) {
      if (key.startsWith(prefix)) {
        this.store.delete(key);
      }
    }
  }

  async cached<T>(key: string, ttl: number, loader: () => Promise<T>): Promise<T> {
    const hit = await this.get<T>(key);
    if (hit !== null) return hit;
    const value = await loader();
    await this.set(key, value, ttl);
    return value;
  }

  getClient() {
    this.logger.warn('Redis disabled: using in-memory cache fallback');
    return {} as any;
  }
}
