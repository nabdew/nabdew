import type { ThrottleStore } from './store';

export interface ThrottleRule {
  /** Events allowed per window before a temporary block starts. */
  limit: number;
  windowMs: number;
  /** How long the block lasts. Blocks always expire: no permanent lockouts. */
  blockMs: number;
}

/**
 * Brute-force policy over a ThrottleStore.
 *
 * - `consume` counts every attempt (per-IP request budgets).
 * - `retryAfter` + `fail` count only failures (per-account budgets), so a
 *   legitimate admin who types the right password is not slowed down, and an
 *   attacker cannot lock an account out for longer than one block period.
 */
export class Throttle {
  constructor(
    private readonly store: ThrottleStore,
    private readonly now: () => Date
  ) {}

  /** Returns 0 when allowed, otherwise milliseconds until the next attempt. */
  async consume(rule: ThrottleRule, key: string): Promise<number> {
    const blocked = await this.retryAfter(key);
    if (blocked > 0) return blocked;
    const at = this.now();
    const state = await this.store.increment(key, at, rule.windowMs);
    if (state.count > rule.limit) {
      await this.store.block(key, new Date(at.getTime() + rule.blockMs));
      return rule.blockMs;
    }
    return 0;
  }

  async retryAfter(key: string): Promise<number> {
    const state = await this.store.get(key);
    const until = state?.blockedUntil?.getTime() ?? 0;
    return Math.max(0, until - this.now().getTime());
  }

  /** Record one failure. Returns true when this failure started a block. */
  async fail(rule: ThrottleRule, key: string): Promise<boolean> {
    const at = this.now();
    const state = await this.store.increment(key, at, rule.windowMs);
    if (state.count >= rule.limit) {
      await this.store.block(key, new Date(at.getTime() + rule.blockMs));
      return true;
    }
    return false;
  }

  reset(key: string): Promise<void> {
    return this.store.reset(key);
  }
}
