# @lkw-bridges/amqp

AMQP → HTTP bridge for the [LKW](https://lkw.digital) low-code workflow platform.

Subscribes to RabbitMQ (or any AMQP 0-9-1 broker) on your infrastructure and
POSTs message payloads to LKW workflow trigger endpoints.

Part of the [`lkw-bridges`](https://github.com/lkw-ai/lkw-bridges) monorepo.

[![License: Apache 2.0](https://img.shields.io/badge/License-Apache_2.0-blue.svg)](https://opensource.org/licenses/Apache-2.0)

## Quick start

### 1. Write a config

```yaml
# config.yaml
logLevel: info

amqp:
  url: ${AMQP_URL}              # amqp://user:pass@broker.local:5672

lkw:
  apiBaseUrl: https://api.lkw.digital
  apiKey: ${LKW_API_KEY}        # LKW workflow API key

redis:
  url: ${REDIS_URL}             # optional, only if you want dedup

queues:
  - name: orders.created
    workflowId: 00000000-0000-0000-0000-000000000000
    prefetch: 1
    requeueOnFailure: false
    dedupTtlSeconds: 86400      # 24h idempotency window per messageId
```

See [`examples/config.example.yaml`](./examples/config.example.yaml) for a more
complete example.

### 2. Run via Docker

```bash
docker run -d \
  --name lkw-bridge \
  -e AMQP_URL=$AMQP_URL \
  -e LKW_API_KEY=$LKW_API_KEY \
  -e REDIS_URL=$REDIS_URL \
  -v $(pwd)/config.yaml:/etc/bridge/config.yaml \
  ghcr.io/lkw-ai/lkw-bridges-amqp:latest
```

### 3. Or via npm

```bash
npm install -g @lkw-bridges/amqp
lkw-bridge-amqp ./config.yaml
```

## How it works

For each `queues[]` entry, the bridge:

1. Asserts the queue (and a DLX/DLQ pair if `requeueOnFailure: false`).
2. Consumes messages with the configured `prefetch`.
3. (Optional) Checks Redis for the `messageId` — skips if already processed.
4. POSTs the payload to `{{lkw.apiBaseUrl}}/workflows/trigger/{{workflowId}}`
   with `X-API-Key: {{lkw.apiKey}}`.
5. On `2xx`: ACK the message + mark as processed in Redis (claim-on-success).
6. On `4xx`: NACK without requeue → message goes to DLQ.
7. On `5xx` or network error: NACK with `requeueOnFailure` policy.

```
┌──────────────┐         ┌───────────────────┐         ┌──────────────────┐
│  Your        │  AMQP   │  lkw-bridge-amqp  │  HTTPS  │   LKW Platform   │
│  broker      │ ──────▶ │  (this container) │ ──────▶ │  api.lkw.digital │
└──────────────┘         └─────────┬─────────┘         └──────────────────┘
                                   │
                              ┌────▼────┐
                              │  Redis  │  ← idempotency (optional)
                              └─────────┘
```

## Config reference

| Field | Type | Required | Default | Description |
| :--- | :--- | :---: | :--- | :--- |
| `logLevel` | enum | no | `info` | `fatal`/`error`/`warn`/`info`/`debug`/`trace` |
| `amqp.url` | string | yes | — | `amqp://` or `amqps://` connection string |
| `amqp.heartbeatSeconds` | int | no | 30 | AMQP heartbeat interval |
| `amqp.clientName` | string | no | `lkw-bridge-amqp` | Shown in RabbitMQ Management UI |
| `lkw.apiBaseUrl` | url | yes | — | e.g. `https://api.lkw.digital` |
| `lkw.apiKey` | string | yes | — | Workflow API key (managed in LKW UI) |
| `lkw.requestTimeoutMs` | int | no | 30000 | Per-request timeout |
| `redis.url` | string | conditional | — | Required if any queue has `dedupTtlSeconds > 0` |
| `queues[].name` | string | yes | — | AMQP queue name |
| `queues[].workflowId` | string | yes | — | LKW workflow UUID to trigger |
| `queues[].prefetch` | int | no | 1 | Per-queue prefetch (keep low for large payloads) |
| `queues[].requeueOnFailure` | bool | no | false | On NACK: requeue (true) or send to DLQ (false) |
| `queues[].dedupTtlSeconds` | int | no | 86400 | Idempotency window in seconds; 0 disables |
| `queues[].routingMap` | record | no | — | Map routing key → workflow ID (overrides `workflowId`) |

### Environment variable interpolation

YAML values support `${ENV_VAR}` syntax. Throws at startup if a referenced env
is missing — fail-fast over silent misconfiguration.

## Operations

- **Health**: process exits non-zero on fatal config errors at startup.
  AMQP reconnects automatically. Logs go to stdout in structured JSON (pino).
- **Dead-letter queue**: when `requeueOnFailure: false`, each queue `X` gets
  a paired `X.dlx` exchange and `X.dlq` queue. Inspect failed messages with
  `rabbitmqadmin get queue=X.dlq ackmode=ack_requeue_true count=5`.
- **Idempotency**: messages with a `messageId` property are deduplicated via
  Redis. The bridge uses **claim-on-success**: the Redis key is written only
  AFTER the LKW workflow returns 2xx. If the bridge crashes between AMQP ACK
  and Redis SET, the broker will redeliver, and we'll reprocess — better to
  occasionally double-process than to silently drop a message.

## Local development

From the monorepo root:

```bash
npm install
npm run build --workspace=@lkw-bridges/amqp
LKW_BRIDGE_CONFIG=packages/amqp/examples/config.example.yaml \
  node packages/amqp/dist/index.js
```

## License

Apache 2.0. See [LICENSE](../../LICENSE).
