# MCP 客户端

woctl 通过 `services` 中的 `type: mcp` 连接 stdio 或 HTTP server，发现并调用 tools、读取 resources。CLI 是客户端，不提供 MCP gateway。

## 配置

在基础文件或 context 文件的 `services` 中加入：

```yaml
services:
  - name: docs
    type: mcp
    baseUrl: https://docs.example.test/mcp
    options:
      transport: http
      timeout: 30000
  - name: local-tools
    type: mcp
    enabled: false
    readOnly: false
    options:
      transport: stdio
      command: node
      args: [./fixtures/mcp-server.mjs]
      cwd: /path/to/trusted/project
```

必须明确指定 `options.transport`。HTTP 使用 `baseUrl` 或 `options.url`（两者不能冲突），`options.headers` 覆盖同名服务 `headers`。stdio 只使用受信配置的 `command`、`args`、`env`、`cwd`；不要混入 HTTP 设置。连接配置支持 `${env.NAME}` 引用。`timeout` 是毫秒正整数，默认 30000，上限 300000。`enabled: false` 禁止访问。

本地脚本须由自己提供并审查，示例不会生成它。**只读查询也会启动 stdio 进程**，进程继承宿主环境，不是沙箱。确认可信后再启用 `local-tools`。工具输入和远端元数据不会成为本地启动配置。

### 迁移旧配置

旧 `mcpServers` 和临时 `woctl mcp --url/--name` 已移除。把旧映射的键作为 `services` 条目的 `name`，加上 `type: mcp`，再按上例迁移：

- HTTP：把 `url` 改为 `baseUrl`；`headers` 可保留在服务层，`transport: http` 和 `timeout` 放入 `options`。
- stdio：把 `transport: stdio`、`command`、`args`、`env`、`cwd`、`timeout` 放入 `options`。`enabled`、`title`、`description` 留在服务条目上。

迁完后删除旧块；配置有 `mcpServers` 会明确报错，不会自动重写或丢弃它。若不想修改日常配置，可用独立文件：`woctl --config ./mcp-example.yaml mcp tools docs`。同名服务覆盖规则见 [配置](../configuration.md)。

## 实际命令树

```text
mcp
  servers / list
  tools [server] [tool]
  resources [server]
  info <server> [tool]
  call <server> <tool> [input]   --input / -i   --yes --confirm-high-risk
  read <server> <uri>
  grep <pattern>
```

```sh
woctl -c dev mcp --help
woctl -c dev mcp call --help
woctl -c dev mcp servers --json
woctl -c dev mcp tools docs --json
woctl -c dev mcp tools docs search --json
woctl -c dev mcp info docs search --json
woctl -c dev mcp info docs search --typescript
woctl -c dev mcp info docs --typescript
```

`mcp servers`、`mcp list` 和本地 `svc schema docs` 只读配置或静态合同，不连接。`tools`、`resources` 和 `grep` 未指定 server 时顺序连接全部启用项。`call`、`read`、`info` 明确使用 server 位置参数，不支持 `--service` 或 `--list-services`，也不使用 `defaults.services` 消除歧义。根帮助按已配置且启用的服务显示 `mcp`，实际请求需要宿主提供连接端口或注入 service runtime。

`type: mcp` 也支持通用服务命令。`status` 返回初始化信息 `serverInfo`，列表返回数组，读取和调用保留原始 MCP 结果：

```sh
woctl svc schema docs --json
woctl svc call docs status
woctl svc call docs listTools
woctl svc call docs listResources
woctl svc call docs readResource --input '{"uri":"resource://example"}'
# 仅在已启用受信服务并核对工具效果后执行
woctl mcp call local-tools echo '{"message":"hello"}' --yes --confirm-high-risk
woctl svc call local-tools callTool --input '{"name":"echo","arguments":{"message":"hello"}}' --yes --confirm-high-risk
```

`mcp tools [server]` 默认每行只显示一个工具名，没有表头和行数页脚。跨多个 server 列出时，名称显示为 `server/tool`。`--json` 保留完整 schema 与描述；显式 `--output describe`、`--output wide` 或字段选择也继续使用普通 renderer。`mcp tools <server> <tool>` 查看单个工具的完整元数据，也可继续使用 `mcp info <server> <tool>`。

`mcp info <server> [tool] --typescript` 将工具 schema 显示为按 server name 命名的接口，例如 `wener-site` → `WenerSiteTools`，包含说明注释、输入字段和可用的输出类型；未提供 `outputSchema` 时返回类型为 `Promise<unknown>`。不指定 tool 时显示该 server 的所有工具。`mcp tools [server] [tool] --typescript` 也支持相同格式，跨多个 server 时使用 `McpTools`，便于先浏览再检查类型。

## 输入、资源与输出流程

先发现工具 schema，再按必填字段构造输入。以下 `search` 为假设的工具名，调用前需启用受信的 `local-tools`：

```sh
woctl mcp call local-tools search '{"query":"example"}' --yes --confirm-high-risk --json
woctl mcp call local-tools search --input @tool-input.json --yes --confirm-high-risk --json
printf '{"query":"example"}' | woctl mcp call local-tools search --input - --yes --confirm-high-risk --json
woctl mcp resources local-tools --json
woctl mcp read local-tools 'resource://example' --json > resource.json
woctl mcp grep '*search*' --json
```

call 输入默认 `{}`；JSON 必须为对象，不能为数组或 null。位置 input 优先于 `--input`。文件和 stdin 共用 16 MiB 文本上限。grep 使用不区分大小写的 glob 风格匹配，支持 `*` 和 `?`，匹配 server/tool 名及 description，不是完整正则。

call/read 默认提取 text 内容，无法提取时显示 JSON 文本；`--json` 输出完整结果。单独设置 `--output yaml` 不会让这两个命令切到结构化分支。servers/tools/resources/info/grep 使用普通数据 renderer，可按 [命令约定](../patterns.md) 设置 output/format。连接在命令结束的 finally 中关闭，工具/资源发现也会建立连接。

## 权限、错误与宿主

`type: mcp` 默认只读。任意 `callTool` 按高风险写入处理，不信任远端只读标记，不支持 dry-run。须设置 `readOnly: false`，并在 CLI 同时传 `--yes --confirm-high-risk`。`mcp call` 在读取文件或 stdin 之前检查权限与确认。工具返回业务错误结果时未必抛异常，需检查完整 JSON。

未知/禁用 server、未知 tool、输入错误通常退出 2；连接、协议、网络异常通常退出 1；native 取消异常退出 130。HTTP 支持 Streamable HTTP/SSE，不等同于通用 `http` service transport。Web 默认没有本地 MCP transport，不能启动 stdio；可以由宿主注入远端 service runtime。

`@wener/common/service/mcp` 导出合同和 `McpServiceProvider`，不加载 Node transport。宿主通过 `hostExtensions[].providerPorts` 注入 `{ mcp: { connect } }`。`@wener/client/mcp` 为 HTTP-only 的跨端入口；Node 宿主需要 stdio 或同时支持两种 transport 时使用 `@wener/client/mcp/node`，参见 `apps/woctl/src/native/mcp.ts`。每次服务调用独立连接并关闭，初始化和请求共享超时预算。离线测试见 `apps/woctl/src/commands/mcp.test.ts`。

MCP 先授权原始连接配置，再展开 `${env.NAME}`。原生 CLI 只取受信进程环境，不读取项目 dotenv；嵌入宿主可在授权结果中返回 `getEnv`，或在没有授权回调时显式注入 MCP 专用 `getEnv`。授权回调未返回环境端口时，不会回退到通用环境查找。
