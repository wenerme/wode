# Linear

`woctl linear` provides a non-interactive, browser-safe GraphQL CLI and reusable service layer for Linear. It never spawns a pager, never prompts interactively on TTY, and never downloads remote attachment images automatically.

## Configure a service

Set `LINEAR_API_KEY` (or an OAuth `LINEAR_ACCESS_TOKEN`) in the environment and configure a named service:

```yaml
version: 1
services:
  - name: work
    type: linear
    readOnly: true
    options:
      apiKey: ${env.LINEAR_API_KEY}
      defaultTeam: ENG
defaults:
  services:
    linear: work
```

- **Endpoint**: defaults to `https://api.linear.app/graphql`; override `baseUrl` on the service when targeting a custom endpoint.
- **Credentials**: configure exactly one of `apiKey` (sent raw in `Authorization`) or `accessToken` (sent as `Bearer <token>`). Use `${env.NAME}` for environment variables or a whole-value `${secrets.NAME}` for a [local credential](../configuration.md#本机秘密引用). Local credentials require a trusted user configuration and an HTTPS endpoint. Help and catalog discovery do not resolve credentials.
- **`defaultTeam`**: non-sensitive exposed configuration (`exposedConfig: ['defaultTeam']`). Creation commands such as `issue create` and `state create` fall back to `defaultTeam` when `--team` is omitted; read commands (`issue list`, `issue search`, `state list`) span all teams unless `--team` is passed (or `state list` falls back to `defaultTeam`).
- **Static discovery**: help and catalog commands never touch environment variables or the network:

```sh
woctl service type linear --typescript
woctl linear --list-services --json
woctl linear --help
woctl catalog --service-type linear
```

## Three-tier risk gates

Every Linear operation declares one of three risk tiers enforced **before** reading `@file`/stdin inputs, resolving credentials, or opening HTTP connections:

| Risk tier | Service config | Required CLI flags | Scope |
| --- | --- | --- | --- |
| `read` | `readOnly: true` or `false` | none | All queries, `schema`, read-only `api` |
| `write` | `readOnly: false` | `--yes` | Standard creates/updates, `issue attach`, `comment create/update/resolve`, `state create/update`, `notification mark-read` |
| `high-risk-write` | `readOnly: false` | `--yes --confirm-high-risk` | All `delete`/`archive`/`unarchive`, `issue batch-update`/`batch-archive`, `team create/update/delete`, `webhook create/update/delete`, `state archive`, `notification archive`, raw GraphQL mutations (`api`) |

Mutations are never automatically retried (`retry: false`), even when `maxRetries > 0` is configured for read requests.

## Local `--dry-run` preview

All mutating commands and `api` support `--dry-run`:

```sh
woctl linear issue create "Fix regression" --team ENG --description @body.md --dry-run --json
woctl linear webhook create --url https://hooks.example.com/linear --resource-type Issue --dry-run --json
woctl linear issue attach ENG-123 ./report.pdf --dry-run --json
woctl linear issue batch-archive ENG-1 ENG-2 --dry-run --json
```

- Runs strictly in-process with refused `fetch` and refused `getEnv` — requires neither `--yes`/`--confirm-high-risk` nor a writable service (`readOnly: false`).
- Validates inputs and outputs a redacted preview (`{ dryRun: true, operation, kind, risk, endpoint, query, variables }`) with user text, identifiers, and secrets replaced by `<redacted>`.
- On `issue attach --dry-run`, measures the local file size via `openBytes` without reading file bytes or touching the network.

## Pagination and exit code 3

Paginated list commands accept:

- `--limit <1..100>` (default `50`)
- `--after <cursor>` (Relay `endCursor` from the previous page)
- `--page-all` (follow Relay cursors automatically up to `--page-limit`)
- `--page-limit <1..100>` (default `10`)
- `--include-archived` (on resources that support archived items)

When a list prints in table, JSONL, or projected format and `pageInfo.hasNextPage` is still `true` (single page or truncated at `--page-limit`), `woctl` writes a continuation hint (`--after <endCursor>`) to `stderr` and exits with **`3`** (`SERVICE_CLI_EXIT_MORE_RESULTS`). Whole `--json` / `--output yaml` preserves `pageInfo` directly and exits `0`.

## Command reference by domain

### Viewer, organization & quota

```sh
woctl linear whoami                              # alias: status
woctl linear org get
woctl linear rate-limit
```

### Teams & workflow states

```sh
woctl linear team list --limit 25                # alias: ls
woctl linear team get ENG
woctl linear team members ENG --query Ada
woctl linear team create "Platform" --key PLT --yes --confirm-high-risk
woctl linear team update TEAM_ID --name "Core Platform" --yes --confirm-high-risk
woctl linear team delete TEAM_ID --yes --confirm-high-risk

woctl linear state list                          # global or filtered via --team ENG
woctl linear state create "In Review" --team TEAM_ID --type started --color "#f2c94c" --yes
woctl linear state update STATE_ID --name "Code Review" --position 3 --yes
woctl linear state archive STATE_ID --yes --confirm-high-risk
```

### Users & issue labels

```sh
woctl linear user list --query Ada               # alias: ls
woctl linear user get USER_ID

woctl linear label list --team TEAM_ID           # alias: ls
woctl linear label get LABEL_ID
woctl linear label create "regression" --team TEAM_ID --color "#eb5757" --yes
woctl linear label update LABEL_ID --color "#f2994a" --yes
woctl linear label delete LABEL_ID --yes --confirm-high-risk
```

### Issues, relations, comments & attachments

`issue create` and `issue update` accept human-friendly references: team key/name, workflow state name, `@me`/email/name for `--assignee`, project slug/name, label names, and `ENG-123` / Linear URLs for issue and parent references. Long text fields (`--description`, `--body`, `--content`, `--filter`) accept inline text, `@file`, or `-` (stdin), capped at 100,000 UTF-8 bytes.

```sh
woctl linear issue list --team TEAM_ID --priority 1 --updated-after 2026-01-01T00:00:00Z
woctl linear issue mine --all-states
woctl linear issue search "oauth timeout" --include-comments --limit 20
woctl linear issue get ENG-123 --with-comments --with-relations --with-attachments --with-children --json
woctl linear issue children ENG-123
woctl linear issue history ENG-123 --limit 20
woctl linear issue branch feat/eng-123-fix       # alias: branch-lookup

woctl linear issue create "Fix regression" --team ENG --assignee @me --state "In Progress" --description @body.md --yes
woctl linear issue update ENG-123 --state Done --clear-due-date --yes
woctl linear issue add-label ENG-123 LABEL_ID --yes
woctl linear issue remove-label ENG-123 LABEL_ID --yes
woctl linear issue archive ENG-123 --yes --confirm-high-risk
woctl linear issue unarchive ENG-123 --yes --confirm-high-risk
woctl linear issue delete ENG-123 --yes --confirm-high-risk

woctl linear issue relation list ENG-123
woctl linear issue relation add ENG-123 blocks ENG-124 --yes
woctl linear issue relation delete REL_ID --yes --confirm-high-risk

woctl linear comment list ENG-123
woctl linear comment create ENG-123 @comment.md --parent-id COMMENT_ID --yes
woctl linear comment update COMMENT_ID "Updated note" --yes
woctl linear comment resolve COMMENT_ID --yes
woctl linear comment unresolve COMMENT_ID --yes
woctl linear comment delete COMMENT_ID --yes --confirm-high-risk

woctl linear attachment list ENG-123
woctl linear issue link ENG-123 https://github.com/org/repo/pull/42 --title "PR #42" --yes
woctl linear attachment update ATT_ID --title "PR #42 (merged)" --yes
woctl linear attachment delete ATT_ID --yes --confirm-high-risk
```

### File upload (`issue attach`) & batch operations

```sh
woctl linear issue attach ENG-123 ./screenshot.png --title "Error dialog" --yes
woctl linear issue batch-update ENG-1 ENG-2 --state Done --yes --confirm-high-risk
woctl linear issue batch-archive --ids ENG-1,ENG-2 --trash --yes --confirm-high-risk
```

- **`issue attach`** runs a 3-step browser-safe flow (`requestFileUpload` -> presigned `PUT` -> `createAttachment`):
  - Enforces a 20 MiB upload ceiling.
  - Strictly validates the presigned `uploadUrl` against SSRF (`https:` only, no userinfo, default port, allowlisted Linear storage hosts `uploads.linear.app` / `storage.googleapis.com` / `*.storage.googleapis.com`), sends `redirect: 'error'`, strips any `authorization`/`cookie` headers, and never attaches Linear API keys to the storage PUT.
  - If the storage PUT succeeds but `createAttachment` fails, returns `LinearAttachmentBindError` containing the uploaded `assetUrl` so you can bind it with `issue link` without re-uploading.
- **`issue batch-update` / `issue batch-archive`** accept up to 50 issue IDs/identifiers (positional or `--ids`), return a structured `{ total, succeededCount, failedCount, succeeded, failed }` report without silently swallowing item errors, and exit with status `1` if any item failed.

### Projects, project updates, milestones & cycles

```sh
woctl linear project list --team TEAM_ID
woctl linear project search "launch"
woctl linear project get PROJECT_ID
woctl linear project create "Q3 Launch" --team TEAM_ID --target-date 2026-09-30 --yes
woctl linear project update PROJECT_ID --health onTrack --yes
woctl linear project archive PROJECT_ID --yes --confirm-high-risk
woctl linear project unarchive PROJECT_ID --yes --confirm-high-risk
woctl linear project delete PROJECT_ID --yes --confirm-high-risk
woctl linear project status list
woctl linear project label list

woctl linear project-update list --project PROJECT_ID
woctl linear project-update get UPDATE_ID
woctl linear project-update create PROJECT_ID @update.md --health onTrack --yes
woctl linear project-update update UPDATE_ID --body "Revised" --yes
woctl linear project-update archive UPDATE_ID --yes --confirm-high-risk

woctl linear milestone list PROJECT_ID
woctl linear milestone get MILESTONE_ID
woctl linear milestone create PROJECT_ID "Beta" --target-date 2026-08-01 --yes
woctl linear milestone update MILESTONE_ID --name "Public Beta" --yes
woctl linear milestone delete MILESTONE_ID --yes --confirm-high-risk

woctl linear cycle list --team TEAM_ID --state active
woctl linear cycle get CYCLE_ID
woctl linear cycle create TEAM_ID --starts-at 2026-07-01T00:00:00Z --ends-at 2026-07-15T00:00:00Z --yes
woctl linear cycle update CYCLE_ID --name "Sprint 14" --yes
woctl linear cycle archive CYCLE_ID --yes --confirm-high-risk
```

### Documents & initiatives

```sh
woctl linear document list --project PROJECT_ID
woctl linear document search "architecture"
woctl linear document get DOC_ID
woctl linear document create "Design Doc" --project PROJECT_ID --content @doc.md --yes
woctl linear document update DOC_ID --title "Design Doc v2" --yes
woctl linear document delete DOC_ID --yes --confirm-high-risk

woctl linear initiative list --status Active
woctl linear initiative get INIT_ID
woctl linear initiative create "Reliability 2026" --status Active --yes
woctl linear initiative update INIT_ID --target-date 2026-12-31 --yes
woctl linear initiative archive INIT_ID --yes --confirm-high-risk
woctl linear initiative unarchive INIT_ID --yes --confirm-high-risk
woctl linear initiative delete INIT_ID --yes --confirm-high-risk
woctl linear initiative add-project INIT_ID PROJECT_ID --yes
woctl linear initiative remove-project LINK_ID --yes --confirm-high-risk

woctl linear initiative-update list INIT_ID
woctl linear initiative-update create INIT_ID --body "On track" --health onTrack --yes
```

### Releases & release pipelines

```sh
woctl linear release list --limit 20
woctl linear release get RELEASE_ID
woctl linear release create "v1.4.0" --pipeline PIPELINE_ID --version 1.4.0 --commit-sha deadbeef --yes
woctl linear release update RELEASE_ID --stage STAGE_ID --yes
woctl linear release archive RELEASE_ID --yes --confirm-high-risk

woctl linear release-pipeline list
woctl linear release-pipeline get PIPELINE_ID
```

### Notifications, templates, views, webhooks & agent sessions

```sh
woctl linear notification list --limit 20
woctl linear notification unread-count
woctl linear notification mark-read NOTIF_ID --yes
woctl linear notification archive NOTIF_ID --yes --confirm-high-risk

woctl linear template list
woctl linear template get TEMPLATE_ID

woctl linear view list --model Issue --shared true

woctl linear webhook list
woctl linear webhook create --url https://hooks.example.com/linear --resource-type Issue --label "CI" --yes --confirm-high-risk
woctl linear webhook update WEBHOOK_ID --enabled false --yes --confirm-high-risk
woctl linear webhook delete WEBHOOK_ID --yes --confirm-high-risk

woctl linear agent-session list
woctl linear agent-session get SESSION_ID
```

Note: webhook read/write fragments deliberately omit `secret` so HMAC signing secrets are never echoed to stdout or tables.

## Raw GraphQL `api` & `schema` safety rules

```sh
woctl linear api '{ viewer { id name } }'
woctl linear api @query.graphql --variables-json @vars.json --paginate --page-limit 5
woctl linear api 'mutation($id: String!) { issueArchive(id: $id) { success } }' \
  --variable id=ENG-123 --yes --confirm-high-risk
woctl linear api 'mutation { issueDelete(id: "x") { success } }' --dry-run --json
woctl linear schema --type Issue
```

- **Dual-layer lexical classification**: both the CLI and `LinearService` strip GraphQL `#` comments and string/block-string literals and classify top-level operations:
  - Pure `query` (including anonymous `{ ... }` shorthand) routes to `executeReadGraphql` (`read`).
  - Any document containing a `mutation` (even mixed with queries) routes to `executeWriteGraphql` (`high-risk-write`, requiring `readOnly: false`, `--yes`, and `--confirm-high-risk`).
  - Any `subscription` or malformed/unclassifiable document is rejected fail-closed.
- `LinearService.executeReadGraphql` re-verifies the document server-side so generic `woctl service call` cannot bypass CLI gates.

## Migration from `schpet/linear-cli`

| `schpet/linear-cli` | `woctl linear` | Notes |
| --- | --- | --- |
| `linear auth whoami` | `woctl linear whoami` (or `status`) | Uses the configured `apiKey`/`accessToken`; never reads Keychain silently |
| `linear issue view ENG-123 --no-pager --no-comments --json` | `woctl linear issue get ENG-123 --json` | Non-interactive, no pager, opt-in `--with-comments`/`--with-relations`/`--with-attachments`/`--with-children` |
| `linear issue query --all-teams --all-states --search "foo"` | `woctl linear issue search "foo"` | Full-text `searchIssues` across all teams by default |
| `linear issue mine` | `woctl linear issue mine` | Open assigned issues; add `--all-states` to include completed/canceled |
| `linear issue comment add ENG-123 --body-file note.md` | `woctl linear comment create ENG-123 @note.md --yes` | Unified `@file` / `-` text input (100 KB limit) |
| `linear issue link ENG-123 <url> --title "..."` | `woctl linear issue link ENG-123 <url> --title "..." --yes` | Plus `attachment list/update/delete` |
| `linear issue attach ENG-123 ./file.png` | `woctl linear issue attach ENG-123 ./file.png --yes` | SSRF-hardened presigned upload flow (20 MiB cap) |
| `linear issue id` (branch lookup) | `woctl linear issue branch <branch>` | Queries `issueVcsBranchSearch` directly |
| `linear team states` | `woctl linear state list --team <key>` | Plus `state create/update/archive` |
| `linear api --variables-json '...'` | `woctl linear api --variables-json '...'` | Dual-layer read/mutation classification & `--dry-run` |
| `linear issue start` / `pr` / `commits` / `--web` / `auth login` | Out of scope | Local VCS/browser/Keychain helpers stay outside the browser-safe service contract |

## Reuse in another application

Public package entries (all strictly browser-safe and free of `node:*` / `cli/` imports outside `/cli`):

- `@wener/client/linear`: HTTP/GraphQL transport, generated domain operations, connection schemas, DTOs, and error codes.
- `@wener/common/service/linear`: `ILinearService`, `LinearServiceContract`, `LinearServiceProvider`, `LinearOperations`, and browser-safe reusable `flows/` (`pages`, `resolve`, `issue`, `issue-read`, `issue-batch`, `attachment`, `graphql`).
- `@wener/common/service/linear/client`: tool-transport client.
- `@wener/common/service/linear/cli`: declarative command definition and CLI binding.

Validation uses source-derived fixtures and local mocks; it does not require network access to a real Linear workspace.
