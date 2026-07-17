import { Injectable, Inject } from '@nestjs/common';
import type { AgentPhase } from '@aiwp/shared';
import { AgentBase } from '../base/agent.base';

@Injectable()
export class AgentRegistry {
  private readonly map = new Map<string, AgentBase<unknown, unknown>>();

  constructor(@Inject('AGENTS') agents: AgentBase<unknown, unknown>[]) {
    for (const a of agents) this.map.set(a.name, a);
  }

  get(name: string): AgentBase<unknown, unknown> | undefined {
    return this.map.get(name);
  }

  all(): AgentBase<unknown, unknown>[] {
    return [...this.map.values()];
  }

  byPhase(phase: AgentPhase): AgentBase<unknown, unknown>[] {
    return this.all().filter((a) => a.phase === phase);
  }

  names(): string[] {
    return [...this.map.keys()];
  }
}
