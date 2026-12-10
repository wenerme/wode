# @wener/apis-app

Minimal Hono + Waku app intended for the existing Vercel `apis` project.

## Running

```bash
pnpm --filter @wener/apis-app dev        # http://localhost:6057
pnpm --filter @wener/apis-app test
pnpm --filter @wener/apis-app typecheck
pnpm --filter @wener/apis-app build
```

- `/api` and `/api/*` go to the Hono app in `src/api.ts` (`basePath('/api')`), wired in `src/waku.server.tsx` as a `waku/adapters/default` middleware. Everything else is handled by Waku pages under `src/pages`.
- `GET /api/live` returns `{ "ok": true, "app": "apis" }` with `Cache-Control: no-store`. Unmatched `/api` paths return a JSON 404.

## Deployment

- Use `apps/apis` as the root directory and include source files outside that root for the workspace manifests and lockfile. `vercel.json` sets `framework: null` and uses a frozen corepack/pnpm install.
- No `outputDirectory`: when `VERCEL=1`, the default adapter writes Build Output API files to `apps/apis/.vercel/output`.
- Waku `1.0.0-rc.6` pins the function runtime to `nodejs22.x`. Do not point the existing `apis` project or its domains at this app until a preview deployment confirms the intended runtime and routes.

## Migration boundaries

- Independent of `apps/server`: no Nest, MikroORM, shared data clients, proxying, or storage.
- Endpoints are stateless. Migrate old endpoints one at a time, with tests using Hono `app.request`.
