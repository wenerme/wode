set positional-arguments
set working-directory := '..'

# Workspace tooling. Package lifecycle tasks live in the package module.

fmt *args:
    #!/usr/bin/env bash
    set -euo pipefail
    if (($# == 0)); then set -- '**/*.{ts,tsx,md}'; fi
    pnpm exec biome format --write "$@" '!packages/common/src/protos/**'

lint *args:
    node scripts/bun-tool.mjs lint "$@"

lint-fix *args:
    node scripts/bun-tool.mjs lint --fix "$@"

style-check *args:
    pnpm exec biome check . "$@"

typecheck *args:
    node scripts/bun-tool.mjs workspace-check "$@"

alias check := typecheck

vitest-test *args:
    pnpm exec vitest run "$@"
