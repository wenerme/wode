# woctl

在终端搜索和抓取网页、处理 PDF 和 Excel 文件、调用 MCP 工具、使用 AI 模型，以及渲染 Markdown 和结构化数据。通过 context 管理不同环境的服务连接。

[English](https://github.com/wenerme/wode/blob/develop/apps/woctl/README.md) | [简体中文](https://github.com/wenerme/wode/blob/develop/apps/woctl/README.zh-Hans.md)

[完整使用文档、服务指南与覆盖情况](https://github.com/wenerme/wode/blob/develop/docs/woctl/README.md)

## 安装

需要 **Node.js 24.11 或更高版本**。

```sh
npm install -g woctl
woctl --help
```

也可以直接运行：

```sh
npx woctl --help
```

npm 包包含一个 CLI bundle，安装时会自动安装 PDF、Excel 所需的运行依赖和 WASM 资源，安装后的命令是 `woctl`。

## 快速上手

无需配置服务，即可渲染 Markdown 或转换数据：

```sh
woctl md --text '# Hello'
printf '{"name":"Ada","active":true}' | woctl render - --input json --format yaml
```

添加一个免费的 DuckDuckGo 搜索连接：

```sh
woctl service add search --type duckduckgo
woctl search 'MCP protocol' --limit 5 --json
```

根帮助只列当前 context 中已配置并启用服务的领域命令。未配置时仍可直接运行 `woctl tgbot` 或 `woctl feishu --help` 查看已安装命令；实际调用缺少连接时会提示添加服务。用 `woctl service list` 和 `woctl context show` 检查现有配置。

## 配置

无需加载配置即可查看全部已注册命令和服务类型：

```sh
woctl catalog --output md
woctl catalog --service-type sql --output typescript
woctl catalog --output jsonschema
```

也支持 JSON 与 `--output-file`。JSON Schema 描述 catalog 文档本身。参见[生成的完整命令参考](https://github.com/wenerme/wode/blob/develop/docs/woctl/reference.md)和[注册与文档维护指南](https://github.com/wenerme/wode/blob/develop/docs/woctl/development.md)。

默认配置文件是 `~/.wode/woctl.yaml`：

```yaml
version: 1
currentContext: local
services:
  - name: search
    type: duckduckgo
```

每个服务使用唯一的 `name`，`type` 指定服务适配器。设置 `disabled: true` 可以保留连接配置并禁止调用。

通过 `--config` 或 `WOCTL_CONFIG` 选择其他文件：

```sh
woctl --config ./woctl.yaml service list
```

### 切换环境

context 用于组织一个环境的连接和设置。共享配置放在 `woctl.yaml`，环境配置放在同目录的 `woctl.<context>.yaml`，例如 `woctl.dev.yaml`。

```sh
woctl context create dev
woctl context use dev
woctl context show --json
woctl service list --context local --json
```

`context use` 修改持久化的默认环境，`--context` 只影响本次调用。选择顺序为 `--context` → `WOCTL_CONTEXT` → `currentContext` → `local`。

context 会继承共享服务。同名服务会整条替换共享配置。删除 context 自有条目后，继承的条目可能重新出现。服务和 AI 配置编辑命令写入当前 context 文件；保存会保留扩展字段，但会重新排版 YAML，原有注释不会保留。

| 环境变量          | 用途                                  |
| ----------------- | ------------------------------------- |
| `WOCTL_CONFIG`    | 配置文件路径                          |
| `WOCTL_CONTEXT`   | 本次调用使用的 context                |
| `WOCTL_LOG_LEVEL` | 日志级别，也可通过 `--log-level` 设置 |

旧的 `WOCLI_*` 环境变量仍可作为读取回退，`WOCTL_*` 优先。已有配置文件可以通过 `--config` 显式指定。

## 网页搜索

```sh
woctl search 'TypeScript documentation' --limit 5
woctl search 'MCP examples' --offset 10 --service search --json
```

`search` 按搜索能力选择已配置的 DuckDuckGo 或 Exa 服务，可以用 `woctl service default set search <name>` 设置默认。

DuckDuckGo 搜索无需 API key。优先使用 Instant Answer 结果，无结果时回退到 HTML 搜索；非零 offset 直接使用 HTML 搜索。

配置了多个搜索连接时，可以显式选择，或设置默认连接：

```sh
woctl search 'TypeScript' --service search --json
woctl service default set duckduckgo search
```

## 页面抓取

```sh
woctl service add reader --type direct
woctl fetch https://example.com/ --service reader
woctl fetch https://example.com/ --service reader --no-main --json
```

抓取支持 direct HTTP、Jina 和 Exa。HTML 会转换为 Markdown，默认提取正文，`--no-main` 保留完整页面。多个连接时可用 `woctl service default set fetch <name>` 设置默认。`search`、`fetch` 均支持 `--list-services` 和显式 `--service` 选择。

`woctl search 'query' --fetch` 可以抓取首条搜索结果，`--fetch-limit 3` 抓取多条；通过 `--fetch-service <name>` 独立选择抓取连接。`--raw --json` 可以查看已移除或遮盖认证数据的供应商响应。

## PDF 与 Excel

这些本地命令无需服务配置：

```sh
woctl pdf info document.pdf --json
woctl pdf inspect document.pdf --detail full --text --json
woctl pdf read document.pdf --pages 1-3
woctl pdf parse --list-templates
woctl pdf render document.pdf --page 1 --output page.png
woctl xlsx list workbook.xlsx
woctl xlsx read workbook.xlsx --sheet Data --header --output csv
woctl xlsx edit --create --out workbook.xlsx --csv-file rows.csv
woctl xlsx tidy workbook.xlsx --out compact.xlsx
woctl xlsx export workbook.xlsx --out-dir exported --bom
woctl render document.pdf --format text
woctl render workbook.xlsx --sheet Data --format csv
```

PDF 工具提供元数据、内部结构检查、文本提取、模板解析和 PNG 渲染；XLSX 工具提供工作表、属性、区域读取、单元格与样式编辑、清理和 CSV 导出。覆盖输入工作簿须明确 `--in-place`；`tidy` 会重建工作簿并丢弃绘图等复杂结构。具体选项见 [文档工具指南](https://github.com/wenerme/wode/blob/develop/docs/woctl/documents.md)。

## SQL

`woctl sql` 原生支持 SQLite、PostgreSQL、MySQL 和 ClickHouse。`postgresql` / `pg`、`mysql` 是 `sql` 的别名；`clickhouse` 是独立类型，使用同一套 SQL 命令。

```sh
woctl service add scratch --type sqlite --option filename=:memory:
woctl sql query 'SELECT 42 AS answer' --service scratch --json
woctl sql query @query.sql --service scratch --json
woctl sql --list-services --json
woctl service type sql --typescript
```

还提供 `ping`、`explain`、`table list`、`table info` 和 `exec`。查询使用参数绑定并强制只读；写入须启用 writable 并提供 `--yes`，MySQL 和 ClickHouse 的 `exec` 还需要 `--confirm-high-risk`。连接配置和各后端参数语法见 [SQL 指南](https://github.com/wenerme/wode/blob/develop/docs/woctl/service/sql.md)。

`woctl svc type list` 可查看所有类型，包括 [`webdav`](https://github.com/wenerme/wode/blob/develop/docs/woctl/service/fs.md)（通过 `woctl fs`）、[`mcp`](https://github.com/wenerme/wode/blob/develop/docs/woctl/service/mcp.md) 和 [`nats`](https://github.com/wenerme/wode/blob/develop/docs/woctl/service/nats.md)。

## Redis 与 Valkey

Redis 使用相同的服务注册与选择流程：

```sh
woctl service add cache --type redis --base-url redis://localhost:6379/0
woctl redis ping --service cache --json
woctl redis get example --service cache --json
woctl redis scan --all --match 'app:*' --service cache --json
woctl redis hgetall user:example --service cache --json
woctl redis xrange events --count 20 --service cache --json
woctl service type redis --typescript
```

`valkey` 是别名。服务保留源实现的只读操作、key 前缀隔离、TLS、超时、重试、响应限制和连接释放。凭据可在 options 中通过 `env://NAME` 延迟引用。Node 注入原生 driver，浏览器 bundle 不包含该驱动。详见 [Redis 指南](https://github.com/wenerme/wode/blob/develop/docs/woctl/service/redis.md)。

## 文字转语音

默认使用无需配置 API key 的 Edge provider 生成 MP3：

```sh
woctl tts 'Hello' --output-file hello.mp3
woctl tts voices --locale zh-CN
woctl tts --input @speech.txt --output-file speech.mp3
```

默认音色为 `zh-CN-XiaoxiaoNeural`。Edge 使用内部在线协议，可用性可能变化。模型服务可配置为 `openai-tts`，通过 `--service` 选择并用 `--model`、`--voice` 覆盖。详见 [TTS 指南](https://github.com/wenerme/wode/blob/develop/docs/woctl/service/tts.md)。

## Linear

配置 `linear` 服务，在 `options.apiKey` 或 `options.accessToken` 中使用环境变量引用（例如 `'${env.LINEAR_API_KEY}'`），再调用 issue 与评论命令：

```sh
woctl linear status
woctl linear team ls
woctl linear issue ls --team TEAM_ID --limit 25 --json
woctl linear issue get EX-123 --json --output-file issue.json
woctl linear issue create 'Fix regression' --team TEAM_ID --description @body.md --yes
woctl linear comment create EX-123 @comment.md --yes
```

写操作须同时满足 `readOnly: false` 与 `--yes`，再读取文件和解析认证。也包括团队、状态、用户、项目、issue 更新、筛选和游标分页。参见 [Linear 指南](https://github.com/wenerme/wode/blob/develop/docs/woctl/service/linear.md)及[链接私有 Node 宿主](https://github.com/wenerme/wode/blob/develop/docs/woctl/development.md#link-a-private-node-host)。

## 飞书

未配置时也可先查看飞书帮助，再添加启用的 `feishu` 服务用于调用：

```sh
woctl feishu --help
woctl service add feishu --type feishu --option 'appId=${env.FEISHU_APP_ID}' --option 'appSecret=${env.FEISHU_APP_SECRET}'
woctl feishu api list --api-service im --risk read --json
```

列出和描述 API 目录不需要凭据；实际请求时才读取对应环境变量。未配置服务前可以用 `woctl catalog --output md` 查看完整命令。本地源码开发可使用 [examples/woctl.services.yaml](examples/woctl.services.yaml) 同时启用飞书和 Telegram 命令树。参见 [飞书指南](https://github.com/wenerme/wode/blob/develop/docs/woctl/service/feishu.md)。

## Telegram Bot

Telegram 账号用 `woctl tg auth login` 扫码登录，再用 `woctl tg whoami` 验证会话。CLI 在同一个 Node.js 进程内访问 macOS Keychain，无需 Swift 或 Xcode Command Line Tools。安装时保留可选依赖，首次登录提供自己的 `TELEGRAM_API_ID` 和 `TELEGRAM_API_HASH`。参见 [MTProto 指南](https://github.com/wenerme/wode/blob/develop/docs/woctl/service/telegram-mtproto.md)。

`telegram-bot`（短别名 `tgbot`）使用 Telegram Bot API。可以直接用临时 token 调用，无需保存连接：

```sh
woctl tgbot --token "$TOKEN" whoami --json
woctl tgbot --token "$TOKEN" send --chat 123456789 --text 'Hello' --yes
```

临时服务默认名为 `telegram-bot` 并自动选中。`--service <name>` 可指定临时名称，`--read-only` 限制为只读；否则可通过 `--yes` 执行写操作。凭据只在本次调用的内存中保留。

`tg` 留给 MTProto。旧 Bot API 配置需要将服务类型和对应的默认服务键改为 `telegram-bot`，实例名称和 token 环境变量引用不变。

需要保存连接时，将 bot token 放入 `TELEGRAM_BOT_TOKEN` 后添加：

```sh
woctl service add bot --type telegram-bot --writable --option 'botToken=${env.TELEGRAM_BOT_TOKEN}'
woctl tgbot whoami --json
woctl tgbot send --chat 123456789 --text 'Hello' --yes
woctl tgbot chat get @example_channel --json
woctl tgbot send-document --chat 123456789 --file ./report.pdf --yes
woctl tgbot webhook info --json
woctl tgbot updates --limit 20 --yes --json
```

也支持消息编辑、删除、转发、复制、置顶、聊天成员、callback、机器人命令菜单、文件下载和原始 API 调用。写操作要求可写服务与 `--yes`；读取 updates 可能确认队列，因此同样要求确认。本服务使用 bot token，不提供个人账号登录。参见 [Telegram 指南](https://github.com/wenerme/wode/blob/develop/docs/woctl/service/telegram-bot.md)。

## Prometheus 与 VictoriaMetrics

Prometheus 提供独立的 service 和 CLI，短别名为 `prom`：

```sh
woctl service add metrics --type prometheus --base-url https://metrics.example.test
woctl service default set prometheus metrics
woctl prometheus --list-services --json
woctl prometheus query 'up' --json
woctl prometheus range 'rate(http_requests_total[5m])' --start now-1h --end now --step 60 --json
woctl prometheus query --query @query.promql --json
woctl prometheus labels --json
woctl prometheus label-values job --json
```

将示例 URL 替换为自己的端点。服务还支持 series 发现、指标 metadata、重复 `--match` 过滤、Bearer/Basic/headers 认证和自定义 API 前缀。用 `--option 'accessToken=${env.PROMETHEUS_TOKEN}'` 引用 Bearer token。所选 context 配置并启用 Prometheus 后，根帮助会列出命令；配置前也可用 `woctl prom --help` 查看帮助。多个连接时使用 `--service metrics` 显式选择。详见 [Prometheus 指南](https://github.com/wenerme/wode/blob/develop/docs/woctl/service/prometheus.md)。

## MCP

在 `services` 中添加 `type: mcp` 的服务：

```yaml
services:
  - name: local-tools
    type: mcp
    options:
      transport: stdio
      command: node
      args: [/path/to/mcp-server.mjs]
  - name: remote-tools
    type: mcp
    baseUrl: https://example.test/mcp
    options:
      transport: http
      timeout: 30000
```

使用前替换示例路径和 URL。HTTP 支持 headers 和 `env://NAME` 引用；stdio 还支持 `env` 和 `cwd`。只读操作也会启动 stdio 进程，请只配置可信命令。设置 `enabled: false` 可以禁用服务器。

```sh
woctl mcp servers --json
woctl mcp tools local-tools
woctl mcp tools local-tools --json
woctl mcp tools local-tools tool-name
woctl mcp info local-tools tool-name --json
woctl mcp info local-tools tool-name --typescript
woctl mcp resources local-tools --json
woctl mcp read local-tools 'resource://example' --json
woctl mcp grep '*search*' --json
```

`mcp list` 是 `mcp servers` 的别名。列出已配置的服务器不会建立连接；发现和调用命令会建立连接，并在结束后关闭。HTTP 连接支持 Streamable HTTP 响应，包括 SSE。CLI 提供 MCP 客户端功能，不提供 MCP gateway。

`mcp tools` 默认每行只输出一个工具名。指定工具名可以查看说明与 schema，`--json` 保留完整元数据。`mcp info <server> [tool] --typescript` 将工具合同显示为按 server name 命名的 TypeScript 接口。省略工具名时显示该服务器的所有工具。

`mcp call` 要求服务为 `readOnly: false`，且每次调用都传 `--yes --confirm-high-risk`。调用示例和旧配置迁移见 [MCP 指南](https://github.com/wenerme/wode/blob/develop/docs/woctl/service/mcp.md)。

## Vault 和 OpenBao

两者都在受信的用户配置中使用 `type: vault`。`woctl vault status` 无需 token，`woctl vault kv metadata <mount> <path>` 不读取密钥值。`vault kv get` 要求指定保密文件或使用宿主允许的终端输出。配置、KV v1/v2 和写确认见 [Vault 服务指南](https://github.com/wenerme/wode/blob/develop/docs/woctl/service/vault.md)。

## AI 模型与提示词

添加 provider 和模型，再选择默认模型：

```sh
export OPENAI_API_KEY='your-api-key'
woctl provider add openai --input '{"api":"openai","baseUrl":"https://api.openai.com/v1","apiKey":"${env.OPENAI_API_KEY}"}'
woctl model add chat --provider openai --id gpt-4.1
woctl model use openai/chat
woctl prompt 'Explain this error' --stream
```

支持 OpenAI Chat Completions、OpenAI Responses、Anthropic 和 Gemini 协议。模型 ID 使用 provider 实际提供的名称。添加 Anthropic 模型时需要设置 `--max-output-tokens`。

可以保存常用模板：

```sh
woctl prompt import summarize --text 'Summarize {{text}}'
woctl prompt render summarize --var text='An article to summarize'
woctl prompt @summarize --var text='An article to summarize'
```

`prompt render` 可离线使用。`--dump` 只展示脱敏后的请求，不发送网络请求。`--json` 要求模型返回 JSON object；`--output json` 输出完整响应，`--jsonschema` 用于结构化输出。`p` 是 `prompt` 的别名。

## 服务与输出

查看连接和可用操作：

```sh
woctl service providers
woctl service list --json
woctl service inspect search
woctl service call search search --input '{"query":"MCP protocol"}' --json
```

`service call` 的 `--input` 支持 JSON、`@file.json`，也可使用 `-` 从 stdin 读取。服务调用默认只允许只读操作，需要写操作时显式设置 `readOnly: false`，或在添加服务时使用 `--writable`。

HTTP 服务适配器对接兼容的服务接口：`GET /service/{id}/schema` 和 `POST /service/{id}/call`，与 MCP 的 HTTP transport 分开配置。

脚本中建议使用 `--json`。支持表格输出的命令也提供 `--output` 和 `--format` 字段选择，具体选项见各命令的帮助。

### 渲染文件

```sh
woctl render README.md --no-color
woctl render input.json --format table
woctl render article.md --format text -o article.txt
woctl render report.docx
woctl render report.docx --format md -o report.md --media-dir images
woctl render old-report.doc
woctl render --input latex --text '\frac{x^2+1}{x-1}'
woctl render formula.tex
woctl render report.md --image auto --link auto
woctl render logo.png --image-width 40
woctl render - --input image --image kitty < logo.png
woctl info --json
```

渲染器按文件名识别 Markdown、LaTeX 数学表达式（`.tex`、`.latex`）、JSON、JSONL、YAML 和代码。读取 stdin 时可通过 `--input` 指定类型。在 `render` 命令中，`-o/--output` 指定输出文件，`-f/--format` 指定渲染格式。

Word `.docx` 直接在本机转换为 Markdown，保留常用标题、列表、表格、链接和内嵌图片，不依赖外部转换器。旧版二进制 `.doc` 的内置原生转换限 macOS/Linux 等 POSIX 宿主，需要 PATH 中的 LibreOffice (`soffice`)，在独立临时配置中转换；Windows 需先转换成 `.docx`。stdin 可用 `--input docx|doc` 指定（DOCX 也可自动识别）。`--format md` 导出 Markdown，`--format text` 输出无样式预览，`--format json` 包含图片元数据及转换提示。`--media-dir` 显式导出媒体并生成相对引用，不覆盖已有文件；Native Word 输出文件同样拒绝覆盖。复杂排版及不支持的嵌入内容可能简化或省略；旧格式只建议转换可信文档，独立配置不是文件系统或网络沙箱。详细限制见[文档工具指南](https://github.com/wenerme/wode/blob/develop/docs/woctl/documents.md#word)。

Markdown 终端渲染（也可用 `woctl md`）保留 `#` 至 `######` 标题层级、按宽度换行的 Unicode 表格和 Mermaid 图表。支持 `$…$`、`\(…\)` 行内公式，`$$…$$`、`\[…\]` 块公式，以及 `tex`/`latex` 围栏，使用 Unicode 排版数学符号、分数、根式、上下标和矩阵。纯离线，不需要浏览器或完整 TeX 编译器。图表或公式不支持、排版超过 `--width` 时保留源码。`--format md` 保留 Markdown 源码，`--no-color` 输出无 ANSI 样式的终端文本。

宿主根据 TTY 与环境检测终端能力（`info` 可查看）。Kitty/Ghostty/WezTerm 使用 Kitty 图片协议，iTerm2 使用自身协议；支持 OSC 8 时自动显示可点击链接，否则以文字显示目标地址。未知终端、tmux/screen/Zellij 和重定向默认降级。使用 `--link never|always`、`--image never|always|kitty|iterm2` 可显式覆盖（`--link always` 依赖彩色输出，管道输出时需同时传入 `--color`）。支持独立 PNG/JPEG/GIF/WebP 文件及二进制 stdin；Native 可将非 PNG 图片转成 Kitty 所需的 PNG。`--image-width`、`--image-height`（默认高 40 单元格）、`--upscale` 控制尺寸，`--fallback auto|markdown|describe|none` 控制文字回退，`--max-image-bytes` 限制单张图片大小（默认 4 MiB）。

Markdown 中仅独立成段的本地图片使用协议内联展示；路径相对文档目录（stdin/inline 时为 cwd），目录外路径和符号链接只作文字回退。远程图片不自动下载。`--format text`、`--format md` 和写文件不会包含图片或超链接控制序列。`--no-color` 仅关闭 ANSI 样式，图片可用 `--image never` 独立关闭。

## 排查问题

```sh
woctl info --json
woctl context check --json
woctl service verify --strict --json
woctl --verbose service list
```

`info` 显示运行环境和配置摘要，包括当前使用的配置文件。配置检查在离线状态下进行，不验证远端连通性或凭据。`--strict` 将不支持的服务类型等 warning 视为失败。日志写入 stderr，便于在管道中使用 JSON 输出。

查询具体命令的选项：

```sh
woctl mcp call --help
woctl search --help
woctl prompt --help
```

[源码](https://github.com/wenerme/wode/tree/develop/apps/woctl) · [反馈问题](https://github.com/wenerme/wode/issues)
