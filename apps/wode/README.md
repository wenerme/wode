# Wode

The Wode Console uses the shared shell, collapsible sidebar, and mobile navigation drawer from `@wener/ui`. The overview links to workspace projects, the API directory, and the independent Storybook. Waku renders pages and handles RSC navigation; Hono owns `/api` and its descendants. The only JSON endpoint in this app is `GET /api/live`.

```sh
pnpm -C apps/wode dev         # http://localhost:6056
pnpm -C apps/wode typecheck
pnpm -C apps/wode test
pnpm -C apps/wode build
```

The `wode` Vercel project uses `apps/wode` as the root directory and includes workspace sources outside that root. The build emits `.vercel/output`; leave the Vercel output directory override empty. The pinned adapter produces a Node.js 22 function from a Node.js 24 build.
