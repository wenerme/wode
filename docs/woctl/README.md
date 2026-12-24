# woctl 中文使用文档

woctl 在终端中提供服务发现、SQL 查询、网页搜索、页面抓取、PDF/Excel 文档工具、MCP 客户端、AI 文本生成和本地内容渲染。本文档按当前工作区源码描述行为；安装包与源码版本可能不同，以安装版本的 `--help` 为准。需要 Node.js 24.11 或更高版本。

```sh
npm install -g woctl
woctl --help
woctl version
```

## 从离线命令开始

```sh
woctl md --text '# Hello'
printf '{"name":"Ada","active":true}' | woctl render - --input json --format yaml
woctl info --json
```

渲染无需连接服务。配置文件可显式指定，所有后续示例都可加 `--config ./woctl.yaml`，避免使用现有个人配置。

创建以下 `woctl.yaml`：

```yaml
version: 1
currentContext: local
services:
  - name: search
    type: duckduckgo
  - name: local-system
    type: system
defaults:
  services:
    duckduckgo: search
    system: local-system
```

```sh
woctl --config ./woctl.yaml service list --json
woctl --config ./woctl.yaml search --list-services --json
woctl --config ./woctl.yaml system echo 'Hello' --service local-system --json
woctl --config ./woctl.yaml search 'TypeScript documentation' --limit 5 --json
```

最后一条需要联网。根帮助只列所选 context 有相应已启用服务的领域命令；直接输入已安装命令（例如 `woctl tgbot`、`woctl feishu --help`）仍可查看帮助。实际调用没有匹配服务时会提示添加连接，MCP 还需要宿主提供连接能力。帮助、命令描述和执行使用同一次配置快照。缺少配置时可检查 `service list`、`context show`。

## 阅读顺序

| 文档 | 内容 |
| --- | --- |
| [配置](configuration.md) | native 文件格式、context 合并、默认服务、环境变量和编辑流程 |
| [命令约定](patterns.md) | 真实命令形式、参数类型、文件输入、输出、只读和退出码 |
| [覆盖与证据](coverage.md) | 实现、离线测试源码、实际服务验证及未覆盖项 |
| [完整命令参考](reference.md) | 从注册描述生成的全部命令、选项、别名、示例和服务合同 |
| [注册与文档维护](development.md) | typed operations、CLI binding、静态 catalog 与生成检查 |
| [SQL](service/sql.md) | SQLite、PostgreSQL、MySQL、ClickHouse，支持绑定参数、SQL 文件、查询和确认写入 |
| [Redis / Valkey](service/redis.md) | 只读 key/hash/stream/scan、前缀隔离、TLS 和 native driver |
| [Linear](service/linear.md) | 团队、状态、用户、项目、issue、评论，分页筛选与确认写入 |
| [TTS](service/tts.md) | 默认 Edge 语音、音色查询、二进制输出及模型服务 |
| [Telegram Bot](service/telegram-bot.md) | telegram-bot/tgbot、消息与聊天、updates/webhook、机器人命令和文件上传下载 |
| [Telegram MTProto](service/telegram-mtproto.md) | `tg` 扫码登录、macOS Keychain、会话检查 |
| [飞书](service/feishu.md) | 配置后显示 feishu、IM/联系人、离线 API 目录与通用调用 |
| [search](service/search.md) | 根 search、DuckDuckGo/Exa、能力注册和默认选择 |
| [fetch](service/fetch.md) | 根 fetch、正文提取、Jina/Exa/direct 与 typed SDK |
| [Word / PDF / Excel](documents.md) | Word 转 Markdown 与终端预览、PDF 检查与渲染、XLSX 读写和导出 |
| [OpenObserve](service/openobserve.md) | 日志、stream、trace、字段查询、JSON/NDJSON 写入和设置管理 |
| [Apollo](service/apollo.md) | ConfigService、Portal、Admin、release diff/publish 和 namespace 文档 patch |
| [Prometheus](service/prometheus.md) | Prometheus/VictoriaMetrics 兼容的 PromQL、range、series、labels 和 metadata 查询 |
| [MCP](service/mcp.md) | stdio/HTTP 服务器、tools、resources、调用 |
| [NATS](service/nats.md) | Core NATS 连接、发布和请求响应 |
| [Vault / OpenBao](service/vault.md) | 健康、身份和 KV v1/v2；密钥使用独立保密输出端口 |
| [文件和 WebDAV](service/fs.md) | `type: fs` 按 URL 选择本地、S3 或 WebDAV 文件系统 |
| [AI](service/ai.md) | provider、model、prompt、模板、结构化和流式输出 |
| [system](service/system.md) | 离线服务调用链验证 |

## 通用发现与排错

```sh
woctl service providers
woctl service list --json
woctl service get search --json
woctl service type list
woctl context show --json
woctl service inspect search --json
woctl service schema search --json
woctl context check --json
woctl service verify --strict --json
```

`svc` 是 `service` 的别名。`svc list` 和 `svc get` 读取当前 context 的服务目录，不查询端点或凭据；`svc type list` 列出已注册类型，不要求已配置实例。`svc inspect` 和 `svc schema` 查询实例的操作定义，可能访问该实例的 runtime。

`context check` 与 `service verify` 做配置诊断，不验证远端连通性、凭据或 SQL 数据库权限。`service verify` 的别名为 `check`。诊断日志通过 `--verbose` 或 `--log-level debug` 启用并写到 stderr；结构化结果写到 stdout。

公开示例仅使用占位域名、虚构环境变量名及自有临时文件。需联网的示例必须替换为自己控制且已授权的服务；它们不是实际连通性验证记录。
