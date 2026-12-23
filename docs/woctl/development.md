# Registering services and maintaining CLI documentation

Service definitions, CLI bindings and the application catalog have separate responsibilities. SQL, Redis and Prometheus use these registration APIs. Existing provider adapters continue to work while they are migrated.

## Register typed operations

Declare an oRPC contract, derive the service methods from `ContractRouterClient`, and put a capability token next to the service interface. The token is a plain string at runtime; its type carries the interface:

```ts
// sql/ISqlService.ts
import { defineServiceCapability } from '@wener/common/service/registry';

export interface ISqlService extends AsyncDisposable, ISqlServiceContract { /* instance properties and lifecycle */ }
export const SqlServiceCapability = defineServiceCapability<ISqlService>('sql');
```

Use `defineContractOperation` for contract-based services. It projects input/output schemas and tool metadata from the procedure. The token types the `invoke` service argument:

```ts
import { defineContractOperation } from '@wener/common/service/runtime';
import { SqlServiceCapability } from './ISqlService';
import { SqlServiceContract } from './SqlServiceContract';

const ping = defineContractOperation({
  capability: SqlServiceCapability,
  contract: SqlServiceContract.ping,
  invoke: (sql, input, options) => sql.ping(input, options),
});
```

Type the provider with the service interface itself, `ServiceProviderDefinition<ISqlService>`, and list the token in `provides`. A provider exposing several capabilities uses a union, e.g. `ServiceProviderDefinition<ISearchService | IFetchService>`. `registry.load(SqlServiceCapability, name)` resolves to `ISqlService`; a bare string key loads the same service typed as `unknown`.

The helper checks capability, parsed input and return types. Add the operation map to the provider's `operations` field. Explicit operations form the provider's complete transport tool set; the runtime does not fall back to legacy dispatch for missing names. An empty map exposes no tools. Invalid input, cancellation and read-only violations are checked before loading a service. Non-contract adapters may use `defineServiceOperation` directly.

Keep options schema, aliases, descriptions, examples and contracts on the provider definition. Factory functions create services only when invoked. Native dependencies enter through host driver factories.

For a portable capability such as SQL or filesystem, register each distinct provider against the same contract and bind one command to the capability. A plain alias is another spelling of the provider; an alias selecting a backend (for example `mysql` within `sql`) declares `selectAlias` with a stable variant key, an offline configuration matcher and, when needed, a narrower options schema. Keep inference, validation and driver selection in the domain. Provider aliases must never silently select another backend. A provider filter narrows the candidates before applying a valid default; a missing or disabled default still fails closed.

### Write admission and preflight

For new contract operations, declare `writeRisk: 'write' | 'high-risk-write'` for writes. `destructiveHint` is a descriptive annotation, not a substitute for the confirmation rule. The host reads local operation metadata before using a remote schema, and a remote read-only hint cannot downgrade a known local write. The runtime/provider still enforces `readOnly`; confirmation flags are CLI policy, not SDK credentials.

Use a pure `policy.preflight` for semantic checks that must run on generic dispatch as well as in-process operations, such as SQL parameter precision. A pure `requiresHighRiskConfirmation(config)` hook may only raise a declared write's risk (for example MySQL `exec`). Neither hook may resolve credentials, open files or make requests. Functions stay out of the catalog and wire schema; only the static risk is serialized. Do not add provider-name or operation-name tables to the CLI assembler.

See [SQL operations](../../packages/wener-common/src/service/sql/operations.ts), [Redis operations](../../packages/wener-common/src/service/redis/operations.ts) and [Prometheus operations](../../packages/wener-common/src/service/prometheus/operations.ts).

## Bind a CLI definition

Use `ServiceCliDefinition<S>` for argument preparation and output projection, then pair it with provider identity through `defineServiceCliBinding`. For example:

```ts
import { defineServiceCliBinding } from '@wener/common/service/cli';
import { SqlServiceCapability, SqlServiceProvider } from '@wener/common/service/sql';
import { SQLCliDefinition } from '@wener/common/service/sql/cli';
import { createSqlServiceToolClient } from '@wener/common/service/sql/client';

const binding = defineServiceCliBinding({
  provider: SqlServiceProvider,
  capability: SqlServiceCapability,
  definition: SQLCliDefinition,
  createClient: (runtime, service, options) =>
    createSqlServiceToolClient(runtime, service, options),
});
```

The factory receives `{ readOnly, signal }`. Omit it to use the application's generic remote tool client. Defining, describing and registering a binding does not create a client. The binding snapshots its execution definition and serializable metadata together, including aliases, options, examples and mutation flags.

For a new provider, adapt it with `createServiceProviderAdapter`, add it to `WocliHost.providers`, and pass its binding through `WocliHost.serviceCliBindings`. Built-in bindings live in the `apps/woctl/src/builtin` application assembler; provider-only consumers import individual providers from `@wener/common/service/provider/*`. Avoid importing CLI definitions through a provider entry point. The application assembler does not need a separate command block for each injected binding. Do not inject another copy of an existing built-in command.

`prepare` validates CLI input before creating clients. On a direct command, `tool` links to the contract operation for pre-input admission. An embedding host that selects a service before preparation should pass its effective `writeRisk` in the prepare scope. Without a known configuration, the SQL invocation checks the client's dialect before calling `exec`; a host should supply the risk up front to reject before deferred input. Mutation commands require `readOnly: false` and `--yes`; high-risk writes also require `--confirm-high-risk`. Custom command shapes (such as MCP's positional server selection and multi-server discovery) can use a thin CLI adapter over the same typed client and must apply the same contract's confirmation before deferred input. Host-specific connections use `hostExtensions[].providerPorts`, not a separate command-to-host path. Command names, descriptions and errors use English.

## Output defaults by host

`@wener/common/runtime/agent` detects an agent from an explicit environment record. The native host passes only the relevant launcher variables; an embedded host can pass its own `env`. `createCli` uses the same result for `info` and the compact JSON default. Per-execution and host `outputDefaults`, as well as explicit renderer flags, still take precedence. Standard commands otherwise keep the human default. `Cli.execute` applies the preference once, so pagination, projections and serialization use the same effective renderer. Parsing, registration metadata and service contracts remain environment-independent.

Use the default standard output mode for data commands. Set `output: 'fixed'` on a command or typed service operation when the original fallback is semantically important (for example a download that requires an explicit Base64 selection or a fixed JSONL event stream). Set `output: 'custom'` for a command that owns a separate output grammar, such as a file destination or generated text. A custom command with a data-list branch can call `applyCliOutputDefaults` on the display options in that branch; do not let an implicit presentation choice authorize an input or change a file/stream contract.

Run shared CLI and offline host fixtures from `apps/woctl` using `just cli-test` (`--list` or repeatable `--only <listed-repo-relative-file>`). The runner selects existing, non-ignored files from Git. Use the separate service fixture tasks for their domain tests.

## Reusable redaction

Service and protocol clients preserve the data promised by their contracts. A property name such as `password`, `token` or `headers`, or a value matching a request credential, does not authorize silently replacing or removing business data. Requested normalization, pagination and codecs remain part of the contract; sensitivity-based projection belongs to a separate boundary.

| Boundary | Responsibility |
| --- | --- |
| Service, SDK and internal calls | Keep functional data intact for downstream calls, export and read/write round trips. |
| Server response and client transport | Enforce authorization and the declared response contract. Apply any disclosure policy explicitly to a response copy. A client header or flag expresses a preference and does not grant permission. |
| CLI and UI display | Select a presentation policy independently of the service result. Shared service commands and generic `service call` use `--redact` for an explicit display projection. |
| Logs, diagnostics and configuration inspection | Produce a view appropriate to that diagnostic surface, preserving the structured information callers need to handle an error. |

Keep original data separate from display copies and never store a redacted view in a service cache or feed it back into a mutation. Domain-specific display contracts can define their own visibility controls, such as TSIG `--show-secret`. These controls do not change the native service/client result or authorize disclosure on a remote server.

When a server withholds data, use a declared response representation, contract-defined field omission or an access error. A masked value must not silently stand in for a usable credential or configuration value in the original functional DTO. The client needs to know which representation it requested and received.

`@wener/common/redact` provides the optional projection utility. Shared CLI adaptation applies it after the prepared service invocation succeeds and only when `--redact` is set; domain operation callbacks return original results by default. Generic `service call` follows the same rule for every provider. Direct SDK calls, remote typed clients and MCP result envelopes keep their ordinary contracts. Server applications can select a response policy using their trusted request context; importing this utility installs no server policy.

```ts
import {
  createRedactor, getRedactor, isSensitive, redact, setRedactor,
} from '@wener/common/redact';

const value = { password: 'example-value', label: 'example' };
isSensitive(value); // true
redact(value); // { password: '<redacted>', label: 'example' }

const policy = createRedactor({
  marker: '***',
  sensitiveKeys: ['internalValue'],
  knownSecrets: ['example-custom-secret'],
});
policy.redact(value); // The source value remains unchanged.

const previous = setRedactor(policy);
try {
  getRedactor() === policy; // true
  redact(value); // Uses the current shared policy.
} finally {
  setRedactor(previous);
}
```

`createRedactor` snapshots custom keys, secrets and regex patterns; independent service or request policies should use separate instances. `setRedactor()` without an argument resets the shared default and returns its previous instance. `redact` and `isSensitive` delegate to the current shared instance on each call. Stateless helpers include `redactValue`, `redactText`, `redactMessage`, `isSensitiveKey` and `redactCredentialShapes`; diagnostic helpers can therefore retain a policy independent of global display customization.

The default policy recognizes sensitive key names, config-item records, common token formats, URL credentials and secret query parameters, DSNs, PEM private keys, JSON, YAML and property assignments. It supports non-mutating copies of objects, arrays, Map/Set, Error/cause and common web types, including cyclic/shared references. Accessors are not executed, and custom `toJSON` hooks are disabled on copied objects. Date, RegExp, binary data, functions, streams and arbitrary class instances remain opaque. The generic return type is a convenience for display use; masked fields can contain marker strings rather than their original field type.

Null, undefined, empty strings and whitespace-only strings remain unchanged and are not sensitive, even under a sensitive key or custom rule. This also applies to empty config-item fields, JSON/YAML fields and URL parameter values. Zero and false remain meaningful values. Content detection examines non-empty values independently of field names, including known secrets and custom patterns. URL strings decode query values for detection and retain empty or valueless parameters. YAML retains a syntax-specific adapter because comments, block scalars and aliases require handling beyond a JSON data tree; scalar redaction rules are shared.

Default bounds are 64 levels, 10,000 visited nodes and 1,000,000 UTF-16 units per string. Exceeding a bound masks the affected data conservatively. Free-text diagnostics use `redactMessage`, which preserves individual lines and does not interpret an error message as YAML.

## Export registered metadata

The application API exposes `cli.catalog()` for the complete registered command graph. It includes global flags, aliases, examples, provider options, static tools, contracts and availability requirements. `cli.describe()` retains its selected-context behavior.

```sh
woctl catalog --output json
woctl catalog --output md --output-file commands.md
woctl catalog --service-type pg --output typescript --output-file sql.d.ts
woctl catalog --output jsonschema --output-file catalog.schema.json
```

Catalog generation does not load configuration, resolve credentials or environment context, invoke provider factories, or access remote services. A provider filter accepts canonical names and aliases; capability commands appear for providers that supply the required capability. Host capabilities, such as MCP connectivity, are described separately.

Markdown (including `reference.md`) shows provider options, contract inputs/outputs, and static tool inputs/outputs as TypeScript. For exact defaults and validation constraints, use the original schemas in `--output json`. The `jsonschema` format describes the versioned catalog document, not the native YAML configuration. The standalone TypeScript export includes registered options and contracts or static tools; providers with only runtime discovery contribute no invented method declarations.

## Discover configured services

`@wener/common/service/catalog` exports the read-only `IServiceCatalog` and a browser-safe memory implementation. `getService` and `listService` return public instance descriptions; `listServiceSchema` lists registered types even when no instances exist. Type discovery includes the provider's published JSON Schema when available. Legacy schema converters only run for an explicitly requested `svc type info`. Cursors are scoped to their collection and filters. Instance cursors are local to one configuration snapshot; type cursors can continue across contexts of the same CLI instance because the registered type catalog is shared. The memory implementation returns up to 50 entries by default and invalidates cursors after registration changes.

`await cli.serviceCatalog({ context })` projects the selected config into a memory catalog, the same path `woctl svc list` and `woctl svc get <name>` use. The local instance ID is the config key within that catalog, not the upstream routing `id`. CLI diagnostics such as disabled/default/ambiguous stay in the `svc list` presentation. `svc add` edits the config; the next snapshot reads the change. An ad hoc connection uses the same projection over a command-only overlay and is not persisted.

Hosts building their own catalog can seed it or use `registerService` and `registerServiceSchema` on the memory store. Give readers only its `catalog` interface, and apply visibility policy before adding metadata. Registration only affects discovery: configuration validation, connection settings, credentials, tool schemas, and execution permissions remain in the config/provider/runtime layers. `woctl catalog` is still the separate, static command and provider reference export.

## Native CLI startup

The executable rejects unknown root commands without loading the full CLI. The build derives its root names and aliases from the complete native command registrations; the same argument parser and usage errors still apply. `render`, `markdown`, and `md` use the small render registry without loading service configuration. Web, Shell, and embedded hosts keep their own command registration and use the same offline render definitions.

The npm executable is still `dist/cli.js` (ESM, with a Node shebang). For a POSIX PATH installation, you can instead link `dist/woctl`. This small shell launcher uses Bun when it is on PATH (tested with Bun 1.4.5), otherwise Node. It disables Bun's project dotenv, config/preloads and auto-install. It doesn't retry a failed command on the other runtime. To run Node explicitly, use `node /path/to/dist/cli.js`.

Keep `dist/cli.js` and `dist/chunks/cli/` together when copying the executable; `dist/woctl` is optional and belongs next to `dist/cli.js`.

## Link a private Node host

`woctl/node` is a workspace TypeScript source entry for applications using tsx, Bun or a bundler. It follows the existing workspace web/shell entry pattern; the npm package remains a CLI distribution. Link the source application from the private consumer, using the repository path on your machine:

```sh
pnpm link "$WODE_REPO/apps/woctl"
```

The consumer needs Node.js 24.11 or later. Its existing tsx development command or esbuild build can resolve the linked source and its workspace dependencies:

```ts
import { createNativeHost, createWocliCli, type WocliCommand } from 'woctl/node';

export function createPrivateCli(configPath: string) {
  const native = createNativeHost({ config: configPath });
  const internal: WocliCommand = {
    name: 'internal',
    description: 'Private application commands',
    commands: [{
      name: 'status',
      description: 'Show private application status',
      run: (_input, context) => context.stdout('ready'),
    }],
  };
  return createWocliCli({
    ...native,
    commands: [...(native.commands ?? []), internal],
  });
}
```

Call `cli.execute(argv, io)` from the consuming application's bootstrap. The caller owns process arguments, signal handling and output streams. Importing the Node entry installs no process handlers and does not load a configuration store. Constructing a native host does not execute a command.

Append private service adapters through `providers` and their command bindings through `serviceCliBindings`. Preserve the native `commands` array when adding commands so PDF/XLSX remain available. For an existing private configuration format, supply a `WocliHost.config` adapter that returns the canonical configuration model. The consumer retains its private selection, credentials and deployment policy; shared Linear command and protocol behavior stays in this repository.

The external-consumer regression actually runs local `pnpm link`, typechecks SDK use, bundles through esbuild, and executes public and private commands with Node. This validates workspace linking; it does not test an npm-distributed SDK.

Both ESM and CommonJS builds are covered, including the CommonJS format currently used by wcli. Document resources resolve relative to the module or final bundle. When externalizing PDF/XLSX engines, retain their runtime packages in the consuming application, as wcli already does.

## Regenerate the command reference

From the repository root:

```sh
node --import tsx apps/woctl/scripts/generate-reference.ts --write
node --import tsx apps/woctl/scripts/generate-reference.ts --check
```

The script constructs the native command graph and writes [reference.md](reference.md). It does not load its configuration store. Run `--write` after changing registered metadata and include the resulting reference diff. Use `--check` in validation to detect drift. The same commands are available as `docs:generate` and `docs:check` in `apps/woctl/package.json`.

The reference documents current source metadata. Service guides explain workflows and validation limits; keep those examples in sync when behavior changes. Static documentation does not establish connectivity to any real backend.
