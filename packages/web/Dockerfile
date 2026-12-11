FROM oven/bun:1.4.5-alpine AS build

WORKDIR /app

COPY package.json bun.lock tsconfig.json ./
COPY packages/api/patches ./packages/api/patches
COPY packages/web/package.json ./packages/web/package.json
COPY packages/types/package.json ./packages/types/package.json

RUN --mount=type=cache,target=/root/.bun/install/cache bun install --frozen-lockfile --filter web --filter types

COPY packages/web ./packages/web
COPY packages/types ./packages/types

RUN bun --filter web build
RUN cp packages/web/node_modules/fotone/bin/fotone-linux-$(bun -p process.arch) /fotone

FROM scratch

COPY --from=build /app/packages/web/dist /dist
COPY --from=build /app/packages/web/fotone.json /fotone.json
COPY --from=build /fotone /fotone

EXPOSE 3000

CMD ["/fotone"]
