/**
 * Pino logger factory with sane defaults for bridges:
 *   - structured JSON output (stdout, consumed by Docker logs / log shippers)
 *   - service name as base context
 *   - level configurable from config or env
 */
import pino, { type Logger, type Level } from 'pino';

export function createLogger(opts: { service: string; level?: Level }): Logger {
  return pino({
    level: opts.level ?? 'info',
    base: { svc: opts.service },
  });
}

export type { Logger };
