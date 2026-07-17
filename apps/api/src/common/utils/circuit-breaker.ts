import { Injectable, Logger } from '@nestjs/common';

interface BreakerState {
  failures: number;
  lastFailure: number;
  state: 'CLOSED' | 'OPEN' | 'HALF_OPEN';
}

const THRESHOLD = 5;
const COOLDOWN_MS = 30_000;

/** Simple per-key circuit breaker. */
@Injectable()
export class CircuitBreaker {
  private readonly logger = new Logger(CircuitBreaker.name);
  private readonly map = new Map<string, BreakerState>();

  async exec<T>(key: string, fn: () => Promise<T>): Promise<T> {
    const s = this.get(key);
    if (s.state === 'OPEN') {
      if (Date.now() - s.lastFailure > COOLDOWN_MS) {
        s.state = 'HALF_OPEN';
        this.logger.warn(`Circuit ${key} → HALF_OPEN (probe)`);
      } else {
        throw new Error(`Circuit ${key} OPEN`);
      }
    }
    try {
      const r = await fn();
      if (s.state === 'HALF_OPEN') {
        s.state = 'CLOSED'; s.failures = 0;
        this.logger.log(`Circuit ${key} → CLOSED (recovered)`);
      }
      return r;
    } catch (err) {
      s.failures++; s.lastFailure = Date.now();
      if (s.failures >= THRESHOLD) {
        s.state = 'OPEN';
        this.logger.error(`Circuit ${key} → OPEN after ${s.failures} failures`);
      }
      throw err;
    }
  }

  isOpen(key: string): boolean { return this.get(key).state === 'OPEN'; }

  private get(key: string): BreakerState {
    let s = this.map.get(key);
    if (!s) { s = { failures: 0, lastFailure: 0, state: 'CLOSED' }; this.map.set(key, s); }
    return s;
  }
}
