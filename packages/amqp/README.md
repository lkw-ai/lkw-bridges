# @lkw-bridges/amqp

> AMQP → HTTP bridge for the [LKW](https://lkw.digital) low-code workflow platform.
>
> Subscribes to RabbitMQ (or any AMQP 0-9-1 broker) on your infrastructure and
> POSTs message payloads to LKW workflow trigger endpoints. Lets you connect any
> AMQP-speaking legacy system to LKW workflows **without modifying the platform**.

Part of the [`lkw-bridges`](https://github.com/lkw-ai/lkw-bridges) monorepo.

[![License: Apache 2.0](https://img.shields.io/badge/License-Apache_2.0-blue.svg)](https://opensource.org/licenses/Apache-2.0)

## Why this exists

LKW is a horizontal low-code workflow platform — its public contract is HTTP
(webhooks, REST API). When a client's legacy system speaks AMQP internally and
can't easily emit HTTP webhooks, you have two options:

1. Modify the LKW platform to natively consume AMQP. Couples the platform to one
   client's infrastructure choice — every other client carries the weight.
2. **Run this bridge** on the client's infrastructure. AMQP stays on their side;
   LKW stays HTTP-only. New protocols → new packages in this monorepo.

Same model n8n / Zapier / Make use for input adapters.

## Quick start

### 1. Write a config

```yaml
# config.yaml
logLevel: info

amqp:
  url: ${AMQP_URL}              # amqp://user:pass@broker.client.local:5672

lkw:
  apiBaseUrl: https://api.lkw.digital
  apiKey: ${LKW_API_KEY}        # LKW workflow API key

redis:
  url: ${REDIS_URL}             # optional, only if you want dedup

queues:
  - name: orders.created
    workflowId: 5e816a27-9c3d-4e4e-90f0-ce1fb585f4bb
    prefetch: 1
    requeueOnFailure: false
    dedupTtlSeconds: 86400      # 24h idempotency window per messageId
```

See [`examples/config.arcom.yaml`](./examples/config.arcom.yaml) for a complete real-world example.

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
5. On `2xx`: ACK the message + mark as processed in Redis.
6. On `4xx`: NACK without requeue → message goes to DLQ.
7. On `5xx` or network error: NACK with `requeueOnFailure` policy.

```
┌──────────────┐         ┌───────────────────┐         ┌──────────────────┐
│  Client      │  AMQP   │  lkw-bridge-amqp  │  HTTPS  │   LKW Platform   │
│  System X    │ ──────▶ │  (this service)   │ ──────▶ │  api.lkw.digital │
│  (publishes) │         │                   │         │  /workflows/...  │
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

## License

Apache 2.0. See [LICENSE](../../LICENSE).
