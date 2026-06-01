/**
 * Cross-protocol message deduplication via Redis SETEX.
 *
 * Pattern: claim-on-success
 *   1. Before processing: call isDuplicate(scope, id). If true → ack/skip.
 *   2. Process the message.
 *   3. ONLY on success: call markProcessed(scope, id).
 *   4. If the process crashes between 2 and 3, broker redelivers and we
 *      reprocess — better than dropping messages silently.
 *
 * Fail-open: if Redis is unavailable, isDuplicate returns false and
 * markProcessed swallows the error. Pipeline keeps flowing even when
 * Redis is degraded; we only lose dedup until it recovers.
 */
import { Redis } from 'ioredis';
import type { Logger } from 'pino';

export class DedupService {
  constructor(
    private readonly redis: Redis | null,
    private readonly logger: Logger,
  ) {}

  /** Returns true iff (scope, id) was marked processed within the TTL window. */
  async isDuplicate(scope: string, id: string | undefined | null): Promise<boolean> {
    if (!this.redis || !id) return false;
    try {
      const key = this.buildKey(scope, id);
      const exists = await this.redis.exists(key);
      return exists === 1;
    } catch (err) {
      this.logger.warn({ err }, 'Redis EXISTS failed — proceeding without dedup');
      return false;
    }
  }

  /** Marks (scope, id) as processed for ttlSeconds. No-op when id missing or ttl <= 0. */
  async markProcessed(
    scope: string,
    id: string | undefined | null,
    ttlSeconds: number,
  ): Promise<void> {
    if (!this.redis || !id || ttlSeconds <= 0) return;
    try {
      const key = this.buildKey(scope, id);
      await this.redis.set(key, '1', 'EX', ttlSeconds);
    } catch (err) {
      this.logger.warn({ err, scope, id }, 'Redis SET failed');
    }
  }

  private buildKey(scope: string, id: string): string {
    return `lkw:bridge:dedup:${scope}:${id}`;
  }
}
