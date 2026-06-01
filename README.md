# lkw-bridges

Monorepo of bridges that translate messaging protocols (AMQP, Kafka, MQTT,
SQS, ...) into HTTP webhooks against the [LKW](https://lkw.digital) low-code
workflow platform.

[![License: Apache 2.0](https://img.shields.io/badge/License-Apache_2.0-blue.svg)](https://opensource.org/licenses/Apache-2.0)

## What's here

| Package | Protocol | Docker image |
| :--- | :--- | :--- |
| [`@lkw-bridges/amqp`](./packages/amqp) | AMQP 0-9-1 (RabbitMQ, ActiveMQ, ...) | `ghcr.io/lkw-ai/lkw-bridges-amqp` |
| [`@lkw-bridges/core`](./packages/core) | (internal) shared building blocks | — |

Each bridge reads from a protocol, calls `POST /workflows/trigger/:id` on the
LKW API, and acknowledges / requeues / DLQs based on the response.

## Quick start

Pick the bridge for your protocol and follow its README. Example for AMQP:

```bash
docker run -d \
  --name lkw-bridge \
  -e AMQP_URL=$AMQP_URL \
  -e LKW_API_KEY=$LKW_API_KEY \
  -e REDIS_URL=$REDIS_URL \
  -v $(pwd)/config.yaml:/etc/bridge/config.yaml \
  ghcr.io/lkw-ai/lkw-bridges-amqp:latest
```

Full config reference and `examples/` in each package's README.

## Architecture

```
┌──────────────────┐       ┌───────────────────────┐       ┌──────────────────┐
│  Your system     │  X    │  lkw-bridges-X        │ HTTPS │   LKW Platform   │
│  (legacy ERP,    │ ────▶ │  (container on your   │ ────▶ │  api.lkw.digital │
│  TMS, IoT, etc)  │       │   infrastructure)     │       │  /workflows/...  │
└──────────────────┘       └───────────┬───────────┘       └──────────────────┘
                                       │
                                  ┌────▼────┐
                                  │  Redis  │  ← optional, for idempotency
                                  └─────────┘
```

The bridge runs **on your infrastructure**. Your broker stays on your network;
the only outbound connection is HTTPS to `api.lkw.digital`.

## Layout

```
lkw-bridges/
├── packages/
│   ├── core/                    # @lkw-bridges/core — shared building blocks
│   └── amqp/                    # @lkw-bridges/amqp
│       ├── src/{index, bridge, config}.ts
│       ├── Dockerfile           # build context = monorepo root
│       ├── examples/
│       └── README.md
├── .github/workflows/
│   ├── ci.yml                   # build + test on every push/PR
│   └── publish.yml              # tag `<pkg>@v<x.y.z>` → docker image
├── package.json                 # npm workspaces root
└── tsconfig.base.json           # shared compiler options
```

## Versioning

Each package versions independently. Git tag convention is `<pkg>@v<semver>`
(e.g. `amqp@v0.2.0`); the publish workflow routes the build to the right
package directory and produces `ghcr.io/lkw-ai/lkw-bridges-<pkg>:<version>`.

## Adding a new bridge package

1. `mkdir packages/<protocol>` + create `package.json` depending on `@lkw-bridges/core`
2. Create `src/config.ts` extending `BaseConfigSchema` with your `<protocol>:` section
3. Create `src/bridge.ts` with subscribe/publish loop using `LkwClient` and `DedupService` from core
4. Create `src/index.ts` entrypoint: `loadConfig`, `createLogger`, `createRedis`, `registerShutdown`
5. Copy and adapt `Dockerfile` and `.dockerignore` from `packages/amqp/`
6. Add to the table in this README
7. Tag `<protocol>@v0.1.0` → CI builds and pushes the image

See [`packages/core/README.md`](./packages/core/README.md) for the public API of
the shared package.

## Local development

```bash
git clone https://github.com/lkw-ai/lkw-bridges
cd lkw-bridges
npm install
npm run build        # tsc -b (project references, builds core then bridges)
npm test             # vitest in each workspace
```

## Contributing

PRs welcome. Open an issue first to align on shape if you're adding a new
bridge or making changes to the shared `core` package.

## License

Apache 2.0. See [LICENSE](./LICENSE).
