# Wode

The workspace homepage. Waku renders the pages and handles RSC navigation; Hono owns `/api` and its descendants. The only JSON endpoint in this app is `GET /api/live`. No other workspace app or server process is needed to run it.

```sh
pnpm -C apps/wode dev         # http://localhost:6056
pnpm -C apps/wode typecheck
pnpm -C apps/wode test
pnpm -C apps/wode build
```

For Vercel, use `apps/wode` as the root directory with source files outside the root included. Waku's default adapter emits `.vercel/output` from the app directory when `VERCEL=1`. The pinned Waku adapter currently emits a Node.js 22 function, even when the build uses Node.js 24. Check actual SSR, RSC requests, and both JSON and HTML 404 responses in a preview before changing the existing `wode` project.
