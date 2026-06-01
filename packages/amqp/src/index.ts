#!/usr/bin/env node
/**
 * lkw-bridge-amqp — entrypoint.
 *
 * Usage:
 *   lkw-bridge-amqp <config.yaml>
 *
 * Or via Docker:
 *   docker run -v ./config.yaml:/etc/bridge/config.yaml \
 *     ghcr.io/lkw-ai/lkw-bridges-amqp:latest
 */
import {
  loadConfig,
  createLogger,
  createRedis,
  LkwClient,
  DedupService,
  registerShutdown,
} from '@lkw-bridges/core';

import { AmqpBridgeConfigSchema } from './config.js';
import { AmqpBridge } from './bridge.js';

async function main(): Promise<void> {
  const configPath = process.argv[2] ?? process.env.LKW_BRIDGE_CONFIG ?? '/etc/bridge/config.yaml';
  const config = loadConfig(configPath, AmqpBridgeConfigSchema);

  const logger = createLogger({ service: 'lkw-bridge-amqp', level: config.logLevel });
  logger.info({ configPath, queues: config.queues.length }, 'Starting bridge');

  // Redis is optional — only needed if any queue uses dedup
  const usesDedup = config.queues.some((q) => q.dedupTtlSeconds > 0);
  const redis = usesDedup && config.redis ? createRedis(config.redis.url, logger) : null;
  if (usesDedup && !redis) {
    throw new Error('At least one queue has dedupTtlSeconds > 0 but `redis` section is missing');
  }

  const lkw = new LkwClient(
    config.lkw.apiBaseUrl,
    config.lkw.apiKey,
    config.lkw.requestTimeoutMs,
    logger,
  );
  const dedup = new DedupService(redis, logger);
  const bridge = new AmqpBridge(config, lkw, dedup, logger);
  await bridge.start();

  registerShutdown(logger, [
    () => bridge.stop(),
    async () => {
      if (redis) await redis.quit().catch(() => {});
    },
  ]);
}

main().catch((err) => {
  console.error('Fatal:', err);
  process.exit(1);
});
