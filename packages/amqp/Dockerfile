# =============================================================================
# @lkw-bridges/amqp — multi-stage Dockerfile
#
# Build context: monorepo root (so npm workspaces can resolve @lkw-bridges/core).
# Built by .github/workflows/publish.yml, image published to
# ghcr.io/lkw-ai/lkw-bridges-amqp:<version>
# =============================================================================

# Stage 1: build (uses workspace, builds both core + amqp)
FROM node:20-alpine AS builder
WORKDIR /repo

COPY package*.json tsconfig.base.json ./
COPY packages/core/package.json ./packages/core/
COPY packages/amqp/package.json ./packages/amqp/
RUN npm ci --workspaces --include-workspace-root

COPY packages/core/tsconfig.json ./packages/core/
COPY packages/core/src ./packages/core/src/
COPY packages/amqp/tsconfig.json ./packages/amqp/
COPY packages/amqp/src ./packages/amqp/src/

RUN npm run build --workspace=@lkw-bridges/core --workspace=@lkw-bridges/amqp

# Stage 2: production
FROM node:20-alpine
WORKDIR /app

COPY package*.json ./
COPY packages/core/package.json ./packages/core/
COPY packages/amqp/package.json ./packages/amqp/
RUN npm ci --omit=dev --workspaces --include-workspace-root && npm cache clean --force

COPY --from=builder /repo/packages/core/dist ./packages/core/dist
COPY --from=builder /repo/packages/amqp/dist ./packages/amqp/dist

ENV NODE_ENV=production

ENTRYPOINT ["node", "/app/packages/amqp/dist/index.js"]
CMD ["/etc/bridge/config.yaml"]
