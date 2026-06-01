# lkw-bridges

> Monorepo of LKW bridges — adapters that translate external messaging
> protocols (AMQP, Kafka, MQTT, SQS, ...) into HTTP webhooks against the
> [LKW](https://lkw.digital) low-code workflow platform.

[![License: Apache 2.0](https://img.shields.io/badge/License-Apache_2.0-blue.svg)](https://opensource.org/licenses/Apache-2.0)

## Why bridges exist

LKW's public contract is **HTTP** (webhooks + REST API). When a client's legacy
system speaks a different protocol internally and can't easily emit HTTP, we
don't bend the platform — we run a bridge on the client's infrastructure that
translates protocol → HTTP. Same model n8n / Zapier / Make use for input
adapters; same model Airbyte uses for source connectors.

This is the **opposite** of bundling brokers into the platform. The platform
stays horizontal and stable; protocol diversity is absorbed by tiny adapters
that ship and version independently.

## Available bridges

| Package | Protocol | Status | Docker image |
| :--- | :--- | :--- | :--- |
| [`@lkw-bridges/amqp`](./packages/amqp) | AMQP 0-9-1 (RabbitMQ, ActiveMQ, …) | ✅ v0.2.0 | `ghcr.io/lkw-ai/lkw-bridges-amqp` |
| `@lkw-bridges/kafka` | Apache Kafka | 🛣️ roadmap | — |
| `@lkw-bridges/mqtt` | MQTT (IoT) | 🛣️ roadmap | — |
| `@lkw-bridges/sqs` | AWS SQS | 🛣️ roadmap | — |
| `@lkw-bridges/redis-streams` | Redis Streams | 🛣️ roadmap | — |
| `@lkw-bridges/gcp-pubsub` | Google Cloud Pub/Sub | 🛣️ roadmap | — |

Roadmap is **demand-driven**: a bridge is built when a real client needs it,
not speculatively. PR welcome — open an issue first to align on shape.

## Architecture

```
┌──────────────────┐  ┌──────────────────────────────────────────────┐
│                  │  │ Monorepo (this repo)                          │
│  Client system   │  │                                                │
│  (legacy ERP/    │  │  packages/core/  ← shared building blocks     │
│  TMS/IoT/etc)    │  │    ├─ LkwClient (HTTP retry)                  │
│                  │  │    ├─ DedupService (Redis SETEX)              │
│       │          │  │    ├─ Config base (Zod)                       │
│       │ X        │  │    └─ Logger, shutdown helpers                │
│       ▼          │  │                                                │
│   Broker         │  │  packages/amqp/   ← uses @lkw-bridges/core    │
│   (AMQP/Kafka/   │  │  packages/kafka/  ← uses @lkw-bridges/core    │
│    MQTT/...)     │  │  packages/...                                 │
│       │          │  └──────────────────────┬───────────────────────┘
│       ▼          │                          │
│  lkw-bridges-X   │   subscribes             │ HTTPS POST
│  (container on   │ ──────────────────────▶ │  /workflows/trigger
│  client's infra) │                          ▼
└──────────────────┘                  ┌─────────────────────┐
                                      │   LKW Platform      │
                                      │  api.lkw.digital    │
                                      └─────────────────────┘
```

## Layout

```
lkw-bridges/
├── packages/
│   ├── core/                    # @lkw-bridges/core — shared building blocks
│   │   └── src/{config, lkw-client, dedup, redis-factory, logger, shutdown, loader}.ts
│   ├── amqp/                    # @lkw-bridges/amqp
│   │   ├── src/{index, bridge, config}.ts
│   │   ├── Dockerfile           # build context = monorepo root
│   │   ├── examples/config.arcom.yaml
│   │   └── README.md
│   └── ...                      # other protocol packages
├── .github/workflows/
│   ├── ci.yml                   # build + test on every push/PR
│   └── publish.yml              # tag `<pkg>@v<x.y.z>` → docker image
├── package.json                 # npm workspaces root
└── tsconfig.base.json           # shared compiler options
```

## Versioning

**Each package versions independently.** Bridge AMQP at v0.8 can coexist with
bridge Kafka at v0.1 — no lockstep release pressure. Git tag convention is
`<pkg>@v<semver>` (e.g. `amqp@v0.2.0`); the publish workflow routes the build
to the right package directory and produces `ghcr.io/lkw-ai/lkw-bridges-<pkg>:<version>`.

`@lkw-bridges/core` is the only package that breaks this rule informally — when
its public API changes in a breaking way, every package that depends on it
bumps its own major. Keep the core API surface small to make this rare.

## Adding a new bridge

1. `mkdir packages/<protocol>` + create `package.json` depending on `@lkw-bridges/core`
2. Create `src/config.ts` extending `BaseConfigSchema` with your `<protocol>:` section
3. Create `src/bridge.ts` with subscribe/publish loop using `LkwClient` and `DedupService` from core
4. Create `src/index.ts` entrypoint: `loadConfig`, `createLogger`, `createRedis`, `registerShutdown`
5. Copy and adapt `Dockerfile` and `.dockerignore` from `packages/amqp/`
6. Add to the table in this README
7. Tag `<protocol>@v0.1.0` → CI builds and pushes the image

See [`packages/core/README.md`](./packages/core/README.md) for the public API of
the shared package.

## License

Apache 2.0. See [LICENSE](./LICENSE).

## Related projects

- [`lkw-ai/lkw`](https://github.com/lkw-ai/lkw) — the LKW platform itself (proprietary)
