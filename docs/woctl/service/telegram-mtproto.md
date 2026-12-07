# Telegram MTProto

`woctl tg` 用于 Telegram 账号登录，和使用 bot token 的 [`woctl tgbot`](telegram-bot.md) 分开。

## 扫码登录

首版需要 macOS、Node CLI 和 Xcode Command Line Tools（用于运行 Keychain helper）。从 [my.telegram.org](https://my.telegram.org/) 的 **API development tools** 获取自己应用的 `api_id` 和 `api_hash`，在首次登录的环境中设置 `TELEGRAM_API_ID` 和 `TELEGRAM_API_HASH`。

```sh
woctl tg auth login
woctl tg auth status --json
woctl tg whoami --json
```

在 Telegram 手机端打开 **设置 → 设备 → 连接桌面设备**，扫描当前终端中的二维码。开启两步验证的账号会收到不回显的密码提示。登录需要交互式 stdin 和 stderr；二维码只写到交互终端，请勿分享或录制。可用 `--timeout 180` 调整等待时间（秒），用 Ctrl-C 取消。

登录成功后，应用凭据和会话密钥写入本机 Keychain 的 `woctl.telegram.mtproto` 项，不写 `woctl` 配置、会话文件或命令输出。密码和二维码不持久化。后续命令从 Keychain 恢复同一会话，无需重新设置环境变量。`auth status` 只检查本地凭据是否存在；`whoami` 才会连 Telegram 验证会话。

默认 profile 是 `default`。可在各命令中用 `--profile work` 指定另一个账号，登录不会覆盖已有 profile：

```sh
woctl tg auth login --profile work
woctl tg whoami --profile work --json
woctl tg auth forget --profile work --yes
```

`auth forget` 只删除本地凭据，不向 Telegram 发请求。要同时撤销 Telegram 会话，请在手机端的 **设备** 页面结束相应会话。

`@wener/client/telegram/mtproto` 是独立的 Node 协议适配入口。凭据存储接口 `@wener/common/secret` 只在宿主进程内使用，不通过 `service call` 暴露。首版仅实现 macOS Keychain；其他系统没有明文回退，也不要求安装 Bun。
