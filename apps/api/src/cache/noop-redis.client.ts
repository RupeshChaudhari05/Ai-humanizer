export class NoopRedisClient {
  ping(): Promise<string> {
    return Promise.resolve('PONG');
  }

  on(): void {
    // noop
  }

  removeAllListeners(): void {
    // noop
  }
}
