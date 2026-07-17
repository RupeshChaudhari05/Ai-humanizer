import { Module } from '@nestjs/common';
import { EventEmitterModule } from '@nestjs/event-emitter';
import { AgentRegistry } from './registry/agent.registry';
import { OrchestratorService } from './orchestrator/orchestrator.service';
import { LlmModule } from '../llm/llm.module';
import { PrismaModule } from '../prisma';
import { CacheModule } from '../cache/cache.module';
import { SPECIALIZED_AGENTS } from './specialized';

@Module({
  imports: [LlmModule, PrismaModule, CacheModule, EventEmitterModule.forRoot()],
  providers: [
    ...SPECIALIZED_AGENTS,
    {
      provide: 'AGENTS',
      useFactory: (...agents: any[]) => agents,
      inject: SPECIALIZED_AGENTS,
    },
    AgentRegistry,
    OrchestratorService,
  ],
  exports: [OrchestratorService, AgentRegistry],
})
export class AgentsModule {}
