# Experimental Bun executables

woctl's npm entry point and normal Node build remain unchanged. Bun 1.5 adds an ahead-of-time (AOT) compiler. It can produce a faster local executable from the TypeScript CLI entry, but AOT support is experimental and the complete CLI is not yet a self-contained binary distribution.

Install the Bun version in [`.bun-version`](../../.bun-version) and the usual workspace dependencies, then run from `apps/woctl`:

```sh
just compile                            # dist/compiled/woctl-aot
just compile --mode=jit                 # packaged Bun JIT runtime
just compile --mode=bytecode            # packaged Bun with ESM bytecode
just compile --explain=trim              # AOT with --trim; print the retention report
just compile --explain=summary           # AOT; explain slow paths
```

Use `--outdir=/some/directory` to keep experiments separate from the current checkout, or `--outfile=/some/file` to specify an exact executable path. The build compiles the native CLI entry, preserves the CLI's runtime package boundary, and disables environment-variable inlining and executable autoload of dotenv, bunfig, tsconfig and package.json. The default output does not replace `dist/cli.js` or the normal launcher. A candidate is installed at its output path only after isolated smoke checks pass for version, help, usage errors, prompt rendering, Markdown stdin, a SQLite query and controlled failure with the worker runtime missing. The compiled output directory is not included in the npm package.

## Install locally

From `apps/woctl` on macOS or Linux:

```sh
just install local
file ~/.local/bin/woctl
```

This builds the AOT executable, runs the same isolated smoke checks, and atomically replaces `~/.local/bin/woctl` with the executable file itself, including when the previous entry is a symlink. There is no shell wrapper, symlink, or automatic runtime selection. Run `just install local` again to update it; `just compile` alone does not update the installed file. The npm entry point remains unchanged, and the runtime limits below still apply.

## Analyze before building

```sh
just compile-explain        # bun check --aot --explain
just compile-explain trim   # source-graph trim report, without emitting an executable
just compile-explain json   # detailed, machine-readable explanation
```

The source-only check sees the unexternalized dependency graph. For the actual executable's trim report, use `just compile --explain=trim`; external packages retained by the executable are accounted for there. Reports can be large. Measure real commands after changing a hot path instead of treating the number of warnings or the percentage of directly compiled property accesses as a performance target.

Bun's [`--explain` documentation](https://bun.com/docs/compiler/explain) describes slow-path causes, and its [AOT documentation](https://bun.com/docs/compiler/aot) describes the compiler's runtime restrictions. Useful optimization targets include unnecessary imports and allocations. For example, the CLI imports its local filesystem adapter from `@wener/common/fs/node`, which avoids loading the ORM-backed server filesystem adapter. Do not remove safe dynamic-property handling, validation or optional functionality solely to satisfy a compiler hint.

## Runtime limits

- The compiled CLI trusts the build-time dotenv-disabled configuration, not a runtime `--no-env-file` flag. Local credential access and Vault authorization are unavailable if the compiled trust marker is missing, an explicit Bun env-file override is present, or TLS validation is disabled. In compiled Bun mode, `secret get/set/delete` and configuration secret references prefer `Bun.secrets` when available. They require a working platform credential store and do not retry with a different backend after an operation fails.
- Basic local commands can run without a separately installed Bun executable. SQLite starts an isolated worker with `bun` from PATH in compiled mode, because the executable is not itself a Bun interpreter. Use the same Bun version as the build. Normal Node and Bun script execution still start the worker with `process.execPath`.
- PDF, Excel, image conversion and Telegram MTProto have external runtime packages, native addons or WASM/worker resources. These are not included in the compiled program. External resolution from an arbitrary working directory and complete document/native functionality have not been qualified for distribution. Use the npm/Node CLI for them.
- `--trim` is not a general dependency tree-shaking switch. Dynamic schema compilation, dynamic imports and native addons can require the whole runtime. With Bun 1.5.0 and the current CLI dependency graph, the trimmed candidate was the same size as the untrimmed AOT executable.
- Smoke checks cover the listed local commands on the build platform only. They do not certify live providers, arbitrary resource dependencies, or all operating systems. A compiled command is never retried automatically in another runtime.
