import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { ThrottlerModule, ThrottlerGuard } from '@nestjs/throttler';
import { APP_GUARD } from '@nestjs/core';
import { ScheduleModule } from '@nestjs/schedule';
import { PrismaModule } from './prisma';
import { JwtAuthGuard } from './common/guards';
import { HealthModule } from './health/health.module';
import { AuthModule } from './modules/auth/auth.module';
import { UsersModule } from './modules/users/users.module';
import { OrganizationsModule } from './modules/organizations/organizations.module';
import { ProjectsModule } from './modules/projects/projects.module';
import { ArticlesModule } from './modules/articles/articles.module';
import { PromptsModule } from './modules/prompts/prompts.module';
import { KnowledgeModule } from './modules/knowledge/knowledge.module';
import { MediaModule } from './modules/media/media.module';
import { AuditModule } from './modules/audit/audit.module';
import { AnalyticsModule } from './modules/analytics/analytics.module';
import { CacheModule } from './cache/cache.module';
import { QueueModule } from './queue/queue.module';
import { RealtimeModule } from './realtime/realtime.module';
import { AgentsModule } from './agents/agents.module';
import { LlmModule } from './llm/llm.module';
import { RagModule } from './rag/rag.module';

@Module({
  imports: [
    // ── Config ──
    ConfigModule.forRoot({ isGlobal: true, expandVariables: true }),
    ScheduleModule.forRoot(),

    // ── Rate limiting ──
    ThrottlerModule.forRoot([
      { name: 'short', ttl: 1000, limit: 30 },
      { name: 'medium', ttl: 10000, limit: 100 },
      { name: 'long', ttl: 60000, limit: 200 },
    ]),

    // ── Core infra ──
    PrismaModule,
    CacheModule,
    QueueModule,
    RealtimeModule,
    HealthModule,

    // ── AI subsystems ──
    LlmModule,
    RagModule,
    AgentsModule,

    // ── Domain modules ──
    AuthModule,
    UsersModule,
    OrganizationsModule,
    ProjectsModule,
    ArticlesModule,
    PromptsModule,
    KnowledgeModule,
    MediaModule,
    AuditModule,
    AnalyticsModule,
  ],
  providers: [
    // Global JWT guard applied to all routes (opt-out with @Public)
    { provide: APP_GUARD, useClass: JwtAuthGuard },
  ],
})
export class AppModule {}
