# Server applications

`apps/server` contains the server entrypoints that share the Wode application and package layers. Each entrypoint is discovered from `src/apps/<name>/main.ts` or `main.bun.ts` and is bundled through the [`server` module](server.just).

Current entrypoints:

- `wener-apis-server`
- `wode-api-server`
- `wode-service-agent`

The entrypoints serve HTTP through Hono. `wener-apis-server` and `wode-api-server` still use a Nest application context to initialize the ORM and services; `wode-service-agent` starts Hono/ConnectRPC directly. The Node bundles leave Nest's optional Express, WebSockets, and microservices adapters external. The SQLite dialect's Bun-only modules are also external; using that branch requires Bun and its dialect adapter.

List the available entrypoints from the repository root:

```bash
just server::list
```

Run or build one entrypoint:

```bash
just server::dev wode-api-server
just server::build wode-api-server
just server::run wode-api-server
```

The package build script builds all discovered entrypoints:

```bash
pnpm build
```

The app justfile declares the same server module and the shared package lifecycle module. Commands also work from app subdirectories:

```bash
cd apps/server
just server::list
just server::dev wode-api-server
just server::build-all
just package::fmt
```

Configuration is loaded by the selected application at runtime. Keep credentials in ignored `.env` files and do not commit environment-specific values.
