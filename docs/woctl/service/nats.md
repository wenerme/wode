# Core NATS

`woctl nats` 支持连接检查、单条发布和单次请求回复。默认只读，只有 `ping` 可用。`publish` 和 `request` 都会发消息，必须在对应服务上显式设置 `readOnly: false`，并在 CLI 调用时传 `--yes`。

## 配置

```yaml
services:
  - name: bus
    type: nats
    baseUrl: tls://nats.example.test:4222
    readOnly: true
    options:
      token: ${env.NATS_TOKEN}
      clientName: woctl
      connectTimeoutMs: 3000
      timeoutMs: 5000
```

- `baseUrl` 指向一个服务器，不含凭据、查询参数或业务路径。`tls://` 强制 TLS；`nats://` 未配置 `tls` 时由 SDK 按服务端协商，可能使用明文。需要加密时使用 `tls://` 或 `options.tls: { mode: required }`，不关闭证书校验。仅在服务端要求先做 TLS 握手时设置 `handshakeFirst: true`。`mode: disabled` 只适用于 `nats://`。
- `token` 用 `${env.NAME}` 引用环境变量。用户名密码模式改用 `username` 与 `password`（同样用 `${env.NAME}` 引用），不能同时配置 token。无认证的本地测试实例可省略认证项。发现服务和查看 schema 不读取凭据、不建连。
- `connectTimeoutMs` 和 `timeoutMs` 均接受 1 至 120000 的整数，示例为默认值。后者覆盖建连和本次操作。每次调用使用独立连接；取消或超时即使发生在 TCP/TLS/NATS 握手阶段也会启动强制清理，等待宿主释放本次连接，不自动重连或重发。

## 使用

```sh
woctl service type info nats --json
woctl nats ping --service bus --json
```

`ping` 用协议 flush 测量往返耗时，返回 `ok` 和 `rttMs`，不向业务 subject 发消息。下列写入示例仅适用于已明确开放写入的测试服务：

```sh
woctl nats publish demo.events --service bus --data 'hello' --yes --json
woctl nats request demo.echo --service bus --data 'hello' --yes --json
```

subject 最多 255 个 UTF-8 字节，点分段不能为空，不允许空白、控制字符、`*` 或 `>`。`--data` 是字面文本，不展开 `@file` 或 `-`。消息和回复分别限制为 65536 个 UTF-8 字节，不截断，不执行其内容。

两个写操作的合同输入均为 `{ subject, data }`，返回 `subject` 和发送字节数 `bytes`。Core `publish` 成功表示收到本次 flush 的协议 PONG，且此前未观察到服务器异步拒绝（`-ERR`）；不是订阅者 ACK，不保证已收到、处理或持久化，也不是 JetStream 的 PubAck。`request` 则等待第一条应用回复并返回 `reply`，需要响应方和回复 inbox 的相应权限；回复内容或是否代表业务确认由应用协议决定。超时、取消或断线后消息可能已经发出，重试前应确认业务状态。

本服务不提供持续订阅、JetStream 或 KV。Node 宿主通过 `providerPorts.nats.connect` 注入传输，返回从拨号开始持有资源的 attempt（`connection` promise 与幂等 `close()`）；公共合同与 CLI binding 不加载 Node SDK。原生宿主在独立 Worker 中运行固定版本 SDK，关闭 attempt 会终止该 Worker。升级 SDK 时必须复验握手取消和 `-ERR`/PONG 的顺序；这些是 SDK 3.5.0 的内部适配接缝。
