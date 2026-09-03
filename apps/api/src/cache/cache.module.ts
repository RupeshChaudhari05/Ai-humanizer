import { Global, Module } from '@nestjs/common';
import Redis from 'ioredis';
import { CACHE_SERVICE, REDIS_CLIENT } from './cache.service.interface';
import { RedisCacheService } from './redis.cache.service';
import { NoopCacheService } from './noop-cache.service';
import { NoopRedisClient } from './noop-redis.client';

const disableRedis = process.env.DISABLE_REDIS === 'true' || process.env.DISABLE_REDIS === '1';

@Module({
  providers: [
    {
      provide: REDIS_CLIENT,
      useFactory: () => {
        if (disableRedis) {
          return new NoopRedisClient();
        }

        const redis = new Redis({
          host: process.env.REDIS_HOST ?? 'localhost',
          port: Number(process.env.REDIS_PORT ?? 6379),
          password: process.env.REDIS_PASSWORD || undefined,
          db: Number(process.env.REDIS_DB ?? 0),
          keyPrefix: process.env.REDIS_KEY_PREFIX ?? 'aiwp:',
          lazyConnect: true,
          enableReadyCheck: false,
          maxRetriesPerRequest: null,
          enableOfflineQueue: true,
        });
        redis.on('error', () => {
          // Prevent unhandled Redis errors from crashing startup.
        });
        return redis;
      },
    },
    { provide: CACHE_SERVICE, useClass: disableRedis ? NoopCacheService : RedisCacheService },
    disableRedis ? NoopCacheService : RedisCacheService,
  ],
  exports: [CACHE_SERVICE, REDIS_CLIENT],
})
@Global()
export class CacheModule { }
