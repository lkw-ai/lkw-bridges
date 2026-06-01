/**
 * @lkw-bridges/core — shared building blocks for protocol-specific bridges.
 *
 * Public API:
 *   - Config: BaseConfigSchema, LkwTargetSchema, RedisConnectionSchema,
 *             expandEnvVars, loadConfig
 *   - HTTP:   LkwClient + TriggerResponse
 *   - Redis:  DedupService, createRedis
 *   - Ops:    createLogger, registerShutdown
 */
export {
  BaseConfigSchema,
  LkwTargetSchema,
  RedisConnectionSchema,
  LogLevelSchema,
  expandEnvVars,
  type BaseConfig,
  type LkwTarget,
} from './config.js';
export { LkwClient, type TriggerResponse } from './lkw-client.js';
export { DedupService } from './dedup.js';
export { createRedis } from './redis-factory.js';
export { createLogger, type Logger } from './logger.js';
export { registerShutdown, type ShutdownCallback } from './shutdown.js';
export { loadConfig } from './loader.js';
