# Telegram MTProto

`woctl tg` 用于 Telegram 账号登录，和使用 bot token 的 [`woctl tgbot`](telegram-bot.md) 分开。

## 扫码登录

需要 macOS（Apple Silicon 或 Intel）、Node.js 24.11+，以及安装 `woctl` 时保留默认启用的可选依赖。MTProto 和 Keychain 都在 CLI 进程内运行，不需要 Bun、Swift 或 Xcode Command Line Tools。从 [my.telegram.org](https://my.telegram.org/) 的 **API development tools** 获取自己应用的 `api_id` 和 `api_hash`，在首次登录的环境中设置 `TELEGRAM_API_ID` 和 `TELEGRAM_API_HASH`。

```sh
woctl tg auth login
woctl tg auth status --json
woctl tg auth status --verify --json
woctl tg whoami --json
```

在 Telegram 手机端打开 **设置 → 设备 → 连接桌面设备**，扫描终端中最新的二维码。开启两步验证时，终端显示 Telegram 提供的密码提示（如有），密码输入不回显，最多尝试三次。登录需要交互式 stdin 和 stderr；二维码只写到交互终端，请勿分享或录制。可用 `--timeout 180` 调整等待时间（1–600 秒），用 Ctrl-C 取消。

登录成功后，应用凭据和会话密钥写入本机默认 Keychain 的 `woctl.telegram.mtproto` 项，不写 `woctl` 配置、会话文件或命令输出。密码和二维码不持久化。后续命令从 Keychain 恢复同一会话，无需再设置应用凭据。`auth status` 只检查本地记录能否读取和解析，`valid: true` 不代表远端仍授权；用 `auth status --verify` 或 `whoami` 才会联网验证。如果从 Swift helper 版本升级后返回访问被拒绝，请在 Keychain Access 中核对对应项的访问控制，或使用新 profile 登录；不会把拒绝访问当成没有会话。

Keychain 操作不会弹出授权对话框。开始读取或写入 Keychain 后，需要等系统调用返回；登录超时只约束 Telegram 登录流程，不会中断正在进行的 Keychain 操作。

默认 profile 是 `default`。可在各命令中用 `--profile work` 指定另一个账号，登录不会覆盖已有 profile：

```sh
woctl tg auth login --profile work
woctl tg whoami --profile work --json
woctl tg auth forget --profile work --yes
```

`auth forget` 只删除本地凭据，不向 Telegram 发请求。要同时撤销 Telegram 会话，请在手机端的 **设备** 页面结束相应会话。

## 代理

`auth login`、`whoami` 和 `auth status --verify` 接受 `--proxy`。无认证的 HTTP、HTTPS CONNECT 或 SOCKS5 代理可直接指定，例如：

```sh
woctl tg whoami --proxy socks5://127.0.0.1:1080 --json
```

未传 `--proxy` 时读取 `TELEGRAM_PROXY_URL`；带用户名/密码的代理或 `mtproxy://host:port?secret=…` 只通过该环境变量提供。`--proxy direct` 忽略这个环境变量，直接连接。其他服务的代理环境变量不影响 `tg`。代理不写入 Keychain，每次连接都按当次设置选择。

连接失败和 Telegram 拒绝存量会话分开报告。如果报网络或代理错误，不要因此删除本地会话。

`@wener/client/telegram/mtproto` 是独立的 Node 协议适配入口，使用它的应用需安装 `teleproto`；使用 SOCKS5 时另需 `socks`（`woctl` 已包含两项依赖）。`@wener/common/secret` 只用作宿主凭据接口，不通过 `service call` 暴露；其他系统不回退到明文文件。
