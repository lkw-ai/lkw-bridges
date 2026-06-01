/**
 * Hardened Redis client factory — same posture across every bridge.
 *
 * - `maxRetriesPerRequest: 3` bounds command retries
 * - `enableOfflineQueue: false` makes commands fail fast when Redis is down
 *   (instead of buffering forever); bridges prefer to fail-open via DedupService
 * - Error logs include redacted target (no creds)
 */
import { Redis } from 'ioredis';
import type { Logger } from 'pino';

export function createRedis(url: string, logger: Logger): Redis {
  const redis = new Redis(url, {
    maxRetriesPerRequest: 3,
    enableOfflineQueue: false,
    lazyConnect: false,
  });

  const target = redactTarget(url);

  let lastErrorAt = 0;
  redis.on('error', (err) => {
    const now = Date.now();
    if (now - lastErrorAt > 10_000) {
      logger.warn({ err: err.message, target }, 'Redis error');
      lastErrorAt = now;
    }
  });
  redis.on('ready', () => logger.info({ target }, 'Redis connected'));

  return redis;
}

function redactTarget(url: string): string {
  try {
    const u = new URL(url);
    return `${u.protocol}//${u.hostname}:${u.port || '6379'}`;
  } catch {
    return '[invalid redis url]';
  }
}
