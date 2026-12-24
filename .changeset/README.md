# npm release preflight (no publication)

Changesets is configured for the `develop` base branch and public npm access.
Private packages are excluded; this setup does not publish even public packages,
create tags, open release PRs, change versions, or commit anything. There is no
active preflight workflow or Changesets CLI dependency yet. Build CI runs only
the offline release-plan guard tests.

The preflight can inspect at most `@wener/ai`, `@wener/utils`, `@wener/common`,
`@wener/server`, and `@wener/console`. This list is an upper bound, not approval
to release any of them. Each run must supply the exact, nonempty set of intended
`package@version` entries for that commit as CSV, not just package names. For
example, `@wener/ai@0.0.0,@wener/utils@0.0.0` illustrates the input format only;
it does not name approved versions. Only stable `public` releases to `latest`
are supported. Reject missing or extra entries, version mismatches, tag actions,
and packages outside the five-package scope.

## Activation plan

1. In an isolated checkout, generate a minimal lockfile update for exactly
   `@changesets/cli@3.0.3` with pnpm `12.4.2`, without scripts or unrelated
   upgrades, and verify a frozen install under the existing
   `minimumReleaseAge: 1200` policy. Do not exempt packages or bypass policy
   checks. The lock probe did not produce an acceptable diff: isolated offline
   resolution lacked CLI metadata, and retries did not complete workspace policy
   verification and resolution under the allowed registry access. Leave the CLI
   and workflow disabled until this gate passes.
2. Add a manual preflight job to the existing Build workflow. Accept optional
   `npm_release_packages` only on `workflow_dispatch` in `wenerme/wode` on
   `refs/heads/develop`, and skip the job when it is empty. Depend on successful
   `build`, `storybook`, and `waku-apps` jobs from the same workflow run. Give the
   preflight job only `contents: read`. Check out the run's exact SHA without
   persisting Git credentials. Use Node `24.15.0`, pnpm `12.4.2`, Bun from
   `.bun-version`, and just `1.58.0`; install from the frozen lockfile and use
   `https://registry.npmjs.org` without npm credentials or OIDC. Pass the CSV via
   an environment variable, not shell interpolation of the workflow expression.
3. Produce an original JSON plan with `changeset publish-plan --output <file>`.
   Check it with the guard's `plan` command against the expected set and record
   its SHA-256 before the workspace build or packing. After the build, check that
   both the original plan bytes and checkout SHA are unchanged, and pack only that plan with
   `changeset pack --from-publish-plan <file> --out-dir <dir>`. Run the guard's
   `pack` and `verify` commands against the original plan, expected set, pack
   directory, and exact checkout SHA. Upload only the verified original plan and
   pack output with its manifest, associated with that same SHA. Recheck the
   recorded original plan digest and actual commit SHA immediately before upload.
   A rejected plan, failed build, or failed verification must produce no upload.

The guard is covered by offline synthetic tests and format checks using local
tarballs. The attempted local Changesets CLI pack did not complete before the
timeout; it produced no verified release artifact. Before adding the preflight
job, run the pinned CLI's real plan and pack flow on a frozen installation, and
verify its actual output with both `pack` and `verify` guard commands.

The pinned CLI's two preflight commands are plan and pack only. An artifact is
not release approval and does not verify npm Trusted Publisher bindings. No live
publication, automatic tagging, or production workflow is part of activation.
