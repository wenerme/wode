# 配置与服务选择

## Native 文件格式

默认入口是 `~/.wode/woctl.yaml`。`--config ./woctl.yaml` 优先于 `WOCTL_CONFIG`，后者优先于默认路径。只接受 `.yaml` / `.yml`；同目录、同扩展名的 `woctl.<context>.yaml` 是 context 文件。自定义 `team.yml` 对应 `team.dev.yml`。

Native 命令还会从当前工作目录向上查找到最近的 Git 根目录，读取项目级的 `service.yaml`、`.wode/service.yaml` 和 `woctl.yaml`（主配置文件本身只读取一次）。目录层按 Git 根到当前目录合并；同名 service 整条覆盖，`defaults.services` 按键覆盖。项目 lookup 文件是只读输入，配置命令只保存到主配置或选中的 context 文件。没有 Git 根时不启用项目 lookup。

基础文件 `woctl.yaml`：

```yaml
version: 1
currentContext: local
services:
  - name: search
    type: duckduckgo
  - name: db
    type: sqlite
    readOnly: true
    options:
      filename: ':memory:'
  - name: local-system
    type: system
defaults:
  services:
    duckduckgo: search
    sql: db
    system: local-system
```

context 文件 `woctl.dev.yaml`：

```yaml
title: 开发环境
services:
  - name: search
    type: duckduckgo
    options:
      timeout: 10000
  - name: reader
    type: base
defaults:
  services:
    duckduckgo: search
```

Native parser 要求 `services` 是数组，每项有唯一 `name`，并且有 `type` 或 `api`。两者同时提供时优先使用 `type`；建议仅填一个以避免误解。只写 `provider` 的数组项不合法。`defaults` 必须是 `{ services: { ... } }`，不能直接写 `defaults: { sql: db }`。内部内存索引的 services map 和 flat defaults 不属于 native 文件格式。

不支持在文件内写 `contexts`、`removeServices`。旧 `mcpServers` 也会报错，请迁移到 [`services` 下的 `type: mcp`](service/mcp.md#迁移旧配置)。context 文件不能写 `version` 或 `currentContext`。名称匹配 `[a-zA-Z0-9][a-zA-Z0-9_.-]*`。同一文件内服务重名会报配置错误。

## Context 与覆盖

选择顺序：`--context/-c` → `WOCTL_CONTEXT` → 基础文件 `currentContext` → `local`。`context show/use/remove <name>` 的目标名称也参与本次目标选择。

```sh
woctl --config ./woctl.yaml context create dev
woctl --config ./woctl.yaml context list --json
woctl --config ./woctl.yaml -c dev context show --json
woctl --config ./woctl.yaml context use dev
woctl --config ./woctl.yaml -c local service list --json
```

非 `local` context 必须有对应物理文件。缺失基础文件或 `local` 文件可使用空配置；其他缺失 context 不会自动创建。`context use` 修改基础文件的默认选择；`-c` 只影响本次调用。

基础与 context 的服务按名称合并，**同名条目整条替换**，不是逐字段合并。defaults 按键覆盖。AI providers 和 prompts 也按名称覆盖；`defaultModel` 优先采用 context 值。

用同名 `disabled: true` 条目可以在 context 中禁止继承服务。也支持 `enabled: false`，两种标志不能矛盾。删除 context 自有条目后，继承项可能重新出现。没有删除继承服务的 tombstone 语法。

## 服务选择与默认值

SQL、DuckDuckGo、system 和 OpenObserve 的领域命令支持：

```sh
woctl -c local sql --list-services --json
woctl -c local sql query 'SELECT 1 AS value' --service db --json
woctl service default set sql db
woctl service default show --json
woctl service default unset sql
```

领域命令先取已启用且 provider 类型相符的候选项，依次使用显式 `--service`、该 provider 默认值、唯一候选服务。多个候选且没有默认值时会失败，必须显式选择；默认值无效也不会静默换连接。provider 别名会归一化；若同时给别名和正式名称设置不同默认值，会产生冲突。默认键推荐 `sql`、`duckduckgo`、`system`、`openobserve`。

`--list-services` 只用于领域根命令，例如 `sql --list-services`；不能与 `query` 等子命令合用，列出已启用项及默认标记，不连接服务。领域命令本身仍受 context 可见性过滤。

`service call <service> <tool>` 和 `service inspect <service>` 直接以位置参数指定服务，无需 `--service`，也不按 defaults 选择。MCP 以 server 位置参数选择；AI 以 `--model` / `--provider` 和 `defaultModel` 选择。它们没有该领域根命令的 `--list-services` 合同。typed registry 的默认值按能力注入，例如 `defaults: { fetch: 'reader' }`，不要把它当 native `defaults.services` 的完整 CLI 选择规则。

## 编辑与认证

```sh
woctl service add search --type duckduckgo
woctl service add local-system --type system
woctl service remove search
```

`service add` 直接维护当前 context 配置，使用 `--type`、`--base-url`、`--id`、`--title`、`--description`、重复的 `--header` 和 `--option` 等参数。`--option auth.username=value` 这样的点号路径会生成嵌套 options；provider 注册的 options schema 会在保存前校验。默认 `readOnly: true`，`--writable` 保存为 `readOnly: false`。

配置编辑命令保存到所选 context 文件；基础服务条目由基础文件维护。`service remove` / `default unset` 只删除 context 自有项，不直接删除继承项。保存会重排 YAML、丢失注释，但保留允许的扩展字段。Native store 检查读取版本并使用锁及临时文件；出现 busy 或 changed 错误时重新加载，不要把它当作跨任意外部编辑器的事务保证。

| 环境变量 | 用途 |
| --- | --- |
| `WOCTL_CONFIG` | Native 配置入口 |
| `WOCTL_CONTEXT` | 本次 context |
| `WOCTL_LOG_LEVEL` | 日志级别 |

旧 `WOCLI_CONFIG/CONTEXT/LOG_LEVEL` 仍作为读取回退，`WOCTL_*` 优先。

### 环境变量引用

在普通配置字段里写 `${env.NAME}`，不添加另一套 `xxxEnv` 字段。例如：

```yaml
services:
  - name: observe
    type: openobserve
    baseUrl: '${env.OPENOBSERVE_URL}'
    options:
      accessToken: '${env.OPENOBSERVE_TOKEN}'
  - name: docs
    type: fs
    options:
      url: https://dav.example.test/files/
      username: '${env.DAV_USERNAME}'
      password: '${env.DAV_PASSWORD}'
```

只识别 `${env.NAME}`，其中变量名是 `[A-Za-z_][A-Za-z0-9_]*`。可以拼接字符串，例如 `Authorization: 'Bearer ${env.TOKEN}'`。缺失时报错；空值仍是空字符串，接着按原字段规则校验。变量值只展开一次，不转成布尔值或数字，不执行表达式。`${NAME}` 和 `{{…}}` 不属于此配置语法；`$${env.NAME}` 可写出字面的 `${env.NAME}`。在 shell 命令里用单引号传包含引用的参数。

完整 URL 可以由一个变量提供。URL 中拼接的凭据、路径和查询参数按组件编码；主机名和端口引用分别校验。URI 中 Basic 认证的顺序是 `https://username:password@host/`，优先使用独立字段以免把凭据带入 URL。账号展示、配置保存、帮助和本地预览依然使用原配置，不写回展开值。只对要创建的服务或要请求的 AI endpoint 展开连接配置；不会替换服务/模型标识、选项键、业务输入或提示词正文。

原有整值 `env://NAME`、旧配置中的 `*Env` 继续作为输入兼容；新配置与服务选项目录只使用普通字段。若同时填写旧服务字段与其新字段，服务拒绝运行并提示冲突。不会自动重写已有配置。

项目根目录的 dotenv 文件按以下优先级提供引用值：`process.env` > `.env.local` > `.env` > `.wode/.env.local` > `.wode/.env`。dotenv 只由 Node native host 读取，不写回 `process.env`，Web 和 shell host 需要显式注入 `getEnv`。

### 本机秘密引用

可以把值存入本机系统凭据库，再在受信的用户配置（默认 `~/.wode`）中引用它。以下示例假定 `./private` 已存在且只允许当前用户写入：

```sh
woctl secret set USERNAME "$XYZ"
woctl secret set LINEAR_KEY --input @./private-token
woctl secret get LINEAR_KEY --mask
woctl secret get USERNAME --reveal
woctl secret get LINEAR_KEY --secret-out ./private/linear-token
```

`set` 直接新建或覆盖同名条目，不要求 `--yes`；旧脚本仍可传 `--yes`，显式 `--yes=false` 则拒绝写入。`set` 只接受一种输入：位置参数 `VALUE`、`--input @文件` 或 `--input -`（管道，不接受终端直接输入）。位置参数即使用 `"$XYZ"` 传递，也会暴露在进程参数里；真实密码或 token 用文件或管道，例如 `printf '%s' "$XYZ" | woctl secret set LINEAR_KEY --input -`。位置值以 `-` 开头时，把值放在 `--` 之后：`woctl secret set USERNAME -- "$XYZ"`。

输入必须是非空 UTF-8，最多 16 KiB，结尾换行原样保存。存储条目的 service 是 `woctl`，name 是命令中指定的名称。

`get` 不默认显示值，必须选一个输出方式：

- `--mask` 用于核对：只显示少量头尾，中间固定 `****`，例如 `wener` 显示 `w****r`。按长度最多显示头尾各 1–4 个 Unicode 码点；较短、隐藏部分字符变化少时减少，明显重复或纯数字格式全部隐藏。规则只是保守判断，不估算真实熵。控制字符转义，输出补一个显示用换行。可接管道，但仍可能含部分原值，不宜公开记录。找不到或无法读取时非零退出，不输出预览；这不验证 token 能否登录远端服务。
- `--reveal` 在真实终端显示文本，不额外包引号；控制字符转义，最后加一个用于显示的换行。不能用于管道。
- `--stdout` 把原值的 UTF-8 字节写到非终端 stdout，不补换行。可接管道或重定向；接收方和重定向文件的权限由调用者负责。原生 CLI 在等待管道写入时收到中断会退出 `130`，已交付的字节无法撤回。
- `--secret-out FILE` 以 `0600` 独占创建文件，不覆盖、不补换行。

这些模式不能和 `--json`、`--output`、`--format` 或 `--compact` 一起用。Vault 的终端 JSON 和数据库凭据的私有文件限制不变。当前不提供按是否存在决定写入的选项。

`woctl secret list` 始终在命令帮助里；能否枚举由所选后端决定。macOS 的 Node 入口直接调用 Keychain：在默认钥匙串中按 `Service=woctl` 和通用密码类型查询，只列可用于 `get` 的 Account 名，不取密码值。交互默认每行一个完整名称；`woctl secret list --json` 返回 `[{"name":"USERNAME"}]`，无匹配才返回 `[]`。当前 `Bun.secrets` 没有枚举接口，选它的 AOT 版本明确报“不支持”，非零退出且不输出列表；不会为枚举切换后端。权限或后端错误也不冒充空列表。

```yaml
services:
  - name: work
    type: linear
    options:
      apiKey: '${secrets.LINEAR_KEY}'
```

只接受凭据字段的整值引用：Linear 的 `options.apiKey` / `options.accessToken`，以及 Vault 或 OpenBao 的 `options.auth.token`。引用名匹配 `[A-Za-z_][A-Za-z0-9_]*`（最多 128 字符）；不支持拼接进其他字符串、headers、URL 或业务输入。`secret` 命令不读取服务配置；帮助、catalog、静态 schema、服务列表和 dry-run 不查询秘密。不将展开值写回配置。

选中受信服务、检查 HTTPS 地址后才查询。使用本机秘密时，`baseUrl` 需为字面的 HTTPS 地址，或省略以使用 provider 固定默认地址，不能通过环境变量选择目标。项目配置不能改变本机凭据服务的选择或覆盖其连接。缺失、为空或无法访问会报错，不回退到环境变量或另一个后端；现有 `${env.NAME}` 凭据仍可使用，适合 CI。

编译版 `woctl` 优先用 `Bun.secrets`；普通 macOS 原生宿主优先用本机 Keychain 端口。命令与配置引用选择同一个后端，访问失败不跨后端重试。实际可访问项取决于系统凭据库和访问权限。用 Bun 直接启动脚本时需要 `--no-env-file`，且不能同时指定 `--env-file`。宿主关闭 TLS 校验、不满足运行时信任条件或没有所需后端时，不能访问本机秘密。

当所有配置都不再引用该值后，可用以下命令移除。`delete` 仍要求 `--yes`：

```sh
woctl secret delete LINEAR_KEY --yes
```

## 宿主边界与核验

Native 使用文件 store、Node 环境变量和显式 SQL/MCP 适配器。Web 默认使用内存 store，可注入 browser storage、fetch、远程 runtime、文件 I/O；不会自动读取 native YAML、进程环境或本机文件。浏览器 storage 使用自己的序列化视图，不应直接复制内部 map 到 native 文件。

配置错误在 native CLI 通常退出 2；配置不可读时 `--help` 可展示核心命令，`info` 可用于恢复诊断。完整错误分类见 [命令约定](patterns.md#错误与退出码)。解析与保存证据对应 `packages/common/src/context/CliConfigLayer.test.ts`、`apps/woctl/src/native/config.test.ts`、`config-ownership.test.ts`、`native-config.integration.test.ts`；本轮仅核对源码，运行状态见 [覆盖表](coverage.md)。
