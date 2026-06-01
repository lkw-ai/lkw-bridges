# @lkw-bridges/core

Shared building blocks for LKW bridges. Not standalone — depended on by each
protocol-specific package (`@lkw-bridges/amqp`, future `@lkw-bridges/kafka`, etc).

## What's here

| Export | Use |
| :--- | :--- |
| `BaseConfigSchema`, `LkwTargetSchema`, `RedisConnectionSchema`, `expandEnvVars` | Compose a Zod schema for your bridge config; YAML + `${ENV_VAR}` interpolation built-in |
| `loadConfig(path, schema)` | Read YAML, expand env, validate against your schema |
| `LkwClient` | POST to `/workflows/trigger/:id` with retry semantics (4xx permanent, 5xx retryable) |
| `DedupService` | Redis SETEX–based claim-on-success deduplication |
| `createRedis(url, logger)` | Hardened ioredis client (`enableOfflineQueue: false`, debounced error logs) |
| `createLogger({ service })` | Pino logger factory |
| `registerShutdown(logger, [cb...])` | Wire SIGTERM/SIGINT to cleanup |

## Pattern for a new bridge package

```ts
import { z } from 'zod';
import {
  BaseConfigSchema,
  loadConfig,
  LkwClient,
  DedupService,
  createRedis,
  createLogger,
  registerShutdown,
} from '@lkw-bridges/core';

// 1. Extend the base config with your protocol-specific section
const MyBridgeConfigSchema = BaseConfigSchema.extend({
  myProtocol: z.object({ /* ... */ }),
});

// 2. Load + validate
const config = loadConfig(process.argv[2], MyBridgeConfigSchema);

// 3. Bootstrap shared services
const logger = createLogger({ service: 'lkw-bridge-myproto', level: config.logLevel });
const redis  = config.redis ? createRedis(config.redis.url, logger) : null;
const lkw    = new LkwClient(config.lkw.apiBaseUrl, config.lkw.apiKey, config.lkw.requestTimeoutMs, logger);
const dedup  = new DedupService(redis, logger);

// 4. Implement your protocol-specific subscribe/publish loop
// 5. Wire shutdown
registerShutdown(logger, [() => myCleanup(), () => redis?.quit()]);
```

See `packages/amqp` for a complete reference implementation.

## License

Apache 2.0.
