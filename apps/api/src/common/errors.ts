export class DomainError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'DomainError';
  }
}

export class AgentExecutionError extends Error {
  constructor(
    public readonly agentName: string,
    public readonly cause: unknown,
  ) {
    super(`Agent ${agentName} failed: ${cause}`);
    this.name = 'AgentExecutionError';
  }
}

export class PartialGenerationError extends Error {
  constructor(
    public readonly completedPhases: string[],
    public readonly skippedAgents: string[],
  ) {
    super(`Partial generation: completed ${completedPhases.length} phases, skipped ${skippedAgents.length} agents`);
    this.name = 'PartialGenerationError';
  }
}

export class ProviderUnavailableError extends Error {
  constructor(
    public readonly provider: string,
    public readonly model: string,
  ) {
    super(`LLM provider ${provider} (${model}) unavailable after all retries`);
    this.name = 'ProviderUnavailableError';
  }
}

export class NotFoundError extends Error {
  constructor(resource: string, id?: string) {
    super(`${resource}${id ? ` (${id})` : ''} not found`);
    this.name = 'NotFoundError';
  }
}
