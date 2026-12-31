# syntax=docker/dockerfile:1
# The web app and the API in one container, for hosts where services cannot reach each other privately (Render's free plan).
FROM node:24-bookworm-slim AS build
WORKDIR /repo
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates && rm -rf /var/lib/apt/lists/* && npm install -g pnpm@10.34.9
COPY pnpm-lock.yaml pnpm-workspace.yaml package.json tsconfig.base.json ./
COPY packages/financial-domain/package.json packages/financial-domain/
COPY packages/contracts/package.json packages/contracts/
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
RUN pnpm install --frozen-lockfile --filter @finora/api... --filter @finora/web...
COPY packages packages
COPY apps apps
ENV API_INTERNAL_URL=http://127.0.0.1:4000 BUILD_STANDALONE=true NEXT_TELEMETRY_DISABLED=1
# Git does not keep empty folders, so `public` can be missing.
RUN mkdir -p apps/web/public && pnpm build:packages && pnpm --filter @finora/api build && pnpm --filter @finora/web build
RUN pnpm --filter @finora/api deploy --prod --legacy /out && cp -r apps/api/dist /out/

FROM node:24-bookworm-slim
WORKDIR /app
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates && rm -rf /var/lib/apt/lists/*
COPY --from=build --chown=node:node /out ./api
COPY --from=build --chown=node:node /repo/apps/web/.next/standalone ./web
COPY --from=build --chown=node:node /repo/apps/web/.next/static web/apps/web/.next/static
COPY --from=build --chown=node:node /repo/apps/web/public web/apps/web/public
COPY --chown=node:node infrastructure/scripts/start-single.mjs ./
USER node
EXPOSE 10000
CMD ["node", "start-single.mjs"]
