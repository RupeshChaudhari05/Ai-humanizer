import { Global, Module } from '@nestjs/common';
import Redis from 'ioredis';
import { CACHE_SERVICE, REDIS_CLIENT } from './cache.service.interface';
import { RedisCacheService } from './redis.cache.service';

@Module({
  providers: [
    {
      provide: REDIS_CLIENT,
      useFactory: () => {
        return new Redis({
          host: process.env.REDIS_HOST ?? 'localhost',
          port: Number(process.env.REDIS_PORT ?? 6379),
          password: process.env.REDIS_PASSWORD || undefined,
          db: Number(process.env.REDIS_DB ?? 0),
          keyPrefix: process.env.REDIS_KEY_PREFIX ?? 'aiwp:',
          maxRetriesPerRequest: 3,
          lazyConnect: false,
          enableReadyCheck: true,
        });
      },
    },
    { provide: CACHE_SERVICE, useClass: RedisCacheService },
    RedisCacheService,
  ],
  exports: [CACHE_SERVICE, REDIS_CLIENT, RedisCacheService],
})
@Global()
export class CacheModule {}
