FROM oven/bun:canary-alpine@sha256:97b2c2a6880149219066d29b0c523623dcf37142b0fed9d3926017ebe2faacb6 AS build

ENV NODE_ENV=production

WORKDIR /app

COPY package.json bun.lock ./
COPY packages/api/patches ./packages/api/patches
COPY packages/api/package.json ./packages/api/package.json
COPY packages/types/package.json ./packages/types/package.json

RUN --mount=type=cache,target=/root/.bun/install/cache bun install --frozen-lockfile --production --filter api --filter types

COPY packages/api/src ./packages/api/src
COPY packages/types/src ./packages/types/src

WORKDIR /app/packages/api

RUN bun run compile

FROM alpine:3.24

ENV NODE_ENV=production

WORKDIR /app

COPY --from=build /usr/lib/libstdc++.so.6 /usr/lib/libgcc_s.so.1 /usr/lib/
COPY --from=build /app/packages/api/dist/api ./api

EXPOSE 8080

USER 1000:1000

CMD exec /app/api
