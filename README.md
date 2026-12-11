# xyz

This is an ESM-first, TypeScript-first prototype monorepo powered by Bun, Hono, Zod, Preact, Tailwind CSS, Vite,
Playwright, Biome, and OXC.

## Requirements

- `docker` (eg: `brew install orbstack`)
- `mise` (eg: `brew install mise`, add `eval "$(/opt/homebrew/bin/mise activate zsh)"` to your `.zshrc`)

## Development

Setup:

```sh
cp sample.env .env 
mise install
bun install
bun setup
```

Start:

```sh
bun dev
```

API serving at: http://localhost:8080  
Web serving at: http://localhost:3000

Linting and typechecking:

```sh
bun lint
```

Testing:

```sh
bun run test
```

NFR testing:

```sh
bun run build
bun run start
bun --filter nfr test:browser
bun --filter nfr test:e2e
bun --filter nfr test:lighthouse
bun --filter nfr test:load
```

Profiling (avg and peak of cpu and heap):

```sh
bun --filter nfr test:profile
bunx speedscope .report/profile/api/api.cpuprofile
# bunx speedscope .report/profile/api/api.heapprofile not available yet, use Chrome > DevTools > Memory > Load
```

Test images:

```sh
docker build -f ./packages/api/Dockerfile -t api .
docker build -f ./packages/web/Dockerfile -t web .

sed -E 's/localhost/host.docker.internal/g' sample.env > docker.env

docker run --name api --rm -ti --add-host=host.docker.internal:host-gateway -p 8080:8080 --env-file docker.env api
curl --max-time 1 --fail --silent --show-error --output /dev/null http://localhost:8080

docker run --name web --rm -ti --add-host=host.docker.internal:host-gateway -p 3000:3000 --env-file docker.env web
curl --max-time 1 --fail --silent --show-error --output /dev/null http://localhost:3000
```
