# Wode Storybook

The public workbench for `@wener/ui`. Component stories are colocated with their source in [`packages/ui`](../../packages/ui). The app adds a welcome page, a theme reference, and composed examples backed by local fixtures. It does not require application services or credentials.

```sh
pnpm -C apps/storybook dev                   # http://localhost:6055
pnpm -C apps/storybook typecheck
pnpm -C apps/storybook build                 # apps/storybook/storybook-static
pnpm -C apps/storybook smoke                 # requires Playwright Chromium
```

Use `packages/ui` for documentation of an individual component and `apps/storybook/src/patterns` for examples that combine components. Do not change existing story titles or IDs when moving a story: published links include those IDs. The app keeps the UI coverage check and also verifies that its landing page links resolve in the built story index.

## Vercel

Create a separate Vercel project for the catalog (for example, `wodestory`). Do not switch either the existing `wode` or `apis` project to this directory.

| Setting                                            | Value                                                  |
| -------------------------------------------------- | ------------------------------------------------------ |
| Root Directory                                     | `apps/storybook`                                       |
| Include source files outside of the Root Directory | On (for the workspace lockfile and `packages/ui`)      |
| Framework                                          | Other (static output)                                  |
| Node.js                                            | 24.x                                                   |
| Install, build, output                             | Read from [`vercel.json`](vercel.json) in the app root |

Keep this app's `vercel.json` in `apps/storybook`. During the migration, leave the existing project settings and domains in place until their replacement apps are ready. GitHub Pages continues to build `packages/ui` with its own `/wode/` base. Do not set that base for this Vercel project.

Build a preview in the catalog project from a revision containing the app before promoting it. Check `/`, `/index.json`, `/iframe.html`, the theme page, and a legacy permalink like `/?path=/story/primitive-button--default`. Verify the catalog's own production domain afterward; the existing `wode` and `apis` domains should still point to their current deployments.
