import { Controller, Get, Inject } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { HealthCheck, HealthCheckService, PrismaHealthIndicator } from '@nestjs/terminus';
import { PrismaService } from '../prisma/prisma.service';
import { Redis } from 'ioredis';
import { REDIS_CLIENT } from '../cache/cache.service.interface';

@Controller('health')
@ApiTags('Health')
export class HealthController {
  constructor(
    private readonly health: HealthCheckService,
    private readonly db: PrismaHealthIndicator,
    private readonly prisma: PrismaService,
    @Inject(REDIS_CLIENT) private readonly redis: Redis,
  ) { }

  @Get()
  @HealthCheck()
  liveness() {
    return this.health.check([() => ({ api: { status: 'up' } })]);
  }

  @Get('ready')
  @HealthCheck()
  async readiness() {
    const checks = [
      () => this.db.pingCheck('database', this.prisma as any),
    ];

    if (process.env.DISABLE_REDIS !== 'true' && process.env.DISABLE_REDIS !== '1') {
      checks.push(async () => {
        const result = await this.redis.ping();
        if (result !== 'PONG') throw new Error('Redis not responding');
        return { redis: { status: 'up' } };
      });
    } else {
      checks.push(async () => ({ redis: { status: 'disabled' } }));
    }

    return this.health.check(checks);
  }
}
