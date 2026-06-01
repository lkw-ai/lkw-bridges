/**
 * Base config schema shared by every bridge. Each protocol-specific bridge
 * (amqp, kafka, mqtt, ...) extends this with its own `<protocol>:` section
 * via Zod's `extend` / `merge`.
 *
 * YAML is the canonical format. Env var interpolation via `${VAR}` is
 * supported in any string value.
 */
import { z } from 'zod';

export const LogLevelSchema = z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace']);

/** Downstream LKW platform — same for every bridge. */
export const LkwTargetSchema = z.object({
  /** Base URL of the LKW API (e.g. https://api.lkw.digital). */
  apiBaseUrl: z.string().url(),
  /** API key sent as `X-API-Key` header when POSTing /workflows/trigger. */
  apiKey: z.string().min(1),
  /** Per-request timeout in ms (default 30s). */
  requestTimeoutMs: z.number().int().positive().default(30_000),
});

/** Optional Redis for cross-protocol deduplication. */
export const RedisConnectionSchema = z.object({
  url: z.string().min(1),
});

/** Base of every bridge's config — extend in each package. */
export const BaseConfigSchema = z.object({
  logLevel: LogLevelSchema.default('info'),
  lkw: LkwTargetSchema,
  redis: RedisConnectionSchema.optional(),
});

export type BaseConfig = z.infer<typeof BaseConfigSchema>;
export type LkwTarget = z.infer<typeof LkwTargetSchema>;

/**
 * Resolve `${ENV_VAR}` placeholders inside any parsed YAML/JSON value.
 * Throws when a referenced env var is missing — fail-fast over silent
 * misconfiguration.
 */
export function expandEnvVars<T>(value: T): T {
  if (typeof value === 'string') {
    return value.replace(/\$\{([A-Z_][A-Z0-9_]*)\}/g, (_, name: string) => {
      const v = process.env[name];
      if (v === undefined) throw new Error(`Env var \${${name}} referenced in config but not set`);
      return v;
    }) as unknown as T;
  }
  if (Array.isArray(value)) return value.map(expandEnvVars) as unknown as T;
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value)) out[k] = expandEnvVars(v);
    return out as unknown as T;
  }
  return value;
}
