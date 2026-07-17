import type { Redis } from 'ioredis';

export const REDIS_CLIENT = Symbol('REDIS_CLIENT');
export const CACHE_SERVICE = Symbol('CACHE_SERVICE');

export interface CacheService {
  get<T>(key: string): Promise<T | null>;
  set<T>(key: string, value: T, ttlSec?: number): Promise<void>;
  del(key: string): Promise<void>;
  delByPrefix(prefix: string): Promise<void>;
  cached<T>(key: string, ttl: number, loader: () => Promise<T>): Promise<T>;
  getClient(): Redis;
}
