# 飞书

`woctl feishu` 提供常见 IM、联系人操作与生成的 OpenAPI 目录。服务和主命令统一为 `feishu`，没有 `lark` 别名。连接可选 `domain: feishu|lark`，默认 `feishu`。命令按接口支持的身份选择 token；两种都支持时默认用 tenant（bot）。显式 `--as user` 使用宿主已保存的用户授权，不会回退到 bot。

## 命令为什么没有出现在帮助里

woctl 根帮助按所选 context 中启用的服务显示领域命令。尚未配置飞书服务时，`woctl --help` 不列 `feishu`，但可直接运行 `woctl feishu` / `woctl feishu --help` 查看帮助和配置指引。实际调用缺少连接时会提示 `No enabled feishu service is configured`。也可以用静态目录检查当前版本是否包含实现：

```sh
woctl catalog --output md
woctl service providers --json
woctl service list --json
```

静态 catalog 包含所有已注册命令，不需要配置服务或凭据。如果 catalog 已有 `feishu`，添加连接即可；如果没有，先更新安装包或重建本地 CLI。

```sh
woctl service add feishu --type feishu --option 'appId=${env.FEISHU_APP_ID}' --option 'appSecret=${env.FEISHU_APP_SECRET}'
woctl feishu --help
woctl feishu api list --api-service im --risk read --json
woctl feishu api describe im.chats.get --json
```

后两条只读取本地 API 目录，不需要环境变量中的值。旧配置的 `type: lark` 需要改成 `type: feishu`。

仓库内提供了同时启用飞书和 Telegram 命令的只读本地开发样例：

```sh
# From the repository root, using the installed workspace dependencies:
node --import tsx apps/woctl/src/cli/main.ts --config apps/woctl/examples/woctl.services.yaml feishu --help
node --import tsx apps/woctl/src/cli/main.ts --config apps/woctl/examples/woctl.services.yaml tgbot --help
node --import tsx apps/woctl/src/cli/main.ts --config apps/woctl/examples/woctl.services.yaml feishu api list --risk read --json
```

样例只包含环境变量名称，不读取或修改现有个人配置。实际请求前，将 `FEISHU_APP_ID` 和 `FEISHU_APP_SECRET` 设置为飞书应用凭据，并为应用授予相应 API 权限。

## 从 wode-feishu-cli 迁移

旧 CLI 的每个 `contexts.<name>` 对应 woctl 的一个 `type: feishu` 服务。凭据字段支持直接值和 `${env.NAME}` 引用。建议把值放在项目的 `.wode/.env.local`、`.env.local` 或进程环境变量中，配置只写引用。命令行示例用单引号防止 shell 展开引用。

应用和 webhook 的凭据分别按需读取。只用 webhook 时可以省略应用凭据；需要签名时配置 `webhookSecret`。已有用户授权仍有效时，读取授权不需要展开 `appSecret`。

| 旧 `contexts.<name>` 字段 | woctl |
| --- | --- |
| `appId` / `appSecret` | `options.appId` / `options.appSecret` |
| `domain: feishu \| lark` | `options.domain`（默认 `feishu`） |
| `webhookUrl` / `webhookSign` | `options.webhookUrl` / `options.webhookSecret` |
| `tokenCache` | 丢弃；tenant token 在进程内按需获取 |
| `auth`（用户 token） | 丢弃；在 woctl 中重新 `auth login`，授权保存在本机用户目录，而不是配置文件 |
| 只读 / 可写 | 新增服务默认只读；`service add --writable` 写入 `readOnly: false` |
| 回调 `http://localhost:9999/callback`（旧 CLI 固定） | `options.redirectUri`，或单次 `auth login --redirect-uri`；woctl 默认是 `http://127.0.0.1:53682/callback` |

```sh
# .wode/.env.local: FEISHU_WORK_APP_ID=cli_xxx and FEISHU_WORK_APP_SECRET=… (placeholders)
woctl service add work --type feishu --option 'appId=${env.FEISHU_WORK_APP_ID}' --option 'appSecret=${env.FEISHU_WORK_APP_SECRET}'
woctl service verify --json
woctl feishu --service work whoami --json
woctl feishu --service work auth login --scope contact:user.base:readonly
```

**登录与授权范围**：旧 CLI 的 `auth login` 选项基本一一对应：

| 旧 CLI | woctl |
| --- | --- |
| `--recommend` | `--recommend`：旧 CLI 的推荐列表原样保留，加上 woctl 命令以用户身份需要而旧列表没有的 scope，以及 `offline_access` |
| `--all` | `--all`：重新申请已保存授权里的全部 scope；没有已保存授权时报错 |
| 不带范围选项（沿用 context 里记录的 scope） | 不带 `--scope`/`--recommend`/`--all`：有已保存授权时沿用其 scope（stderr 会说明），没有则不申请额外 scope |
| `--scope` / `--exclude` | 同名，可重复，逗号或空格分隔；`--exclude` 最后生效，也能去掉 `offline_access` |
| 默认带 `offline_access`，`--no-offline-access` 去掉 | 默认不带；`--offline-access` 或 `--recommend` 才申请 |
| `--port 9999`（回调固定为 `localhost`） | 回调由 `--redirect-uri` 或服务的 `redirectUri` 决定；`--port` 只改默认回调的端口 |

应用若像 xiaopai 一样在后台登记的是旧 CLI 的回调 `http://localhost:9999/callback`，把它写进服务配置，之后每次 `auth login` 都用它，不必改后台：

```yaml
services:
  - name: xiaopai
    type: feishu
    options:
      appId: '${env.FEISHU_XIAOPAI_APP_ID}'
      appSecret: '${env.FEISHU_XIAOPAI_APP_SECRET}'
      redirectUri: http://localhost:9999/callback
```

```sh
woctl feishu --service xiaopai auth login --recommend
woctl feishu --service xiaopai auth login --all --exclude okr:okr     # later: the same scopes again, minus one
```

**多维表格**：旧 CLI 的 `base inspect <链接>` 对应 `woctl feishu resolve <链接>`（wiki 链接在线找到背后的 Base）加 `base get`/`base tables`；`base export` 由“整个 Base 导出为一个 xlsx”改为按表导出 CSV 或 JSON Lines（`base export <app> <table> --out 表.csv`），见“多维表格（Base）”。

**表格与 XLSX**：旧 CLI 的 `sheets export --format xlsx`、`diff-xlsx --file`、`import-xlsx --file` 对应 `sheets export --out x.xlsx`、`sheets diff --xlsx`、`sheets import --xlsx`，只往返单元格值：不同步样式、列宽行高、冻结、合并与图片，没有 `--replace`（不删除工作表），覆盖写入用 `--mode overwrite`（高风险，覆盖范围内有飞书公式时默认拒绝，`--replace-formulas` 放行），详见“Sheets 与本地 XLSX”。

**文档工作流**：旧 CLI 拉取的 Markdown 可以直接使用。`woctl feishu docs pull <目录> --assets attachments` 会按各文件的 frontmatter 刷新正文与图片，并补上 `feishu_doc_revision`/`feishu_doc_digest`/`feishu_doc_format`；`woctl feishu docs diff <目录>` 比较本地与远端；`woctl feishu docs push <文件>` 把拉取后编辑过的单个文件推回飞书（需先 pull 建立基线，不做目录递归、不新建文档）。评论感知文件继续用旧 CLI。@人沿用旧 CLI 的 `[@ou_…]` 写法；callout 改为 `> [!callout …]`，旧 CLI 的 `> **warning** 文字` 不再识别为 callout（见下文“提及与高亮块”）。

不兼容项：

- **自定义域名**：`domain` 只接受 `feishu` 和 `lark`，不接受 URL。
- **ISV 应用**：不支持 `appType: isv` 与 `tenantKey`，只支持自建应用的 tenant token 和本机 OAuth 用户授权。
- **事件相关字段**：`encryptKey` 和 `verificationToken` 用于 HTTP 回调的解密与校验，woctl 不提供回调服务器，不使用这两项。原生 Node CLI 的 `event listen` 使用飞书 WebSocket 长连接模式（仅 bot 身份），web 宿主不支持。
- **其他字段**：`baseUrl`、`helpDeskId`/`helpDeskToken` 没有对应项。文档链接按链接本身解析（见“链接与 ID”）。

## 开启写入与常见错误

写入需要同时满足三个条件：

1. **服务可写**：新建时加 `--writable`。已有服务可在配置中把 `readOnly` 改为 `false`，或先 `service remove` 再带 `--writable` 重新添加。
2. **`--yes`**：命令确认写入。
3. **`--confirm-high-risk`**：高风险写入（删除、撤回、移除成员、覆盖、授权共享等）还需要它。

`--dry-run` 只在本机按同一合同生成请求预览，不需要可写服务和确认，也不读凭据、不发请求。建议先预览，确认无误后再带上确认参数执行。

```sh
woctl service add work --type feishu --writable --option 'appId=${env.FEISHU_WORK_APP_ID}' --option 'appSecret=${env.FEISHU_WORK_APP_SECRET}'
woctl feishu --service work message send --chat CHAT_ID --text 'hello' --dry-run --json
woctl feishu --service work message send --chat CHAT_ID --text 'hello' --yes
woctl feishu --service work message delete MESSAGE_ID --yes --confirm-high-risk
```

| 现象 | 原因与下一步 |
| --- | --- |
| `No enabled feishu service is configured` | 当前 context 没有飞书服务：`service add …`，或用 `--context` 切换 |
| `Selected service is read-only` | 服务为只读：按上文开启写入；只想看请求时用 `--dry-run` |
| `… requires --yes` / `… requires --confirm-high-risk` | 确认参数不全；在读取任何输入之前就会报出 |
| `Feishu user grant is missing or expired …` | 显式 `--as user` 但没有可用授权：`auth login`（需要刷新时加 `--offline-access`）。显式身份不会回退到 bot |
| `Requested Feishu identity is not supported by …` | 该接口不支持所选身份，例如 `message edit` 只支持 bot；改用支持的身份，不会自动切换 |
| 错误码 99991672，附 `apply for it at …` | **应用**缺 scope：在开发者后台申请（链接已附），并发布新版本 |
| 错误码 99991679，附 `auth login --scope …` | **用户**缺 scope：按提示带 scope 重新登录 |
| `auth login` 时飞书授权页显示 20027 | 申请的 scope 里有应用未开通的：在后台开通并发布，或用 `--exclude` 去掉 |
| `auth login` 在浏览器里报回调地址不匹配 | 后台登记的回调与 woctl 所用的不同：用 `--redirect-uri` 或服务的 `redirectUri` 写成与后台完全一致的地址 |
| 其他平台错误码（如 drive `1061004`、wiki `131006`） | 身份已有 scope，但没有这个**资源**的权限：bot 不在群里、文档没有共享给应用或用户等。把 bot 拉进群，或用 `drive share` 共享文档，或换成有权限的 `--as user` |

## 选择身份和登录

`--service` 选择配置的连接，`--as` 选择执行身份（`service call <service> <tool> --as ...` 同样可用）。`woctl feishu whoami` 报告实际身份：bot 返回应用 ID，user 返回登录用户的 `open_id`。`--as bot` 和 `--as tenant` 使用应用的 tenant token；`--as user` 和 `--as me` 使用所选连接的用户授权。`auto` 等同于不传 `--as`：接口同时支持两种身份时使用 bot，已有用户登录不会改变旧脚本的发言者。显式身份不支持、未登录或权限不足时，请求失败，不自动换身份。

本机登录前在对应品牌的应用设置中登记回调地址，并让 woctl 用同一个地址：

- **回调地址**：按优先级取 `--redirect-uri`、服务配置的 `redirectUri`，最后是默认的 `http://127.0.0.1:<--port，默认 53682>/callback`。同时给出 `--port` 时，它必须与所用回调地址的端口一致，否则报错。只接受本机能监听的地址：`http:`，主机为 `127.0.0.1`、`localhost` 或 `[::1]`，必须写明端口（1–65535），路径自定（由字母、数字与 `._~/-` 组成，不能有 `.`/`..` 段），不能带用户信息、查询串或片段；协议与主机统一为小写后原样发给飞书，所以要与后台登记的写法一致。不合格的地址在读取 app secret、监听端口之前就被拒绝。
- **监听**：本机按回调主机与端口监听，只接受 `Host` 头恰为该主机与端口的请求；state、PKCE 与一次性启动链接照旧。`localhost` 在浏览器里可能解析为 `127.0.0.1` 或 `::1`，所以两个地址都监听：`127.0.0.1` 必须成功；`::1` 只在本机根本没有 IPv6 回环（`EADDRNOTAVAIL`/`EAFNOSUPPORT`）时可以缺省，因为浏览器也连不到它；`::1` 上该端口被别的进程占用等其他失败一律终止登录，以免回调被别的进程收走。换取 token 时使用与监听完全相同的回调地址。
- **授权范围**：`--scope`（可重复，逗号或空格分隔）、`--recommend`（推荐集）、`--all`（已保存授权的全部 scope）可以叠加；都不给时沿用已保存授权的 scope，没有已保存授权则不申请额外 scope。`--offline-access` 加上 `offline_access`（只有需要刷新时才加，且需应用和用户授予）；`--exclude` 最后从集合中去掉。去重后最多 200 个：飞书“获取授权码”文档写明单次最多请求 200 个 scope（旧版本文档曾写 50，未经真实租户验证）。所申请的 scope 只要有一个未在应用后台开通，飞书授权页就会报错 20027 而无法完成授权：去后台开通，或用 `--exclude` 去掉；用 `--recommend`/`--all` 时 stderr 会提示这一点。
- **推荐集**（`--recommend`，共 78 个）：旧 CLI `--recommend` 的 52 个 scope 原样保留，加上 woctl 命令以用户身份需要而旧列表没有的 25 个（`docx:document.block:convert`、`im:resource`、`im:chat:delete`、`im:chat.managers:write_only`、`im:chat.announcement:read`、`im:chat.announcement:write_only`、`space:document:move`、`space:document:delete`、`docs:permission.member:retrieve`、`docs:permission.member:delete`、`im:chat.user_setting:write`、`im:chat.nickname:write`、`im:chat.moderation:read`、`im:chat:moderation:write_only`、`im:chat.membership_application:read`、`im:chat.membership_application:write`、`calendar:calendar:readonly`、`calendar:calendar.event:create`、`calendar:calendar.event:update`、`calendar:calendar.event:delete`、`calendar:calendar.event:reply`、`calendar:calendar.free_busy:read`、`task:comment:write`、`task:tasklist:read`、`task:tasklist:write`），以及 `offline_access`。2026-11-28 前按 64 个登录的用户需重新 `auth login --recommend` 才能以用户身份使用任务评论与清单。测试逐个核对能以用户身份运行的命令：其所需 scope（生成目录的“任一”列表，目录外的按 lark-cli 同类快捷命令或飞书文档登记）至少有一个在推荐集中；`api call`/`api request` 等按所调接口而定的命令列为例外。
- **结果**：除 `scopeCount`（授予数）外，还给出 `requestedScopeCount`（申请数）、`notGrantedScopes`（申请了但未授予的 scope 名；签发了 refresh token 即视为授予了 `offline_access`）与 `reusedSavedScopes`（是否沿用了已保存授权的 scope）；不输出任何 token。

```sh
woctl feishu --service work auth login --scope contact:user.base:readonly --offline-access
woctl feishu --service work auth login --recommend --exclude okr:okr,okr:okr:readonly
woctl feishu --service work auth login --redirect-uri http://localhost:9999/callback --all
woctl feishu --service work auth status --json
woctl feishu --service work auth status --verify --json
woctl feishu --service work --as user whoami --json
woctl feishu --service work --as user chat list --json
```

**授权的归属**：用户授权按 context、服务名、应用 ID 和品牌（含其 endpoint）保存。修改无关配置、切换 `readOnly`、调整 `timeoutMs`、修改 `redirectUri` 或更换 app secret 的环境变量名，都不影响已保存的授权；换应用或换品牌后，该授权不会被使用，也不会回退到其他授权。存储记录中保留签发时的应用 ID 与品牌，与当前连接不一致时视同未登录。

> **升级说明**：此前的版本把整份配置的版本号也算进了存储键，编辑配置后就找不到授权。升级后 `auth status` 会显示 `saved: false`，重新执行一次 `auth login` 即可。旧授权文件仍留在本地授权目录（`~/.wode/feishu-auth/`），但不会再被读取，可在没有 woctl 进程运行时手工删除。

`auth status` 默认只检查本地用户授权，不联系飞书；加 `--verify` 才用飞书 user-info 接口核验，输出只有元数据。要查看实际调用身份（含 `open_id`），用服务操作 `woctl feishu whoami`。`auth refresh` 刷新并替换本地凭据，`auth logout` 只清除本地授权记录，不在飞书端撤销授权。`--no-browser` 在 stderr 提示一次性本机启动 URL，请在本机打开且不要转发；`--no-save` 在验证后丢弃授权。授权不保存在项目配置，也不会发送给远程服务。

### 缺少权限时的提示

飞书返回 99991672（应用未申请某 scope）或 99991679（用户未授权某 scope）时，错误末尾会追加固定模板的英文补救提示：

- **所需 scope**：取自飞书错误中的结构化字段 `error.permission_violations[].subject`（与 lark-cli 读法相同），只保留符合 scope 名格式的项，最多 10 个；飞书没给时，回退到该操作在生成目录中登记的 scope，并标注 `from the API catalog`。列出的 scope 任意一个即可。
- **应用缺 scope**（99991672）：附开发者后台申请链接，形如 `https://open.feishu.cn/page/scope-apply?clientID=<应用 ID>&scopes=<…>`（与 lark-cli 一致，Lark 品牌用 `open.larksuite.com`），由品牌、本地读取的应用 ID 和已校验的 scope 在本机拼出；申请后需要发布新版本。拿不到应用 ID 时只提示到开发者后台申请。
- **用户缺 scope**（99991679）：提示 `woctl feishu auth login --scope <scope>`，并带上用户自己传入的 `--context`/`--service`。

提示不包含飞书返回的 `msg`、`description` 等自由文本。scope 也会以 `scopes=a|b` 的固定格式写进错误消息，经远程 runtime 只剩消息时仍能还原；远程 runtime 的 HTTP 传输目前不回传错误正文，这种情况下只能按目录 scope 提示，或不提示。

本地 auth store 的刷新锁如因强制终止遗留，先确认没有进程仍持有该锁，再删除提示中的空 `.lock` 目录；不要按锁龄删除，也不要删除授权 JSON。

## 常用调用

```sh
woctl feishu chat list --json
woctl feishu chat search --query 'Release team' --page-size 20 --json
woctl feishu chat get CHAT_ID --json
woctl feishu chat members CHAT_ID --member-id-type open_id --json
woctl feishu user get USER_ID --user-id-type open_id --json
woctl feishu user get USER_ID OTHER_USER_ID --json
woctl feishu --as user user me --json
woctl feishu --as user user search 'Alice' --has-chatted --json
woctl feishu contact batch-users --email a@example.com --email b@example.com --include-resigned --json
woctl feishu message list --chat CHAT_ID --json
woctl feishu message list --thread THREAD_ID --sort desc --json
woctl feishu --as user message search --query 'Release window' --chat CHAT_ID --json
woctl feishu --as user message mget --message-id MESSAGE_ID --message-id OTHER_MESSAGE_ID --json
woctl feishu message get MESSAGE_ID --json
woctl feishu message readers MESSAGE_ID --user-id-type open_id --page-size 20 --json
woctl feishu message reactions MESSAGE_ID --page-size 20 --json
woctl feishu message edit MESSAGE_ID --text 'Updated' --yes
woctl feishu message pins CHAT_ID --page-size 20 --json
woctl feishu message pin MESSAGE_ID --yes
woctl feishu message urgent MESSAGE_ID --user USER_ID --yes
woctl feishu contact users --department DEPARTMENT_ID --json
woctl feishu contact departments --parent DEPARTMENT_ID --json
woctl feishu contact department DEPARTMENT_ID --json
woctl feishu api call im.chats.get --path chat_id=CHAT_ID --json
```

`chat search`、`contact batch-users` 和 `user search` 虽然发 POST，但都是读操作，只读服务可用。`user me`（`authen/v1/user_info`）与 `user search`（`contact/v3/users/search`，关键词至多 50 字符或至少一个过滤条件，`--page-size` 1–30，支持 `--page-all`）只支持用户身份，`--as bot` 在读取凭据前拒绝；`user get` 给多个 ID（至多 10 个）或 `--basic` 时改用 `basic_batch`，返回 `users[]`（`user_id`、`name`、`i18n_name`），bot 与用户身份均可，单个 ID 与 `--email` 行为不变。批查仅支持 bot 身份；每次必须选择 `--email` 或 `--mobile` 一种，各可重复至 50 项，支持 `--user-id-type`。消息列表的 `--chat` 和 `--thread` 互斥，两种都可以指定 `--start-time`、`--end-time`、`--sort` 和分页。

ID 类型选项在所有命令中统一命名：用户 `--user-id-type`（open_id、union_id、user_id），群成员 `--member-id-type`（`chat members` 只接受三种用户 ID，`chat add-members|remove-members|add-managers|remove-managers` 另接受机器人的 app_id），部门 `--department-id-type`（department_id、open_department_id）。`contact users` 用 `--department` 指定部门，`contact departments` 用 `--parent` 指定父部门，缺省为根部门 `0`。

分页查询默认只取一页。所有列表 JSON 都原样保留飞书的分页字段（`has_more`、`page_token`、`next_page_token` 等，原名原值，缺失时不补），并附加便利字段 `hasMore`、`pageToken`；`hasMore` 为 `true` 时，可用 `pageToken` 作为下次调用的 `--page-token`。`message search` 的结果同样保留 `has_more`、`next_page_token`；命中消息的 ID 位于 `items[].meta_data.message_id`，可交给 `message mget` 批量读取，每批最多 50 个 ID。读者查询以所选身份查看其发送的消息。JSON 默认保留业务字段和值；只有显式 `--redact` 才输出脱敏副本。

列表命令（`chat list|search|members`、`message list|search|readers|reactions|pins`、`contact users|departments`、`drive list` 的文件夹模式、`docs blocks`、`base tables|fields|records`）支持 `--page-all`：从 `--page-token`（或第一页）开始逐页读取，直到最后一页或 `--page-limit`（默认 10，最多 1000，与 lark-cli 相同），可与 `--page-size` 组合。合并结果为 `{ <列表键>, "pages", "hasMore", "pageToken"? }`，列表键与单页相同（多数为 `items`，`drive list` 为 `files`），不保留逐页的原始分页字段；达到上限时 `hasMore: true` 并给出 `pageToken`，用它再次 `--page-all` 续读。所有页都以读取第一页前 `whoami` 确定的账户执行，授权中途换成其他用户时后续页在发送前被拒（运行时不支持绑定则直接失败）。以下情况整个命令失败，不输出已取得的部分，错误说明页号：某一页请求失败（同时说明已读几页）；某页 `has_more` 为真但没有游标；返回的游标与起始 `--page-token` 或任何已见游标重复。某页没有 `has_more` 字段却给出了非空游标时视为还有下一页（部分接口省略该字段），继续翻页，重复游标检测兜底；明确的 `has_more: false` 照常结束，即使带着游标。取消会在页间停止。`drive list --query` 的搜索模式、`docs export` 与 `base export`（它们自己读完所有页，见下文）不支持 `--page-all`；`--page-all` 与 `--wait` 不能同时使用，未声明这些选项的命令传入时直接报错。

飞书对根文件夹（`drive list` 不带 `--folder`，或给根文件夹 token）不分页：真实租户（2026-11-28）bot 根目录 103 项在 `--page-size 5` 下一次全部返回、`has_more` 为 false；子文件夹按页返回。

`--output jsonl` 对声明了列表键的命令（上述列表命令）由通用输出层逐行输出条目，带不带 `--page-all` 形状一致，并在 `--redact` 之后展开；其他格式不变。

**列表没读完时不会静默成功**：结果仍有下一页（`hasMore: true`，单页结果或 `--page-all` 到达 `--page-limit`）而所选输出不携带游标时，即 JSONL、默认表格、CSV 等，以及带 `--format` 投影的 JSON，通用输出层照常输出已取得的条目，在 stderr 写一行固定提示并以**退出码 3** 结束。提示给出续读方式：单页为 `--page-token <token>` 或 `--page-all`，`--page-all` 停在上限时为 `--page-token <token> --page-all` 或提高 `--page-limit`。token 来自飞书、写入 stderr，因此只有纯 token 字符（字母数字与 `_-+/=.`，≤512 字符）时才原样给出，否则提示改用 `--json` 读取 `pageToken`；加 `--redact` 时提示按遮蔽后的结果生成。完整的 JSON（`--json`）或 YAML 输出本身带 `hasMore`/`pageToken`，退出码仍为 0。选用 3 而不复用 1：1 表示部分失败（如 `docs pull` 有文件失败），2 是用法错误，3 只表示“还有更多结果，可以续读”，便于调用方区分。

```sh
woctl feishu chat list --page-all --page-limit 5 --json
woctl feishu message list --chat CHAT_ID --page-all --page-token TOKEN --output jsonl
```

写操作要求服务设置 `readOnly: false`，同时传 `--yes`。高风险写入（撤回消息、移除 Pin、更新群、移除群成员、目录中的 high-risk-write API、非 GET/HEAD 的原始 `api request`）还需 `--confirm-high-risk`；typed 命令的风险等级与目录一致，帮助中的门禁说明由风险自动生成。服务只读、缺少确认或 `--as` 不被该操作支持时，命令在读取 `--text`、`--data`、文件或 stdin 之前失败。

路径中的 ID（消息、群、文档等）在发送前校验：拒绝空值、`.`、`..`、`/`、`\\`、控制字符，以及它们经一次或多次百分号解码后的形式（如 `%2F`、`%2E%2E`、`%252F`），无法解码的值同样拒绝。

所有写命令都支持 `--dry-run`：校验输入并只返回请求预览（方法、带 `{占位符}` 的路由模板、合同或目录声明的 query 与 body 字段名、二进制部分的字节数；调用方自定的键名不回显，只以 `"<field>": 数量` 计数，例如群设置的扩展字段和原始 `api request` 的全部键；原始请求路径和 webhook 地址显示为 `<redacted>`/`<webhook>`），不读取凭据、不发请求，也不需要 `--yes`、`--confirm-high-risk` 或可写服务；`--as` 仍按操作检查。预览统一返回 `{ "dryRun": true, "requests": [...] }`，多步命令按顺序列出每一步，依赖前一步结果的请求带 `uses`（如 `["image_key from step 1"]`），`content` 不展开；`msg_type`、`receive_id_type`、`image_type`、`file_type`、Drive 的 `type` 等非敏感枚举显示原值，其余值均为 `<redacted>`。本地文件不可读时只报文件名；`api call --dry-run` 仍是单个 `request`。

**预览在本进程内生成**：typed 命令（包括 `api request`）和目录 `api call` 的 `--dry-run`，使用与服务端相同的合同校验、handler 和预览 client，在本进程内生成遮蔽后的预览。它不读取 runtime 的 schema，不调用 runtime 的工具，不访问飞书，也不读取环境变量、凭据或用户授权。因此预览与运行时是否声明支持预览无关，输入按真实写入的合同校验（例如工作表标题超过 255 字符时预览即被拒），用户内容（消息正文、Markdown、文档内容、单元格值、文件名、自定义键）不会离开本进程，也不出现在输出中。`api call` 在本进程懒加载目录，并按目录 schema 校验；校验错误只给出目录声明的字段名，未知的 path/query/body 键只报数量（如 `1 unknown field`），不回显键名和值。`--as` 仍在读取输入前按操作检查，预览时也会把身份交给本地提供方核对。宿主在本地预览时不构造 runtime，也不向宿主扩展请求 provider ports。注意：本地预览按本机 woctl 自带的合同版本校验；如果所选 runtime 是不同版本的远端服务，可能出现预览通过而实写被拒，或预览被拒而远端其实接受的情况。需要按远端版本确认时，用下面的 `service call --dry-run`。

**`service call <服务> <工具> --dry-run`** 不同：它显式调用所选 runtime 的工具，输入按工具合同原样交给 runtime，由服务端在不取凭据、不访问飞书的前提下返回预览。所选 runtime 必须为该工具声明支持预览，派发前还会按最新声明再检查一次，不支持即报错。因此用它预览时，输入内容会到达所选 runtime。

```sh
woctl feishu api call im.messages.delete --path message_id=MESSAGE_ID --dry-run --json
woctl feishu message delete MESSAGE_ID --dry-run --json
woctl feishu message forward MESSAGE_ID --to CHAT_ID --uuid DEDUP_KEY --yes
woctl feishu message delete MESSAGE_ID --yes --confirm-high-risk
woctl feishu api request GET im/v1/chats --yes --json
woctl feishu api request POST im/v1/pins --data @pin.json --yes --confirm-high-risk --json
```

### 发送、回复与编辑消息

`message send` 是发送命令，根命令 `send` 是它的别名（同一定义注册在两个路径）。目标三选一：`--chat <chat_id>`、`--user <id>`（配 `--user-id-type`，默认 open_id）、`--email <email>`；内容七选一（或只给附件）：

- `--text`：纯文本，包装为 `{"text": ...}`；
- `--markdown`：按 lark-cli `+messages-send` 转成 `post`，内容为单个 `md` 元素，转换前做与 lark-cli 相同的样式处理（含 H1–H3 时降级标题、表格与标题前后空行、合并多余空行、去掉非 `img_` 的图片引用；远程图片不会下载）；
- `--content <json>` + `--msg-type <type>`：原样发送 JSON 对象，类型为 text、post、image、file、audio、media、interactive、share_chat、share_user 之一；
- `--image`：`img_` 开头的已有 key 直接发送；否则作为本地路径（`@file`、`-` 读 stdin）先上传（10 MiB），再以返回的 `image_key` 发送；
- `--file`：`file_` 开头的已有 key 直接发送；否则作为本地路径先上传（30 MiB），`--file-type` 默认按扩展名推断（与 lark-cli 相同，未知为 stream），`--duration` 仅用于 opus/mp4；
- `--video` + `--video-cover`：视频（key 或本地 `.mp4`）与封面图（key 或本地图片）各自先上传，再以 `media` 消息发送两个 key；本地视频读不出时长且未给 `--duration` 时，在上传前拒绝；
- `--audio`：语音消息，key 或本地 Opus 文件（`.opus` 或 Ogg Opus `.ogg`；mp3/wav 请先转码或改用 `--file`）；没有 `OpusHead` 的文件（如 Vorbis 编码的 `.ogg`）在上传前拒绝（`--dry-run` 只量大小，不检查内容）。

视频与语音不给 `--duration` 时从文件读取时长（mp4 读 `mvhd`；Opus 读最后一页的 granule 并扣除 `OpusHead` 的 pre-skip，按毫秒，lark-cli 取整到秒会把 3 秒语音显示为 4 秒）。`--attachment file_xxx`（可重复）把已上传的文件或文件夹 key 放进 post 的附件区，可配 `--markdown`、`--content … --msg-type post`，也可单独使用（空正文的 post）；与 `--text` 或媒体同用、或 `--content` 已含 `files` 时拒绝。实测（2026-11-28）：bot 发只有附件的 post 成功，user 发同样内容返回 HTTP 500（code 2200），user 发 Markdown + 附件成功。

`--text`、`--markdown`、`--content` 均支持 `@file` 与 `-`。文本与 Markdown 中的 `<at id=…>`/`<at open_id=…>` 会规范为 `<at user_id="…">`，原始 `--content` 不改写。`--uuid` 为幂等键（最多 50 字符）。

上传与发送是两个服务操作，由 CLI 编排：只读、`--yes`、`--confirm-high-risk` 与 `--as` 在读取任何输入前对两步一并检查；执行前先以 `whoami` 确定账户，每一步都绑定该账户，授权中途换成其他用户时后续步骤在发送前被拒（运行时不支持绑定则直接失败）。成功的 JSON 输出附 `steps`，列出每一步产生的 key。第二步失败时，错误说明失败的是第几步，并给出已上传的 key（业务数据），不包含上游返回的文字。`--dry-run` 会读取本地文件以校验大小并报告字节数，但不上传、不发送、不读取凭据；文件不存在时直接报错。

`message reply` 支持同样的内容选项，另有 `--reply-in-thread` 与 `--uuid`。`message edit` 只能由 bot 编辑其发送的 text 或 post 消息：内容为 `--text`、`--markdown` 或 `--content` + `--msg-type text|post`，其他类型和 `--as user` 在读取输入前拒绝。编辑 post 时 `--attachment` 把附件区设为给定的 key，`--clear-attachments` 清空（可单独使用）；两者都不给时飞书保留原附件（实测）。`message update-card <message_id> --content @card.json` 替换应用发出的交互卡片（`im.messages.patch`，写入；群内共享卡片需 `config.update_multi`）。

```sh
woctl feishu message send --chat CHAT_ID --text 'Hello' --yes
woctl feishu message send --user OPEN_ID --markdown @notes.md --yes
woctl feishu message send --email user@example.com --image ./chart.png --yes
woctl feishu message send --chat CHAT_ID --file ./report.pdf --dry-run --json
woctl feishu send --chat CHAT_ID --content '{"zh_cn":{"content":[]}}' --msg-type post --yes
woctl feishu message reply MESSAGE_ID --text 'Received' --reply-in-thread --yes
woctl feishu message edit MESSAGE_ID --markdown '**Updated**' --yes
woctl feishu message send --chat CHAT_ID --video ./demo.mp4 --video-cover ./cover.png --yes
woctl feishu message send --chat CHAT_ID --audio ./voice.opus --yes
woctl feishu message send --chat CHAT_ID --markdown 'See attached' --attachment FILE_KEY --yes
woctl feishu message edit MESSAGE_ID --clear-attachments --yes
```

读消息的多步命令（`flows/message-read.ts`，每一步绑定同一账户，单纯列表仍只发一个请求）：

- `message list` 的来源三选一：`--chat`、`--thread`（`omt_` 话题 ID，或 `om_` 消息 ID：先读消息取其 `thread_id`）、`--user <id>`（先 `POST im/v1/chat_p2p/batch_query` 找调用者与该用户的单聊，结果附 `chatId`）。实测 user 与 bot 都能查：user 得到与另一用户或 bot 的单聊，bot 得到与用户的单聊（lark-cli 只允许 user）。
- `message list|mget|search --reactions` 按 20 条一批读表情（`im.reactions.batch_query`），每条消息附 `reactions: { counts, details }`；某批失败不影响列表，相关消息标 `reactions_error: true`，结果附 `reactionsFailed { messageIds, reason }`，stderr 提示条数。
- `message search` 增加过滤：`--sender`、`--sender-type|--exclude-sender-type user|bot`、`--chat-type group|p2p`、`--at-me`、`--at-user`、`--attachment-type file|image|video|link`；有过滤时可不给 `--query`。单页结果现带 `hasMore`/`pageToken`，表格或 JSONL 输出截断时退出码 3 并提示续读。
- `message read-status --message-id …`（≤50）：当前用户是否已读，仅 user。

```sh
woctl feishu message list --user OPEN_ID --as user --page-all
woctl feishu message list --thread MESSAGE_ID --reactions
woctl feishu message search --at-me --attachment-type file --as user
woctl feishu message read-status --message-id MESSAGE_ID --as user
```

`message forward` 以 bot 或 user 身份将已有消息转发到目标群。`--uuid` 可选，用于请求去重；转发不接受 `--msg-type` 或 `--content`，不会重新构造原消息。

`message pins|pin|unpin`、`message urgent`、`chat create|update|add-members|remove-members` 和 `sheets find` 都是 typed 命令，风险与身份和目录一致：`unpin`、`chat update`、`chat remove-members` 为高风险写入，需 `--yes --confirm-high-risk`；`urgent`（仅应用内加急）和 `chat create` 仅支持 bot；`sheets find` 虽发 POST 但属读操作，只读服务可用。`chat create|update` 接受 `--name`/`--description`，或单独用 `--data` 传完整群设置 JSON；确认通过之前不读取 `--data`。

群管理（目录与 lark-cli shortcut 都没有收录，身份依据 lark-openapi-mcp 的 `im_v1`/`docx_v1`，tenant 与 user 均可）：
- `chat delete <chat_id>` 解散群，聊天记录不保留，为高风险写入。
- `chat add-managers <chat_id> --manager ID ...` 设置管理员，为写入；`chat remove-managers` 撤销管理员（仍是群成员），为高风险写入。两者都可用 `--member-id-type`（含机器人的 app_id）。每次请求的上限取自官方说明：添加最多 20 个用户（超大群上限；普通群上限 10 个由飞书校验），移除最多 50 个用户，两者都最多 5 个机器人；超出即在请求前拒绝。
- `chat get-announcement <chat_id>` 只读，调用新版群公告的 `docx/v1/chats/{chat_id}/announcement`，返回 `revision_id`、`announcement_type` 等基本信息。
- `chat create` 可用 `--user`（≤50）、`--bot`（app ID，≤5）、`--owner`、`--topic`（`chat_mode: topic` 话题群）、`--type private|public`、`--set-bot-manager`（配 `--owner`）组装群设置，与 `--data` 互斥；`--link [--link-validity week|year|permanently]` 建群后以同一账户取分享链接，结果为群信息加 `link`，取链接失败时报告 `partial`，给出新群 `chat_id` 并提示用 `chat link <chat_id>` 重试。实测 user 身份也能建群，但目录 `im.chats.create` 只列 tenant，typed 命令按更严的目录仍只允许 bot。
- `chat link <chat_id> [--validity …]` 取分享链接（写入）；`chat members <chat_id> --bots` 列出群内机器人。
- `chat list --type group|p2p`（可重复；单聊仅 user，bot 在请求前拒绝）与 `--exclude-muted`（读当前用户的免打扰设置，每 10 个群一次请求，结果附 `filter { fetched, returned, filtered, unknown }`）。这两个选项需要 user：未指定 `--as` 时整个命令以 user 执行。
- 当前用户自己的群设置（仅 user）：`chat settings <chat_id...>`（≤10，免打扰），`chat mute <chat_id...> [--off] [--at-all]`，`chat nickname <chat_id>`，`chat set-nickname <chat_id> --nickname …|--clear`。
- `chat moderation <chat_id>` 读发言权限；`chat set-moderation <chat_id> --setting all_members|only_owner|moderator_list [--add ID] [--remove ID]` 为**高风险写入**（目录为写入，取更严：`only_owner` 会让其他成员全部禁言，实测成员发言返回 230035）。
- `chat join-requests <chat_id>` 与 `chat handle-join-requests <chat_id> --approve ID --reject ID`（群主或管理员，仅 user；处理为写入，同 `add-members`）。
- 推荐登录 scope 新增 `im:chat.user_setting:write`、`im:chat.nickname:write`、`im:chat.moderation:read`、`im:chat:moderation:write_only`、`im:chat.membership_application:read|write`；已登录的用户需重新 `auth login --recommend` 才能用这些命令。
- `chat update-announcement <chat_id|链接> --markdown … [--mode append|overwrite] [--idempotency-key KEY]` 写入新版群公告。它与 `docs write` 共用同一套写入流程：服务端转换、拒绝图片、按 revision 串联分批、幂等 token、overwrite 先写后删并在删除前校验布局、部分失败和结果未知的报告。
  - **与文档的差异**：公告没有 descendant 接口，只能逐层 `children` 创建，所以**只写平铺内容**（段落、标题、列表项、代码块、分割线）。嵌套列表、引用、callout、表格会在写入前被拒绝。原因是嵌套写入需要按父块逐层请求，并依赖上一层返回的 ID，部分失败的状态更多，无法沿用文档的安全保证。
  - **请求方式**：每批最多 50 块（children 接口上限），以显式 `index` 追加到页面块末尾（官方未说明 `-1`）。页面块从“获取群公告所有块”中找出（`block_type` 1），按与读取 revision 一致的版本分页读取，最多 20 页，游标缺失或重复时整体失败。真实租户（2026-11-28）：新建群的公告即为 docx（`revision_id` 1，只有页面块，页面块无 `children` 字段）；追加后顺序正确、revision 递增；同一 `--idempotency-key` 重跑 60 行（2 批）时飞书按 `client_token` 返回缓存结果，块数与 revision 都不变，缓存应答里的 revision 与首次相同；overwrite 只留下新块。
  - **同 key 重跑**：位置按“原有块 + 本次新写的块”计算。飞书对重复 `client_token` 从缓存应答、返回的是已经存在的块，这些块不会被重复计数，因此重跑会接着已写批次追加，不会越界。文档写入用 `index: -1` 追加到末尾，不受此影响。
  - **风险与身份**：append 为写入，overwrite 为高风险写入，与 Docs 块写入一致；目录未收录公告块接口，身份按 lark-openapi-mcp `docx_v1` 为 tenant 与 user。
  - **前提**：旧版（非 docx）公告直接拒绝。调用身份必须在群内，并有编辑公告的权限（群设置为“仅群主和管理员可编辑”时需相应身份）。

```sh
woctl feishu message unpin MESSAGE_ID --yes --confirm-high-risk
woctl feishu chat create --name 'Release' --yes
woctl feishu chat update CHAT_ID --data @chat.json --yes --confirm-high-risk
woctl feishu chat add-members CHAT_ID --member OPEN_ID --yes
woctl feishu chat add-managers CHAT_ID --manager OPEN_ID --yes
woctl feishu chat remove-managers CHAT_ID --manager OPEN_ID --yes --confirm-high-risk
woctl feishu chat delete CHAT_ID --yes --confirm-high-risk
woctl feishu chat get-announcement CHAT_ID --json
woctl feishu chat update-announcement CHAT_ID --markdown '## Release 1.2' --yes
woctl feishu chat update-announcement CHAT_ID --markdown @notice.md --mode overwrite --yes --confirm-high-risk
woctl feishu sheets find SPREADSHEET_TOKEN SHEET_ID 'total' --range 'SHEET_ID!A1:D100' --json
```

自动化时优先按已有 ID 精确定位。只有群名时先 `chat search`，确认群 ID 再 `message list`；只有关键词时先 `message search`，命中后再按 ID 读取。已有原消息时用 `message reply`，从返回中核对实际 `chat_id` 和 `message_id`，结果不确定时先回读而不是立即换幂等键重发。

生成目录取自 lark-cli 内嵌的 API 目录（`internal/registry/catalog`），`api list|describe|call` 的风险与身份都按目录登记。同一接口的 typed 命令可能更严：`chat remove-managers` 为高风险写入，而 `api call im.chat.managers.delete_managers` 按目录为写入。

原始 `api request` 不限方法，始终是写工具（需要可写服务）：GET/HEAD 只需 `--yes`，其他方法另需 `--confirm-high-risk`，确认先于读取 `--data`；派发前拒绝凭据管理路由。只读目录调用走 `callReadApi`，写调用走 `callWriteApi`。通用目录不支持 multipart，单独上传群消息资源用 `file upload`（图片与文件都支持 bot 或 user 身份）；发送时直接用 `message send --image|--file`。目录的 body schema 是宽松对象：未声明的顶层字段会原样发送，不会被拒绝。`api call --dry-run` 的输出用 `undeclaredBodyFields` 报告这类字段的个数（不列出键名）；实际调用前在 stderr 给出固定警告 `N body field(s) are not in the catalog schema and are sent as given`。使用 `service call --dry-run` 时，工具必须声明支持预览，且 `--input` 必须包含布尔值 `"dryRun": true`；不满足时即使带 `--yes` 也不会调用工具。完整参数见 [命令参考](../reference.md)。

## 链接与 ID

```sh
woctl feishu resolve 'https://acme.feishu.cn/wiki/WIKI_TOKEN' --json
woctl feishu resolve 'https://acme.feishu.cn/docx/DOCUMENT_ID' --offline
woctl feishu docs get 'https://acme.feishu.cn/docx/DOCUMENT_ID' --json
woctl feishu message send --chat 'https://applink.feishu.cn/client/chat/open?openChatId=CHAT_ID' --text hi --yes
```

`resolve` 在本机识别链接、applink、`oc_`/`om_`/`ou_`/`on_`/`od-`/`cli_` 前缀 ID 与旧式带前缀的 token，输出 `kind`、`token`、`brand`、`host`、`tenant`、`extra`（`sheet`、`table`、`view`、`record`、`block`、`chat`、`position`、`anchor`；值必须整个是安全标识符，否则丢弃，不截取前缀）和建议的后续命令 `next`：

- **主机限制**：只接受 HTTPS、默认端口、无用户信息、主机为 `feishu.cn`、`larksuite.com`、`larkoffice.com` 及其子域的链接。`larkoffice.com` 无法判断品牌，不做品牌校验。
- **严格解析**：token 所在的路径段解码后必须整段是 8–64 位字母数字，其后不能再有路径段（允许一个结尾 `/`）。以下情况都按无法识别处理（`supported: false`），不会截取看似合法的前缀：编码的分隔符（`%2F`、`%5C`）、超长 token、尾随路径段或标点（包括从 Markdown 里带出的 `)`）、`//`、`.`/`..` 及其编码形式、反斜杠、空白与控制字符。这些也都是 URL 解析器会悄悄改写的写法。
- **wiki 链接**：要在线查一次 `wiki/v2/spaces/get_node`（只读，bot 或 user，需 `wiki:wiki:readonly` 或 `wiki:node:read` 等权限），得到节点背后的对象（`target.kind`、`target.token`、`title` 与原始 `node`）。其他类型不发请求。`--offline` 完全在本机完成，不读取所选服务、不访问 runtime。服务本身（含 `service call <service> resolveRef`）也会在输入校验阶段拒绝与其 `domain` 品牌不一致的 wiki 链接，这一步早于读取凭据和发请求；非官方主机的链接不会被当成 wiki 节点，直接返回 `supported: false`。
- **无法解析的链接**：复制得到的消息链接（`/client/message/link/open?token=…`，token 已加密）、群邀请链接、Base 分享链接和机器人 webhook，没有公开 API 可解析，输出 `supported: false` 与固定提示，例如消息改用 `om_` ID。裸 token 不做批量猜测。

接收文档、表格、文件夹、文件 token 或群 ID 的命令也接受对应链接，在本机规整为 token，不读取凭据。不完整或有歧义的链接（见上文的严格解析）一律拒绝，写命令同样如此：

- **适用命令**：`docs get|raw|blocks|write`、`docs create --folder`；`sheets get|list|read|find|write|append|add-sheet|export|diff|import`；`base get|tables|fields|records|export`（`/base/<app_token>` 链接，带 `?table=` 时同时给出数据表）；`drive list --folder`、`upload --folder`、`mkdir --parent`、`copy|move --to`、`download`；`drive copy|move|delete` 的文件参数，链接类型须与 `--type` 一致；`chat` 下接收群 ID 的命令；`message list --chat`、`message pins`、`message forward --to`、`message send --chat`。
- **wiki 链接直接报错**，提示先用 `woctl feishu resolve` 找到背后的对象，不在这些命令中自动在线解析。理由：节点背后的对象类型可能与命令需要的不同；自动解析会给本是单步的命令悄悄加一次需要 wiki 权限的读取；预览也不再只是一步。先 `resolve` 能让用户看到对象再决定。
- **品牌校验**：链接的品牌必须与所选服务配置的 `domain`（默认 `feishu`）一致，否则报错并提示选择另一品牌的服务。宿主只把命令定义声明的服务配置项（`exposedConfig`，Feishu 只有 `domain`）交给命令；凭据类名称（以 secret、token、password、key、credential、cookie、env 结尾）和 provider 配置 schema 未定义的键都会被宿主拒绝。
- 报错只说明是哪个参数，不回显传入的值。

## Drive、文档和表格

```sh
woctl feishu drive list --folder FOLDER_TOKEN --page-size 50 --json
woctl feishu drive list --query 'Release notes' --count 20 --offset 0 --json
woctl feishu drive stat --file docx:DOCUMENT_ID --file sheet:SPREADSHEET_TOKEN --with-url --json
woctl feishu drive upload ./report.pdf --folder FOLDER_TOKEN --yes
woctl feishu drive upload ./backup.tar --folder FOLDER_TOKEN --yes
woctl feishu drive upload ./backup.tar --folder FOLDER_TOKEN --dry-run --json
woctl feishu drive members 'https://acme.feishu.cn/docx/DOCUMENT_ID' --fields name,type --json
woctl feishu drive share DOCUMENT_ID --type docx --member-type email --member-id a@example.com --perm edit --yes --confirm-high-risk
woctl feishu --as user drive share 'https://acme.feishu.cn/sheets/TOKEN' --member-type openid --member-id ou_xxx --notify --yes --confirm-high-risk
woctl feishu drive unshare DOCUMENT_ID --type docx --member-type openid --member-id ou_xxx --yes --confirm-high-risk
woctl feishu drive mkdir --parent FOLDER_TOKEN --name 'Reports' --yes
woctl feishu drive copy DOCUMENT_ID --type docx --to FOLDER_TOKEN --name 'Copy' --yes
woctl feishu drive move FOLDER_TOKEN --type folder --to FOLDER_TOKEN --yes --wait
woctl feishu drive delete FILE_TOKEN --type file --yes --confirm-high-risk --wait
woctl feishu drive task TASK_ID --json
woctl feishu drive task TICKET --kind export --token DOCUMENT_ID --json
woctl feishu drive media-upload ./a.png --parent-type docx_image --parent-node BLOCK_ID --extra '{"drive_route_token":"DOCUMENT_ID"}' --yes
woctl feishu drive export-download FILE_TOKEN --out ./report.pdf
woctl feishu drive download FILE_TOKEN --out ./report.pdf
woctl feishu drive download FILE_TOKEN --max-bytes 1048576 --json
woctl feishu docs get DOCUMENT_ID --json
woctl feishu docs raw DOCUMENT_ID --json
woctl feishu docs blocks DOCUMENT_ID --page-size 100 --revision=-1 --json
woctl feishu docs export DOCUMENT_ID --output value --format markdown
woctl feishu docs export 'https://acme.feishu.cn/docx/DOCUMENT_ID' --out notes.md --assets notes-assets
woctl feishu docs pull ./notes --assets attachments --json
woctl feishu docs pull 'https://acme.feishu.cn/wiki/WIKI_TOKEN' --out notes/plan.md
woctl feishu docs diff ./notes --json
woctl feishu docs push notes/plan.md --dry-run --json
woctl feishu docs push notes/plan.md --yes --confirm-high-risk --json
woctl feishu docs create --title 'Notes' --folder FOLDER_TOKEN --yes
woctl feishu docs create --title 'Notes' --markdown @notes.md --yes
woctl feishu docs write DOCUMENT_ID --markdown @notes.md --yes
woctl feishu docs write DOCUMENT_ID --markdown @notes.md --mode overwrite --yes --confirm-high-risk
woctl feishu docs write DOCUMENT_ID --markdown '# Title' --mode overwrite --dry-run --json
woctl feishu sheets get SPREADSHEET_TOKEN --json
woctl feishu sheets read SPREADSHEET_TOKEN 'SHEET_ID!A1:D10' --json
woctl feishu sheets write SPREADSHEET_TOKEN 'SHEET_ID!A1:C3' --values '[["a",1,true]]' --yes
woctl feishu sheets write SPREADSHEET_TOKEN 'SHEET_ID!A1' --csv @data.csv --dry-run --json
woctl feishu sheets append SPREADSHEET_TOKEN 'SHEET_ID!A1:C1' --csv @rows.csv --insert-data-option INSERT_ROWS --yes
woctl feishu sheets add-sheet SPREADSHEET_TOKEN --title Q3 --index 1 --yes
woctl feishu sheets list SPREADSHEET_TOKEN --json
woctl feishu sheets export SPREADSHEET_TOKEN --out book.xlsx
woctl feishu sheets export SPREADSHEET_TOKEN --sheet Q3 --out q3.csv --overwrite
woctl feishu sheets diff SPREADSHEET_TOKEN --xlsx book.xlsx --json
woctl feishu sheets import SPREADSHEET_TOKEN --xlsx book.xlsx --dry-run --json
woctl feishu sheets import SPREADSHEET_TOKEN --xlsx book.xlsx --sheet Q3 --yes
woctl feishu sheets import SPREADSHEET_TOKEN --xlsx book.xlsx --mode overwrite --yes --confirm-high-risk
woctl feishu sheets import SPREADSHEET_TOKEN --xlsx book.xlsx --mode overwrite --replace-formulas --yes --confirm-high-risk
```

- **文档搜索**：`docs search [query]` 调用 Search v2 `POST search/v2/doc_wiki/search`（同 lark-cli `drive +search`），读操作，bot 与 user 均可（bot 只搜到应用可见的文档），可在只读服务运行。关键词至多 30 字符（支持 `intitle:`、引号、`OR`、`-词`），空关键词按过滤条件浏览。过滤：`--owner`（`creator_ids`，飞书按所有者匹配）、`--creator`（`original_creator_ids`，原始创建者）、`--sharer`、`--chat`（各至多 20 个）、`--type`（可重复，`doc,docx,sheet,bitable,mindnote,file,wiki,folder,catalog,slides,shortcut`）、`--folder`（只搜文档）与 `--space`（只搜 wiki，二者互斥）、`--created|opened|edited|commented-since|until`（`7d`/`1m`=30 天/`1y`=365 天前、epoch 秒、带偏移 RFC 3339 或 `YYYY-MM-DD`；日期按 UTC 整天，`until` 取当天最后一秒；edited/commented 向外取整到小时；opened 窗口飞书限约三个月）、`--only-title`、`--only-comment`、`--sort`。结果保留 `res_units`（`title_highlighted` 含 `<h>` 高亮标签）、`total`（不准）、`has_more`、`page_token`；`page_token` 是一段 JSON 文本，只在还有更多时给出 `pageToken`；`--page-size` 1–20，`--page-all` 合并 `res_units`，未读完按通用规则 exit 3（续读提示让你从 `--json` 取游标）。`drive list --query` 暂保留旧的用户搜索接口与行为。实测（2026-11-28）：新建文档约一分钟后才能被关键词搜到；空关键词且无过滤条件时结果不稳定（可能 0 条却 `has_more: true`）。
- **Drive**：文件夹列表返回 `files`、`has_more` 和 `next_page_token`；用 `--page-token` 继续。`--query` 走用户身份的文档搜索，按 `--count` / `--offset` 分页，不能与文件夹列表选项混用。搜索与 `stat` 都是读 POST，可在只读服务运行。`stat` 的 `--file TYPE:TOKEN` 可重复，最多 200 项，保留 `metas` 和 `failed_list`。下载默认上限 30 MiB；`--out` 写原始字节，`--json` 返回 `contentBase64`，两种模式互斥。`upload` 上传新文件至指定文件夹，需要可写服务和 `--yes`（见下文的分片上传）。
- **Drive 写**（与 lark-cli `drive +create-folder|+copy|+move|+delete` 一致，均支持 bot 与 user）：`mkdir --parent --name` 创建文件夹；`copy <token> --type --to --name` 同步复制（类型 doc、docx、sheet、file、mindnote、slides、bitable）；`move <token> --type --to` 移动（风险为 write，与 lark-cli 一致；类型 file、docx、bitable、doc、sheet、mindnote、folder、slides）；`delete <token> --type` 为高风险写入（另含 shortcut 类型），需 `--confirm-high-risk`。移动文件夹与删除可能返回 `task_id`：加 `--wait` 时以 2 秒起、最长 10 秒的退避轮询 `task_check`，最多 30 次，同一账户执行；成功时输出附 `task` 与 `ready: true`；任务失败、超时或单次查询失败即停止，以固定文案报错并给出 task_id 与续查命令 `woctl feishu drive task <task_id>`，续查命令保留用户传入的 `--context`、`--service` 与显式 `--as`。执行前宿主会确认所选运行时提供 `getDriveTask`，否则在写入前报 `Selected service operation does not support --wait`。不加 `--wait` 时直接返回 `task_id`，可用 `drive task` 查询。`--dry-run` 只预览提交请求（`--wait` 时标注 `async: true`），只显示 `type` 的原值。
- **Drive 上传**（与 lark-cli `drive +upload` 一致，bot 与 user 均可）：
  - **模式**：不超过 20 MiB 的文件用一次 `upload_all`。超过 20 MiB，或加 `--multipart`，走三步分片：
    1. `upload_prepare` 声明大小，飞书返回 `upload_id` 与分块方案（官方说明固定 4 MiB 一块）；
    2. 按 `seq` 顺序为每块发一次 `upload_part`；
    3. `upload_finish` 生成文件，返回 `file_token`。

    分块方案必须恰好覆盖文件，且每块不超过 4 MiB，否则视为无效响应，在发送任何分块之前停止。
  - **内存与上限**：文件通过宿主的分段读取端口每次只读一块，不整体载入内存。本地上限 2 GiB（512 块）：官方 CLI 与 SDK 都没有给出接口上限，这是本工具对单次运行的约束。租户另有自己的上限：Wener 租户（2026-11-28）`upload_prepare` 接受 20 MiB（20971520 字节，5 块），多一个字节即报 1061043（bot 与 user 相同），因此超过 20 MiB 的自动分片在这类租户上会在 `upload_prepare` 失败、不生成文件。实测 `block_size` 为 4194304、`upload_id` 为 19 位数字字母，5 块顺序上传未触发限频。
  - **身份与重试**：所有调用绑定同一账户。分块在三种情况下最多发送 3 次，间隔 1 秒和 3 秒：结果未知（超时、断连、5xx）、被限频（99991400）、token 失效（99991661/99991663/99991668）。token 失效时客户端会先换新 token 立即重发一次，仍失败再按上述次数重试。其他拒绝立即停止。lark-cli 不重试，这里重试是因为同一 `seq` 重发会覆盖该块。
  - **进度与输出**：进度只写 stderr，最多约 20 行，不含文件名；`--json` 输出不受影响。结果附 `multipart: { size, blocks }`。
  - **失败提示**：
    - 分块失败：报 `failed at part N of M`，并说明没有生成文件；
    - `upload_finish` 已发送但结果未知（包括发送途中被取消）：报文件可能已生成、重传前先检查文件夹，只给出 `upload_id` 的前 6 位。在发送 `upload_finish` 之前取消，属于普通取消，不会生成文件。
    - **文件变化**：从 `upload_prepare` 到 `upload_finish` 只持有同一个打开的句柄。开始时记录大小和版本（宿主给出的不透明标记，Node 宿主取修改与变更时间），以下情况都会停止，不发 `upload_finish`，因此不生成文件：
      - 与测量时不同；
      - 某块读到的长度不足（被截断）；
      - finish 前复核的大小或版本变了（追加、等长改写）。
  - **宿主读取**：Node 宿主以非阻塞方式打开文件，并用句柄的 `fstat` 判断类型，FIFO、设备等非普通文件立即拒绝，预览也不会卡住。
  - **stdin**（`-`）：只能走一次请求，需 `--name`，且不支持分片与预览。浏览器等不提供分段读取端口的宿主，会明确报不支持。
  - **预览**：`--dry-run` 只测量文件大小，不读取内容。分片时显示 prepare、一个代表全部分块的 part（`repeat` 为块数）和 finish，三者的值都已遮蔽。
  - 不发送可选的 `checksum`（Adler-32）字段，与 lark-cli 一致；客户端提供 `feishuAdler32`，待真实租户确认格式后再启用。
- **Drive 媒体、导入导出与任务**（S0-c 原语；lark-cli `drive +import|+export|+export-download|+task_result` 的单步部分，bot 与 user 均可）：
  - `media upload <file> --parent-type …`（旧名 `media-upload` 保留，行为相同）：不超过 20 MiB 一次 `medias/upload_all`，超过 20 MiB（最多 2 GiB）或 `--multipart` 走媒体分片三步（`medias/upload_prepare|part|finish`，同一调用者），写入需 `--yes`。`--parent-type` 为白名单（飞书“上传素材”的类型与 lark-cli 实际使用的 `bitable_tmp_point`、`slide_file`、`calendar`、`email`、`office_*_file`），`--parent-node`（导入 `ccm_import_open` 不传）与 `--extra`（JSON 对象字符串）原样透传。`docx_image`/`docx_file` 的 `--parent-node` 用图片或文件块的 block_id，`--extra '{"drive_route_token":"<文档 ID>"}'` 指向文档（与 lark-cli `docs +media-insert` 和 `uploadDocxImage` 一致）；Wener 实测（2026-11-28，bot 与 user）以文档 ID 作 `parent_node` 飞书也接受并返回可回读的 `file_token`，但仍推荐 block_id。只上传不会把媒体放进文档，要再用 token 设置到块上。预览只测量文件大小、不读内容，只显示 `parent_type` 的原值；stdin 需 `--name` 且不支持预览。
  - `task <id> [--kind task|import|export|wiki]`：默认仍查移动/删除（`task_check`）；`import` 查 `import_tasks/{ticket}`，`export` 查 `export_tasks/{ticket}` 并需 `--token`（被导出文档），`wiki` 查 `wiki/v2/tasks/{id}`，`--task-type` 取 move（默认）、move_wiki_to_docs、delete_space、delete_node。结果原样返回 `result`/`task`。
  - `export-download <file_token>`：下载导出产物，与 `drive download` 相同的上限（30 MiB）与 `--out`/`--json` 二选一。
  - 建导出任务（`createDriveExportTask`）按读处理，与 lark-cli `+export` 一致：它只生成一个待下载的导出文件，不改文档，因此**只读服务也能发起 `POST drive/v1/export_tasks`**，不需要 `--yes`。user 身份需要 lark-cli `+export` 声明的 4 个 scope：`docs:document:export`、`docs:document.content:read`、`docx:document:readonly`、`drive:drive.metadata:readonly`（都在 `auth login --recommend` 里）；`export-download` 需要 `docs:document:export`，查询导入/导出任务需要 `drive:drive.metadata:readonly`。
  - 建导出任务与建导入任务的单步原语可用 `woctl service call <service> <tool>`；完整流程见下。
- **Drive 导入导出、覆盖上传、改名、版本与评论**（P0-3；lark-cli `drive +export|+import|+upload --file-token|--wiki-token|+update-title|+version-*|+*-comment|+*-reply` 与 `markdown +fetch|+patch|+overwrite`，bot 与 user 均可）：
  - `export <文档或链接> --extension docx|pdf|xlsx|csv|base|pptx --out <文件> [--type] [--sub-id] [--only-schema] [--overwrite] [--max-bytes]`：建导出任务（读）→ 轮询 → 下载 → 写一个新文件；已存在默认拒绝，`--overwrite` 一步替换。链接自带类型，裸 token 需 `--type`；表格链接的 `?sheet=` 作 CSV 的 `--sub-id`。整个文件先读入内存再写盘；产物超过下载上限（默认 30 MiB）时按任务返回的 `file_size` 预先拒绝，不写文件；任务未完成时提示先用 `drive task <ticket> --kind export --token …` 查询，完成后 `drive export-download <file_token>`；任务完成但下载失败时报告 ticket 与 file_token 并给出 `drive export-download <file_token> --out …`。Markdown 用 `docs export`。导出格式选项叫 `--extension`（全局 `-f/--format` 是输出字段选择）。
  - `import <文件> --type docx|sheet|bitable|slides [--folder] [--name] [--extension] [--wait] [--multipart]`：上传到 `ccm_import_open`（超过 20 MiB 走媒体分片）→ 建导入任务；默认返回 `status: started`、ticket 与续查命令，`--wait` 轮询到新文档。按 lark-cli 每格式上限预先拒绝（docx/doc 600、pptx 500、xlsx 800、CSV 导入 Base 100，其余 20 MiB），扩展名与类型不匹配也在读文件前拒绝。任务创建失败时报告已上传的媒体 token。
  - `upload <文件> --replace <file_token>`：覆盖已有文件内容（file_token 不变、飞书新增版本），**按更严规则记为高风险**（lark-cli 为 write），需 `--yes --confirm-high-risk`；未给 `--name` 时先读 metas 保留原文件名（同一调用者）；`--if-version <版本>` 在写入前核对最新版本，不一致拒绝（同样存在核对到写入之间的极短窗口）。`upload <文件> --wiki <节点 token 或 wiki 链接>` 把新文件作为子节点上传到知识库节点（`parent_type=wiki`）；`--folder` 与 `--wiki` 二选一。
  - `rename <token 或链接> --title …`：`drive.files.patch`（docx、sheet、bitable、slides、file、folder、wiki 节点；飞书拒绝 doc 与 mindnote）。文件的标题即完整文件名：默认先读当前名，标题不带扩展名时沿用原扩展名，改扩展名拒绝，`--exact` 按原样改名。
  - `version list|revert|delete <file_token>`：上传文件的版本（`drive/v1/files/{token}/history`，非公开文档接口，实测 bot/user 可用）；分页游标为最后一项的 `edit_time`，以 `--page-token` 续读；**小页快速翻页会触发 99991400 限频**。`revert` 按更严规则为高风险（lark-cli write），`delete` 高风险。`drive download --version` 与 `drive markdown fetch --version` 读取指定版本。
  - `markdown fetch <file_token> [--version] [--out]`：读 UTF-8 文本文件（非 UTF-8 拒绝，改用 `drive download`）；`markdown patch <file_token> --find … --replace … [--regex]`：先读最新版本（history 首项 `version`，实测每次上传/回滚都会变化）→按该版本下载→本地替换（`--regex` 为 JavaScript 正则，非 lark-cli 的 RE2）→再读一次版本，不一致则不写并返回 `conflict: {read, current}`（退出码 1）→覆盖上传（高风险）；结果带 `versionBefore`，可 `drive version revert` 回退。飞书没有条件写入，第二次读版本到写入之间的极短窗口内他人的修改仍会被覆盖（留在版本历史里）。无匹配不写；新建与整体覆盖用 `drive upload` / `drive upload --replace`。
  - `comment list|get|create|resolve|reopen` 与 `comment reply list|create|update|delete`：文档评论（catalog `drive.file.comments.*`）。`create` 支持整篇评论与 `--block-id` 锚定（docx 块；表格 `<sheetId>!<单元格>`；多维表格 `<表>!<记录>!<视图>`；幻灯片 `<元素类型>!<元素 ID>`），内容 `--text`/`--mention`/`--link` 或 `--content` JSON，文本合计不超过 10000 字符，`<`、`>` 转义后原样显示。实测：**整篇评论不接受回复**（1069302），删除评论的唯一（首条）回复即删除评论；回复删除为高风险。user 需 `docs:document.comment:create|write_only`（已加入 `--recommend`）。
  - Wener 实测（2026-11-28，bot 与 user）：导出任务 `result` 含 `type`、`file_extension`、`file_name`、`file_token`、`file_size`（数字）、`job_status`（数字，0 完成）、`job_error_msg`、`extra`；下载字节数等于 `file_size`。导入任务 `result` 含 `type`、`job_status`、`job_error_msg`、`token`、`url`、`extra`（字符串数组）。导入扩展名与上传 `extra.file_extension` 不一致时建任务即报 1069910；未知 wiki 任务 ID 报 131002。
- **Drive 协作者**（对应 lark-cli `drive +member-list|+member-add|+member-remove`，bot 与 user 均可）：
  - **资源**：`members|share|unshare <token|链接>`。链接的类型就是资源类型，`--type` 必须与之一致；裸 token 必须给 `--type`（docx、doc、sheet、bitable、file、folder、mindnote、slides、minutes）。wiki 链接要先 `resolve`；wiki 节点与知识空间成员暂不支持。
  - **成员**：每次一个，由 `--member-type` 与 `--member-id` 指定。`share` 支持 email、openid、unionid、openchat、opendepartmentid、groupid、appid；`unshare` 另支持 userid。也接受 IM 与通讯录命令的写法，并换成权限接口的取值：`open_id`、`union_id`、`user_id`、`chat_id`/`open_chat_id`、`department_id`/`open_department_id`、`group_id`、`app_id`。不支持逗号批量。ID 的形状（`ou_`、`on_`、`oc_`、`od-`、含 `@`）与 `--member-type` 冲突时拒绝。
  - **风险**：`share` 与 `unshare` 都是高风险写入，需 `--yes --confirm-high-risk`。依据是目录 `drive.permission.members.create` 的风险为 high-risk-write，lark-cli `+member-add`、`+member-remove` 也是 high-risk-write。`members` 为读，不分页，返回原始 `items`；`--fields` 可取 name、type、avatar、external_label 或 `*`。
  - **权限与通知**：`--perm` 取 view（默认）、edit 或 full_access。`--notify` 让飞书通知协作者，默认关闭，只有显式 `--as user` 才能使用；部门协作者同样需要 user 身份。服务层也会在读取凭据前做同样的校验。
  - **公开链接设置**（`permission.public.patch`，high-risk-write）不纳入 typed 命令：它对整个租户或互联网开放文档，影响面不同于单个成员，需要时用 `api call`。
- **Docs**：`get` 返回文档元数据，`raw` 返回 API 提供的纯文本，`blocks` 保留块结构和原始 `has_more` / `page_token`，可用 `--page-all`。
- **Docs 导出**（`docs export <doc|链接>`）：把整篇文档转为 Markdown，是唯一的 Markdown 读取入口，`docs blocks` 不再有 `--markdown`。
  - **为什么新增命令**：导出要读完所有页，下载图片并写入文件，输出和工具组合都不同于原始块列表；把这些放进 `blocks` 会让同一命令有两种分页语义。
  - **分页**：每页 500 块，全部以同一账户读取，并沿用 `--page-all` 的协议检查：游标缺失或重复、某页失败时整体失败，不输出部分内容。页数上限 `--max-pages`（默认 10，最多 40，即 2 万块）；文档更长时报错，不截断。
  - **输出**：默认返回 `{ markdown }`，可配合 `--output value --format markdown`；`--out FILE` 经宿主写端口写入文件，返回路径、字节数、页数与块数。
  - **文件策略**：`--out` 和图片文件都只**新建**。已有文件、链接（包括悬空链接）或目录一律拒绝，提示可用 `--overwrite`。
    - `--overwrite` 用“写临时文件再原子改名”替换已有的普通文件，仍拒绝链接和非普通文件；
    - Node 宿主以独占且不跟随最终链接的方式新建，替换前先检查链接；
    - 路径由宿主解析和拼接，命令不自行拼接路径；
    - **路径解析**：导出开始时把 `--assets`（不存在时先创建）和 `--out`（取其目录的真实路径加文件名，文件名本身不跟随）各解析一次，之后所有写入都复用这次的结果。用户给出的链接目录视为用户意图，只在这一刻跟随；导出过程中链接再变化，不会改变写入位置。Markdown 链接仍按用户给的路径书写；
    - **冲突比对**：`--out` 与每张图片在写图片之前按真实路径比较，并且忽略大小写、统一 Unicode 规范化，以覆盖大小写不敏感的卷；`--overwrite` 时同样拒绝。写 Markdown 前再确认目标不是本次刚写入的任何图片；
    - **写入失败**（包括磁盘满、取消，以及关闭文件时才报出的延迟写错误）：新建模式删除本次创建的不完整文件；替换模式删除临时文件，原文件不变；清理失败不掩盖原错误；
    - **剩余竞态**：Node 没有 `openat`，解析之后若有人把目录换成链接，无法察觉。每个文件仍只会独占新建或原子替换，不会经由末级链接写出。
  - **图片**（`--assets DIR`）：按文档顺序对每个图片 token 调用 `drive/v1/medias/{token}/download`（与 lark-cli `docs +media-download` 相同，read，bot 与 user），写入 `DIR/<token><扩展名>`。
    - 扩展名只按返回的图片类型取 png、jpg、gif、webp、bmp、svg、tiff，其余为 `.bin`；
    - token 不是纯标识符（可能穿出目录）时不下载，链接保留原 token，并计入 `skipped`；
    - 上限：最多 500 张（超出时在下载前拒绝），单张 30 MiB，总计 512 MiB；
    - Markdown 中的链接按实际阅读位置计算：有 `--out` 时相对它所在的目录，输出到 stdout 时相对当前工作目录。由宿主的路径能力相对化，绝对与相对的 `--assets` 都适用，路径段做 URL 编码；
    - 下载失败时说明已写入几张，且不写 Markdown。
  - **前提与预览**：命令声明所需的宿主能力，宿主根据选项在访问任何 runtime、schema 或凭据之前检查（显式 `--as user` 也不例外）：
    - `--out`/`--assets` 需要写端口，以及“只新建”写策略；
    - `--assets` 另需路径能力；
    - `--overwrite` 需要“原子替换”策略。

    Node 宿主具备以上全部能力；web 宿主没有写端口和写策略，会直接报不支持。导出只读远端，没有 `--dry-run`：本地预览不访问飞书，无法得知图片数量。
- **Docs 同步**（`docs pull`、`docs diff`、`docs push`）：让本地 Markdown 与飞书文档保持一致，直接兼容 wode-feishu-cli 生成的文件。pull 与 diff 对飞书只读；push 见下文。
  - **目标**：按 frontmatter 找文档，规则同旧 CLI：`feishu_doc_url` 是 wiki 链接时优先（在线查一次 `get_node`，节点背后必须是 docx），否则用 `feishu_doc_id`，再其次是 docx 链接。链接的品牌必须与服务的 `domain` 一致。`feishu_docs_folder_id` 只读、不使用。
  - **来源**：文件或目录。目录递归收集 `.md`/`.mdx`，不跟随符号链接，跳过 `.git`、`node_modules`、`attachments`，最多 5000 个文件、深度 32，超限报错而不截断。目录中没有 `feishu_doc_*` 键的文件会被忽略（计入 `ignored`），直接点名的文件则报错。`docs pull` 也接受 docx/wiki 链接或文档 ID，此时需要 `--out`：只有一个来源且 `--out` 以 `.md` 结尾时写入该文件，否则写入 `--out/<token>.md`。
  - **写回**：frontmatter 逐行修改，只改顶层、单行的 `feishu_*` 键：`feishu_doc_id`、首次拉取链接时的 `feishu_doc_url`、`feishu_doc_revision`、`feishu_doc_digest`、`feishu_doc_format`（正文的 Markdown 格式，当前为 `"2"`：@人与 callout 按下文“提及与高亮块”的写法写出，push 据此判断能否重建它们）。其他键（嵌套 YAML、引号、注释、顺序，以及缩进的 `feishu_*` 键）及其字节保持原样，正文替换为远端渲染结果（含页面标题 H1，与旧 CLI 相同）。
  - **不猜测的 frontmatter**：以下情况视为该文件失败并说明原因，不读也不写，请改写后重试：
    - 同一个 `feishu_*` 键在顶层出现多次（`"feishu_x":`、`'feishu_x':` 这类引号写法与裸键算同一个键）；
    - 要写回的键使用了引号写法（读取不受影响；评论标记 `feishu_comments` 的引号写法同样会被识别为评论文件）；
    - 同步要读写的键（上述四个，以及 `--no-comments` 要删的 `feishu_comments`）写成块标量（`|`、`>`）、多行序列或映射。
  - **基线**：`feishu_doc_revision` 记录拉取时的文档 revision。`feishu_doc_digest` 为 `sha256:<hex>`，是**无损**摘要：只把 CRLF 和单独的 CR 统一为 LF，去掉开头的 BOM 和紧跟 frontmatter 的分隔空行，其余字节都参与计算。因此行尾两个空格的硬换行、代码块内的空行、多出的空行或结尾换行发生变化，都算本地修改。diff 使用的宽松规范化与此无关。
  - **不覆盖本地修改**：本地正文摘要与 `feishu_doc_digest` 不同时跳过，结果报告 `localModified: true`，`--force` 才会覆盖；判断在任何远端请求之前完成。旧文件没有摘要，照旧覆盖，结果中标注 `localModified: "unknown"`。写入前会重新读取文件，与开始时不同就不写。文件已是最新（摘要一致、远端 revision 未变且 `feishu_doc_format` 为当前格式）时不读取文档块；格式较旧（没有该键）的未改文件会重新渲染一次，只改写无人编辑的正文。
  - **图片**：`--assets <相对目录>`（与旧 CLI 一致可用 `attachments`）把图片下载到每个 Markdown 文件旁边的该目录，文件名为 `<token>.<扩展名>`，正文中使用相对链接。不加 `--assets` 时，保留文件中已有的 `…/<token>.png` 链接。
    - **暂存与比较**：逐张下载，内存中一次只保留一张。每张通过宿主的分段读取端口与本地同名文件按 1 MiB 分块比较，不整份读入：
      - 内容相同：不写；
      - 本地没有或内容不同：写成同目录下的暂存文件 `.<文件名>.<本次运行标记>.tmp`，只新建、不跟随链接，运行标记为随机 UUID，名称不可预测。
    - **上限**：单张 30 MiB，与文件下载上限一致；一篇总计 512 MiB，与 `docs export` 一致，用来限制单篇暂存占用的磁盘和运行时间。超限时整篇失败，并删除已暂存的文件。
    - **无法比较**：只有宿主报告“不存在”（`ENOENT`）才算本地没有；本地图片以不跟随链接的方式打开，无权限读取、是目录、是链接（有效或悬空，即使内容相同）等情况，无论是否 `--force` 都在写 Markdown 和任何最终图片之前整篇失败；之前已暂存的图片临时文件会被删除。
    - **冲突**：本地已有且内容不同即为冲突。只要有冲突，默认整篇跳过（报告冲突数量），删除暂存文件，原有的 Markdown 和图片都不动；`--force` 才替换。
    - **提交顺序**：
      1. 先原子写 Markdown（替换策略）；
      2. 成功后，逐个把暂存文件原子移动到最终文件名：比较时本地没有的图片只在目标仍不存在时就位（不覆盖，期间被别人新建则失败）；只有 `--force` 且目标是普通文件时才替换旧图，目标是链接或非普通文件一律拒绝。
    - **失败处理**：
      - Markdown 写入失败：删除全部暂存文件，原文件零改动，不需要恢复；
      - 改名阶段有失败：结果为 `partial`（退出码 1），说明“Markdown 已更新、N 张图片未就位”，并在 `pending` 中列出剩下的暂存文件路径，供用户处理或清理。
      - 图片已就位但暂存文件名未能删除（不覆盖提交用硬链接后删除暂存名，删除失败时）：同样为 `partial`，在 `leftover` 中单独列出，这些文件与最终图片内容相同，只需删除。
    - **取消**：只阻止之后的远端请求和写入步骤；在写 Markdown 之前取消会清理暂存文件，原文件不变；Markdown 写入之后，改名照常完成。删除暂存文件和改名使用各自固定 30 秒的超时，不受命令取消影响；清理失败与原错误一并报告，不会遮蔽原错误；取消后若暂存文件未能删除，命令以错误结束，同时报告取消原因与残留的暂存文件路径。宿主需提供分段读取、删除与改名端口（只操作普通文件，不跟随链接），web 宿主不支持 `--assets`。
  - **评论**：旧 CLI 的评论感知文件（有 `feishu_comments` 键，或正文含 `data-feishu-comment-ids`）会被拒绝，提示继续使用旧 CLI。`--no-comments` 会去掉该键后照常拉取，评论 sidecar 文件不动。
  - **结果与退出码**：每个文件单独报告 `pulled`/`unchanged`/`skipped`/`failed`，附文档、revision、基线与原因；只要有文件失败或被跳过，退出码就是 1，完整结果仍会输出。文件名按用户输入的写法展示：点名的文件原样显示，目录下的文件显示为“输入的目录 + 相对子路径”。同一文件经多个来源只处理一次。`--dry-run` 只读本地文件并列出计划（可执行的文件为 `planned`，跳过与失败照常报告），不访问飞书。
  - **diff**：逐个文件读取远端文档（读取时固定当时的 revision）并渲染，与本地正文比较，每个文件输出 unified diff（remote 到 local）与 `status`（`changed`/`same`/`failed`）、`baseRevision`（本地记录的 revision）、`revision`（远端当前 revision）、`localModified`；汇总给出 `changed`/`same`/`failed` 数量。比较前两边都做规范化，并去掉与页面标题相同的 H1；本地指向其他已同步 `.md` 文件的相对链接改写为其 `feishu_doc_url`，远端图片按本地已有链接渲染，因此附件不会被算作差异。`--convert` 先把本地正文交给飞书转换（只读 POST），再按远端同样的方式渲染，用来消除 Markdown 写法差异；该往返的稳定性尚未在真实租户验证，因此默认不开启。docs diff 只接受本地文件。
- **Docs push**（`docs push <文件>`，bot 与 user 均可）：把一个拉取过的本地 Markdown 文件推回它 frontmatter 指向的文档，整篇替换（与 `docs write --mode overwrite` 相同：先写新块，校验后再删旧块）。完成后报告新基线，不修改源文件。首版只支持**单个文件**：不递归目录、不新建文档、不移动文件夹、不隐式删除远端文档。
  - **门禁**：实写是高风险写入，需要可写服务、`--yes` 与 `--confirm-high-risk`，门禁在读取文件和凭据之前。
  - **定位与拒绝**：目标规则与 pull 相同（wiki 链接在线解析一次，节点背后必须是 docx，全部请求绑定同一账户）。wiki 解析出的文档必须等于 pull 记录的 `feishu_doc_id`：节点已改指其他文档（即使 revision 相同）或不再是 docx 时，在任何写入前拒绝，提示重新 pull。拒绝旧 CLI 的评论感知文件、重复键及多行基线值。文件以不跟随链接的方式读取（最大 4 MiB），链接或非普通文件拒绝。
  - **基线**：文件必须有 pull 记录的 `feishu_doc_id`、`feishu_doc_revision` 与 `feishu_doc_digest`（pull 总会写入 `feishu_doc_id`），缺任一项则拒绝并提示先 `docs pull`；只有 wiki 链接、没有 `feishu_doc_id` 的文件同样视为无基线。
    - 正文无损摘要等于 `feishu_doc_digest` 且远端 revision 等于 `feishu_doc_revision`：返回 `unchanged`，只读一次文档 revision，不转换、不写入；
    - 远端 revision 与基线不同即冲突，什么都不写：本地未改时提示 `docs pull`，两边都改时提示先 `docs diff`。
  - **正文处理**（只在正文有改动时）：
    - 去掉与页面标题相同的开头 H1；
    - 本地相对 `.md`/`.mdx` 链接改写为目标文件 frontmatter 的 `feishu_doc_url`（docx 或 wiki 链接），没有时用 `feishu_doc_id` 拼成 `https://feishu.cn/docx/<id>`（lark 服务为 `larksuite.com`，同旧 CLI）。每个目标只读开头 64 KiB，最多 200 个目标；代码、图片、锚点、绝对路径、外链、缺失或未记录文档的文件都保持原样，结果的 `links` 给出改写与保留数量。发送给飞书的内容才改写，本地文件不变。相对链接按用户原文从文件所在目录解析（途中跟随链接），可以指向目录外的文件，它们记录的文档 URL 会写进远端正文；这是用户自己写的链接，打开仍受飞书权限控制，结果的 `links.note` 也写明这一点。
    - **本地图片**：与 `docs write` 相同（见下文“Docs 写”的图片说明），路径相对于被推送的文件；远端 URL、`data:` 与 HTML `<img>` 拒绝。`docs pull --assets` 下载的 `attachments/<token>.png` 再推回去时会作为**新图片**上传（新的媒体 token，原图片块上的评论、尺寸与标题不保留）。空正文或只剩标题时拒绝，push 不会清空文档。
  - **写入前的块检查**（读基线 revision 的全部块，`--max-pages` 默认 10、最多 40 页）：
    - **结构完整**：删除按顶层块整棵子树进行，因此块列表必须恰好是页面块的树：每个子块 ID 都有对应块、只出现一次、没有环，也没有树外的块；否则在任何写入前拒绝。
    - **嵌套**：只有 bullet、ordered、todo、quote_container 的子块会被 pull 写成 Markdown（callout 的子块见下一条）；text、heading、code、quote、divider 带子块时会丢失子块，按“with nested blocks”拒绝。
    - **不可重建的块**：只允许 Markdown 能转回来的块类型：page、text、heading1–9、bullet、ordered、code、quote、quote_container、todo、divider，以及满足条件的 callout（文件为当前格式 `feishu_doc_format: "2"`、位于顶层、属性都能写进标记、至少一个子块且子孙只有段落/列表/待办，见“提及与高亮块”）。其他类型（file、board、table/table_cell、不满足条件的 callout、grid、sheet、bitable、iframe、mindnote、diagram、chat_card、view、task、okr、add_ons、jira_issue、wiki_catalog、isv、undefined 及未知类型）一律拒绝并按类型计数，`--drop-comment-anchors` 也不放行；文件格式较旧且 callout 本可重建时，提示末尾说明重新 pull。**图片块例外**：本地无法判断远端图片与本地文件是否同一张，整篇替换只能把 Markdown 里的本地图片重新上传成新图片，所以远端已有图片块时默认拒绝，计入 `--drop-unsupported-elements` 的种类（`image`），显式放行后在结果的 `droppedElements`/`dropped` 中列出。
    - **行内元素**（与远端图片块一起由 `--drop-unsupported-elements` 放行，结果给出 `droppedElements`）：待删块的 `elements` 只允许 `text_run`，样式只允许 bold、italic、strikethrough、inline_code 与 link（pull 写成 `**`、`*`、`~~`、反引号与 `[文本](url)`，飞书转换可还原；值为 false 的样式视为未设置）；文件为当前格式时，代码块外、无样式、ID 为 open_id 形状的 mention_user 也允许（pull 写成 `[@ou_…]`，写入时还原）。以下按种类计数拒绝：其余 mention_user（文件格式较旧、在代码块内或 ID 不是 `ou_` 加 20–40 位十六进制；格式较旧且提及本可重建时提示末尾说明重新 pull）、formatted mention（带样式的提及，pull 只写 `[@ou_…]`）、mention_doc（写成普通链接）、reminder（只剩日期）、equation（写成 `$…$` 文本，转换能否还原未验证）、file、inline_block、undefined_element 与未知元素；underline、text_color、background_color 与未知样式（pull 不写）；带其他样式的链接与带粗斜体的行内代码（pull 写出时丢掉样式）；代码块内的任何样式（会成为字面字符）。块级样式（对齐、折叠）不检查，会丢失。
    - **评论锚点**：将被删除的块（除页面块外的全部块）在块上或任一文本元素上带 `comment_ids` 时拒绝：整篇替换会让局部评论失去高亮（评论记录本身保留，见旧 CLI 实测）。`--drop-comment-anchors` 显式放行，结果给出 `droppedCommentAnchors`。
  - **写入**：复用 overwrite 的写入器：首批带基线 revision，之后每批带上一批返回的 revision，删除前校验最新 revision 与块序列。每批的 `client_token` 由文档 ID、基线 revision 和发送内容的摘要派生，同一文件重跑发送相同 token。部分失败时报告已确认的批次与结果未知的步骤；文件基线不更新，因此只要有任何写入可能已生效，重跑都会在写入前按冲突停止，不会重复写入。首批被明确拒绝（未生效）时提示可以直接重跑。
  - **收尾**：所有远端步骤确认成功后返回最后一次写入的 `revision` 和实际用于推送的本地正文 `digest`，不写回源文件，以免覆盖并发保存。核对本地编辑后可手工记录 `feishu_doc_revision` 与 `feishu_doc_digest`，也可先 `docs diff` 再重新 pull；未记录新基线就重跑会按 revision 冲突停止。远端步骤已确认、但命令在输出结果前取消时，以错误结束并附带新基线。
  - **飞书不做 revision 校验**（真实租户 2026-11-28 实测）：以过期的 `document_revision_id`（甚至大于当前的值）写入块时，飞书照常接受并合并到最新 revision，不报错；按指定 revision 读取块则返回该版本的历史快照，指定当前 revision 与 `-1` 等价。因此冲突保护完全依赖 push 自己在写入前和删除前的 revision 检查，检查与其后写入之间的他人编辑无法发现。结果与计划中的 `note`/`revisionNote` 也写明这一点。
  - **dry-run**：只读本地文件并给出计划，不访问飞书、不读凭据、只读服务也可用：`status: "planned"`、`localModified`、`plan`（步骤类型，如 `check-revision`、`check-blocks`、`convert`、`write-blocks`、`delete-previous-blocks`、`report-baseline`）、估算的批次与各步预览；正文未改时计划只有 `check-revision`。远端检查在实写时进行，在线比较用 `docs diff`。预览不显示文件路径和文档 ID。
  - **结果**：`pushed`（退出码 0，附 `revision`、`digest`、`batches`、`replaced`、`baseline: "not-updated"`）、`unchanged`，或取消错误报告中的 `partial`；拒绝与冲突也以错误结束。
  - **放行后的报告**：用 `--drop-comment-anchors` 或 `--drop-unsupported-elements` 放行时，成功结果列出丢弃的内容，种类与计数和拒绝提示一致：`droppedCommentAnchors`（带评论锚点的块数）、`droppedElements: { blocks, kinds }`（按种类计数，如 `mention_user`、`underline`），以及汇总文本 `dropped`，默认表格也有 `dropped` 列。
- **Docs 写**（bot 与 user 均可，`--markdown` 接受文本、`@file` 或 `-`，最大 2 MiB）：`docs create --title [--folder]` 创建文档（bot 只能指定应用自己创建的文件夹）；带 `--markdown` 时依次为“服务端转换 → 创建文档 → 分批写入”。`docs write <document_id> --markdown [--mode append|overwrite] [--idempotency-key KEY]` 默认追加到末尾；`overwrite` 为高风险写入，需 `--confirm-high-risk`。
  - 转换使用飞书 `docx/v1/documents/blocks/convert`（只读，不改动任何文档），本地只统一换行、合并多余空行；标题等语法由服务端决定。转换在门禁通过、读取 Markdown 之后执行，任何写入之前完成。转换结果必须是一个森林（块 ID 不重复、每个块恰好属于一个顶层块的子树、无孤块、无环），否则在写入前拒绝。
  - 写入使用 `descendant` 接口，以顶层块及其整棵子树为单位分批，每批约 200 块（同旧 wode-feishu-cli 的保守目标），单棵子树超过 1000 块（接口上限）时在写入前报错。每批追加到末尾（`index: -1`），并带上一批返回的 `document_revision_id`。
  - **幂等**：只有传入 `--idempotency-key` 时才为每批带 `client_token`，由文档 ID、该 key 和批次号确定性生成（UUID 形式，不含 revision），同一 key 重跑时发送相同 token，飞书可据此跳过已写入的批次。官方文档只说明 `client_token` 用于幂等更新，没有给出去重的保留时长，因此不能保证隔很久重跑仍会去重。不传 key 时失败提示会写明 `rerunning will write the content again`。`overwrite` 部分失败后用同一 key 重跑：已写批次会被跳过，剩余批次照常追加；但上次已写入的新块此时会被当作原有块，删除前的布局校验因此不会通过，命令停止，不删除任何块，清理需要手工完成。`docs create` 不支持该选项，失败时提示重跑会再建一个文档。
  - **overwrite 的数据安全**：先记录原有顶层块，再写新块。全部写完后读取最新 revision 与最新页面块：要求最新 revision 等于最后一批返回的 revision（期间无他人编辑），且块序列恰好为“原有块（原顺序）+ 本次新块（按 `block_id_relations` 得到的真实 ID，原顺序）”。满足时才以这个已校验的 revision 删除 `[0, 原块数)`；否则不删除，报告新内容已写入、原有块保留、需要人工处理，并给出文档 ID 与新旧块数量。**残余竞态**：在校验之后、删除请求到达之前，若有他人编辑，删除仍按已校验 revision 的区间执行，是否按该 revision 重新定位由飞书决定，官方文档未明确说明。这个窗口无法在客户端消除。
  - **结果状态**：多步命令区分三种情况：未派发（输入、配置、账户切换等拒绝，以及在派发前就已关闭的服务）、飞书明确拒绝（返回平台错误码且 HTTP 小于 500，视为未生效）、已派发但结果未知（在途时被关闭或取消、超时、网络错误、5xx、响应不可读或不符合预期）。判断依据是错误上的结构化字段（HTTP 状态、平台错误码，以及“派发前拒绝”标记），只有经远程传输丢失这些字段时才从错误消息中解析。结果未知时报 `could not confirm step …; it may have been applied, check before rerunning`，并只报告已确认的批次。创建文档或删除旧块的结果未知时，会明确说明“是否已创建/已删除未知”。
  - 读取、写入全部绑定同一账户。中途失败时报告失败的批次、已写入的批次（`wrote batches 1..k of N`）和文档 ID，`create` 还会给出已创建的文档 ID，不包含上游原文。
  - **本地图片**（`docs write`；`docs push` 同样适用）：
    - **来源**：只上传本地文件，路径相对于 `--markdown @file` 所在目录（文本或 stdin 时相对于工作目录），经宿主分段读取端口读取。远端 URL、`data:` URI、HTML `<img>`、绝对路径与非图片扩展名（png、jpeg、gif、webp、bmp、svg、tiff 之外）在任何请求前拒绝；远端图片要先下载再引用本地文件（暂不自动下载）。单张 1 字节到 20 MiB（媒体单请求上传上限，同 lark-cli），每次最多 100 张、合计 512 MiB；读取 Markdown 时只打开文件取大小，内容在各自上传前才读取。
    - **目标解析**：图片目标按 CommonMark 读取：括号配对的目标（`![](图(a.png)/封面.jpg)` 指 `图(a.png)/封面.jpg`）、`<…>` 尖括号形式（可含空格与不配对括号）、反斜杠转义（`a\(1\).png`）、可选标题 `"…"`/`'…'`/`(…)`。**只上传行内图片**：引用式图片（`![…][ref]`、`![…][]`、简写 `![ref]`）的文件来自文中别处的定义，本地与转换器对定义的读法可能不一致，因此在任何请求前拒绝，请改写为行内 `![](path)`（旧 CLI pull 写出的都是行内图片）。无法读成唯一目标的图片（括号不配对、尖括号未闭合、目标后多出一段、含 HTML 实体等）在任何请求前拒绝，不猜测。
    - **对应关系**：飞书 convert 把每张 Markdown 图片转成 token 为空的图片块（`image: { token: "" }`），并在 `block_id_to_image_urls` 中列出来源。转换结果中的图片块（按文档树深度优先的顺序）必须与本地图片数量相同；只要飞书列出了来源，每个图片块都必须有来源，且等于对应位置本地图片的目标（解码、去掉开头 `./`，按转义后或原文比较），只列出部分或不一致都在任何写入前拒绝；只有完全不列来源时才按顺序对应。
    - **块映射**：每个批次的回应只建立一份“临时块 ID → 真实块 ID”映射（`block_id_relations`），删除前的布局校验与图片上传、替换都用它。临时 ID 重复（无论映射到同一块还是不同块）、真实 ID 重复，或本批写入的图片块缺映射时，流程在该批次处停止：报告该批已写入、后续都未发送，不上传、不替换、不删除旧块。图片块写入时只保留 `image: {}`（创建接口不接受 token，1770001）。
    - **流程**：所有批次（overwrite 时还有删除旧块）完成之后，每张图片依次两步：`POST drive/v1/medias/upload_all`（multipart：`file_name`、`parent_type: docx_image`、`parent_node` 为该图片块的真实 ID〔取自批次返回的 `block_id_relations`〕、`size`、`extra: {"drive_route_token": "<文档 ID>"}`、`file`），再 `PATCH docx/v1/documents/{id}/blocks/{block_id}`，body `{ "replace_image": { "token": "<file_token>" } }`，`document_revision_id=-1`（与 lark-cli 和旧 CLI 一致：上传不是写入链能看到的文档编辑）。全部绑定同一账户，bot 与 user 均可（lark-cli `docs +media-insert` 的 AuthTypes）。带 `--idempotency-key` 时替换请求带派生的 `client_token`；上传接口没有幂等参数，重跑会再传一次。
    - **部分失败**：图片步骤失败时报告“文档已写入、M 张中 K 张已就位、其余的空图片块 ID”，结果未知时说明“图片 N 可能已上传/是否已放置未知”；图片之前的步骤失败时说明“图片都未上传”。空图片块可在飞书中补图，或重跑整次写入。
    - **已知限制**：
      - 相对路径中的 `..` 与途经的符号链接按用户原文解析，可以指向 Markdown 所在目录之外的文件（视为用户意图）；
      - overwrite 不是事务：旧块在全部批次写完后删除，之后的图片上传或替换仍可能失败，此时文档只有新文本和空图片块；
      - `replace_image` 结果未知时，先在飞书核对该图片块是否已有图片，再决定是否重推（上传接口没有幂等参数，重推会再传一次）。
    - **dry-run**：不读图片内容，输出 `images: { count, bytes }`，并列出每张图片的上传与替换预览。
    - **适用范围**：`docs create --markdown` 不上传图片，提示先创建文档再用 `docs write`；群公告（`chat update-announcement`）不支持图片，照旧拒绝：公告块是否接受 `docx_image` 上传与 `replace_image` 未经核实（公告是平铺块写入，且块接口不同），在真实租户验证前不开放。
  - **转换检查**（所有 Markdown 写入）：飞书 convert 返回的图片块、图片来源，以及文件、画板等需要额外上传的块，都在转换之后、任何写入之前检查：图片按上面的规则核对，文件与画板一律拒绝，零写入。读取 Markdown 后还有一次本地预检，只是为了尽早失败，**不作为保证**：它识别行内 `![…](…)`、完整/折叠引用 `![…][ref]`、`![…][]`、有 `[ref]: url` 定义时的简写引用 `![ref]` 和 HTML `<img>`；排除围栏代码块（按 CommonMark 开闭规则）和行内代码（按段落配对反引号，不跨空行）；`!` 前有奇数个连续反斜杠时视为转义。其余 CommonMark 边界（如缩进代码块）不追求覆盖，一律倾向于拒绝。dry-run 不发转换请求，所以只有这次预检（不上传图片的目标据此拒绝，`docs write` 据此列出要上传的本地图片）。
  - `--dry-run` 不发出转换请求，按 Markdown 在本地估算批次，输出 `estimated: true`、`batches` 与各步预览（`overwrite` 的删除步骤也列出）；不读取凭据，只读服务也可预览。
- **提及与高亮块**（`docs pull`/`docs export` 写出，`docs write`/`docs create --markdown`/`docs push` 读回；群公告不读，`[@ou_…]` 照旧是文字、callout 照旧是引用）：Markdown 没有这两种语法，woctl 约定如下写法。写入时先在本地把它们换成只含字母数字的标记交给飞书转换，并把每个含提及的段落（以空行分隔；缩进开头的段落并入上一段，围栏代码整体算一段）夹在两个标记段落之间；转换之后、任何写入之前再还原成 `mention_user` 元素与 callout 块。还原时逐一核对：每个提及标记恰好出现一次、不在代码或链接中，全部提及按书写顺序出现；每个含提及的段落必须恰好转换成**一个**没有子块的文本类块（段落、标题、引用、列表项、待办；callout 内即 callout 的一个子块），且该块中的提及标记与本地段落完全一致、顺序相同；callout 的起止标记是顶层独立段落且按顺序成对。错位（对调、顺序颠倒、移到别的段落或同段的另一块）、丢失、重复、段落被拆成多块或并入其他内容、对应块有子块，都在写入前拒绝，不猜测。因此 pull/export 写出列表时，**含提及的列表项与相邻项之间用空行隔开**（其余项照旧紧排），这样每个含提及的项单独成段，拉取的文件不改或只改别处都能直接 push；手写的**紧排列表**（相邻列表项之间没有空行）中有一项含提及时整段会被拒绝，用空行把该项隔开即可。隔开的有序列表在转换时会被分成几个列表，后面的列表可能带上起始编号（如 `2.`），渲染出的编号与网页显示的序号不变，飞书实际如何记录待验证。含提及且带嵌套子项的列表项、表格中的提及不支持。在本次改动之前拉取的文件仍是紧排，按上面的办法加空行，或在文档有新 revision 时重新 pull（未改且 revision 未变的文件 pull 不会重写）。
  - **@人**：`[@ou_<20–40 位十六进制>]`，即被提及用户的 open_id，沿用旧 CLI 的写法与正则（只收 `ou_` 前缀）。在围栏代码（引用里的也算）和行内代码之外、`[` 未被反斜杠转义、`]` 之后不紧跟 `(` 时才是提及；紧跟 `(` 时按 CommonMark 是链接，原样保留。**与 CommonMark 的差异**：若文中有同名的引用定义，CommonMark 会读成链接，这里仍是提及。pull 写出时：提及写成 `[@ou_…]`（不查用户名；旧 CLI 有用户 token 时写的 `[@姓名]` 不会被读成提及），正文里形如提及的文字写成 `\[@ou_…\]`，提及后面紧跟的 `(` 写成 `\(`，代码里不转义；转义在单个文本片段与整段拼接后各做一次，相邻片段拼出的 `[@ou_…]`、`[!callout` 同样转义，因此只有真实的提及元素会写成提及语法。真实提及前若是反斜杠，该反斜杠写成 `\\`；文字里的反引号会把提及包进代码时，这些反引号写成 `` \` ``。提及所在文字的粗体、斜体、删除线会带到提及上；在链接或行内代码里的提及拒绝。
  - **身份与 ID**：`user_id` 是 open_id，按应用区分（同一用户在不同应用下 open_id 不同）。woctl 读块与写块都不传 `user_id_type`，使用飞书默认的 open_id；提及与其余内容一样按同一绑定账户写入，bot 与 user 均可。同一文件请用同一个服务（同一应用）pull 与 push；换应用后旧 open_id 在新应用下无效，飞书是报错还是写成无效提及未验证。每批最多 100 个提及（沿用飞书文本更新接口的上限，descendant 接口未写明），单个顶层块超过 100 个时在写入前拒绝。
  - **高亮块（callout）**：行首的引用块（前一行为空行或位于开头），第一行只有标记 `[!callout 键=值 …]`，其后以 `>` 开头的行（去掉 `>` 与一个空格）是正文，正文结束后的下一行必须是空行（否则会被 CommonMark 当作懒续行）。键与 Docx API 同名：`emoji_id`（字母、数字、`_`、`+`、`-`）、`background_color`（1–15）、`border_color` 与 `text_color`（1–7）；未设置的属性不写，写入时也不传（飞书默认：背景与边框透明、文字黑色）。正文只能是段落、无序/有序列表与待办（可嵌套），与 lark-cli 文档 XML 对 callout 子块的限制一致；标题、代码块、引用、图片、分割线、表格等在写入前拒绝。pull 写出时正文按文档正文的规则排版（块间空行、相邻列表项紧排），正文里出现的 `[!callout`（不分大小写）写成 `\[!callout`。属性无法写进标记（未知字段、值超范围）时，pull 在标记末尾加 `incomplete`，写入一律拒绝；push 对这样的远端 callout 也视为不可重建。
  - **拒绝而不猜测的写法**：标记前一行不是空行（在引用之内或紧跟段落）、标记行缩进（可能属于列表）、大小写不符、标记行还有其他文字、属性重复或取值不合法、正文为空、正文后紧跟非空行。错误只给出第几个 callout 与行号（从正文第一行非空行算起），不回显内容。
  - **docs write 与字面文字**：`docs write`/`docs create --markdown` 写入的是用户自己的 Markdown，默认识别上述两种写法；需要字面的 `[@ou_…]` 或 `[!callout` 时写成 `\[@ou_…]`、`\[!callout`（或放进行内代码）。
  - **与旧 CLI 的兼容**：旧 CLI 的 `> **warning|info|note|tip|caution|danger|important** 文字` 不再转成 callout，按 CommonMark 仍是引用：它与以粗体开头的普通引用无法区分，也不保存颜色，并会把引用之后的段落一并吞进 callout。旧 CLI（以及 S4-6d 之前的 woctl）拉取的 callout 写成 `> **emoji_id** …`，没有颜色，所以这类文件的 `feishu_doc_format` 缺失：push 不把其中的 callout 与提及视为可重建（callout 拒绝，提及需 `--drop-unsupported-elements`），提示用 `docs pull <链接> --out <新文件>` 重新拉取；push 这类文件时也**不解析**新写法：旧渲染器没有转义形似提及或标记的普通文本，所以文件中的 `[@ou_…]` 与 `[!callout …]` 一律按文字发送，结果与预览带 `formatNote` 说明重新 pull 才能往返提及与 callout。`docs diff --convert` 对这类文件同样不解析。未编辑过的旧格式文件直接 `docs pull` 即可升级。
  - **预览与 diff**：`--dry-run` 给出 `mentions`、`callouts` 数量（标记写法有误时预览同样拒绝），不访问飞书；`docs diff --convert` 也按上述方式标记与还原。
  - **限制**：open_id 只在同一应用内有效，同一文件必须用同一服务 pull 与 push；push 会重新写入文档中的全部提及，可能再次通知被提及的人（未验证）；旧 CLI 的粗体开头引用 `> **warning** …` 不识别为 callout；含提及的段落必须恰好对应一个无子块的文本块（pull 已把含提及的列表项用空行隔开，手写的紧排列表中的提及需自行隔开），带子项的列表项与表格中的提及会被拒绝；标记段落会把跨空行的松散列表拆成两个列表（有序列表编号是否受影响未验证；pull 写出的列表紧排，不受影响）。
  - **真实租户已验证**（2026-11-28）：`emoji_id=warning`、`gift`、`bulb` 都被接受；不写 `emoji_id` 时飞书补默认图标 `gift`，只设 `background_color` 也一样；未设置的颜色在返回中缺省（不是 0），pull 写出与原文一致的属性；bot 与 `--as user` 写入提及与 callout、pull 后 push 往返都保留提及、callout 属性与子块。
  - **未验证**（见运行手册“S4-6d”）：callout 能否容纳标题等更多子块、descendant 接口的提及上限、写入提及是否会通知被提及的人（push 会重建全部提及）、跨应用的 open_id。
- **Sheets**：`get` 使用 v3 元数据接口；`read` 使用 v2 单范围读取接口，保留 `revision`、`valueRange.range`、`valueRange.values` 和扩展字段。可选 `--value-render` 和 `--date-time-render`。
- **Sheets 写**（Sheets v2，bot 与 user 均可，风险为 write，与 lark-cli `sheets +cells-set/+csv-put/+sheet-create` 一致）：
  - `sheets write <token> <range>` 覆盖写入；`sheets append <token> <range>` 从 range 顶部向下找空行写入，默认 `INSERT_ROWS`（先插入行再写，不覆盖任何已有单元格）；`--insert-data-option OVERWRITE` 改为飞书自身的默认行为，从第一列为空的第一行开始写，空行不够时会覆盖下面已有的行。两者的数据二选一：`--values`（JSON 行数组，单元格可为文本、数字、布尔、null 或飞书的类型对象，如公式）或 `--csv @file|-`（RFC 4180，支持引号、`""` 转义、引号内换行、CRLF/LF 和空字段，所有字段一律按文本写入，以 `=` 开头也不会被当成公式）。CSV 的空行语义：每个换行结束一条记录，所以中间的空行是“一个空字段”的一行；输入结尾只有在当前记录已有内容（包括单独的 `""`）时才结束最后一条，所以末尾的一个换行不增加行，`a\n""` 是两行，空输入没有行。v2 写入接口没有 value input 选项，类型由 JSON 决定。
  - range 必须带工作表前缀，形如 `SHEET_ID!A1` 或 `SHEET_ID!A1:C3`，在读取数据前校验格式。实际写入的是“数据覆盖的矩形”：从 range 左上角起，列数取最宽的一行；给出结束单元格时，write 要求数据的行和列都在范围内，append 只校验列。
  - 官方限制为单次最多 5000 行、100 列，单元格最多 50000 字符。超过 100 列或单元格超长时在请求前拒绝；超过 5000 行时按行分批，每批是一个步骤，全部绑定同一账户。write 每批向下移动，append 每批都从 range 顶部开始（飞书会找到上一批之后的空行）。
  - 预览给出 `batches` 与每批的 `sizes`（行数、列数），不展示单元格值，`append` 只显示 `insertDataOption` 的原值。
  - 部分失败时报告已确认的行区间（如 `appended rows 1..5000 of 12001`），结果未知时按多步命令的统一规则说明“可能已生效”。append 不幂等，失败提示 `rerunning will append again`，不会自动重试；write 重跑会再次写入同样的单元格。
  - `sheets add-sheet <token> --title [--index]` 调用 `sheets_batch_update` 的 `addSheet`，不传 `--index` 时飞书默认放在最前。
- **工作表列表**：`sheets list <token>` 调用 v3 `sheets/query`，原样返回 `sheets`（`sheet_id`、`title`、`index`、`hidden`、`resource_type`、`grid_properties` 的行列数与冻结行列），`--output jsonl` 每行一个。生成目录与 lark-cli 都没有这个接口（lark-cli `+workbook-info` 走 `get_workbook_structure`），风险与身份按 `+workbook-info`（read，user 与 bot）登记。

### Sheets 与本地 XLSX

`sheets export|diff|import` 在飞书表格与本地 XLSX 之间往返**单元格值**。XLSX 的解析与生成是宿主能力（woctl Node 宿主用已有的 `excelize-wasm`，首次使用时加载）；web 宿主没有这项能力，命令在访问 runtime、凭据或网络之前就报 `Host does not support XLSX workbooks`（或缺少文件读写时的对应提示）。

- **值的规则**（导入与比较读 XLSX 时）：文本按原样（`00123`、以 `=` 开头的文本都仍是文本）；数字按存储值，丢弃显示格式（千分位、百分比、货币）；布尔为布尔；按日期或时间格式显示的数字转成 ISO 8601 文本（`2024-01-31`、`2024-01-31 08:30:00`，不足一天为 `08:30:00`，支持 1904 日期系统，1900 系统保留 Excel 的 1900-02-29）；时长格式（`[h]:mm`）与错误值按文件显示的文本。公式写入的是文件里保存的结果，结果里给出 `formulas` 计数；文件没有保存结果时（某些程序生成的 XLSX）该单元格为空。合并单元格只有左上角有值，给出 `merges` 计数，不合并。样式、列宽、冻结、图片、条件格式都不读也不写。
- **只往返值，公式与日期不保真**：XLSX 一侧公式只取保存的结果，飞书一侧 `export`/`diff` 用 `UnformattedValue` 读，同样只得到公式的计算结果；`import` 把日期与时间作为 ISO 8601 **文本**写回（不是日期值），把公式结果作为静态值写回。所以 `export → 改一格 → import --mode overwrite` 会把覆盖范围内的飞书公式换成静态值、把日期单元格换成文本。为此飞书公式要另读一次**公式视图**（`valueRenderOption=Formula`）才能发现：`diff` 报告公式数，overwrite 遇到公式默认拒绝（见下）。公式视图里以 `=` 开头的字符串或 `{type: formula}` 对象都算公式；该视图分不清公式与字面上以 `=` 开头的文本，后者也计入，所以检查只会多拒绝，不会漏掉。日期单元格不做检查。
- **单元格上限**按已用范围计：每个工作表的行数 × 最宽一行（从 A1 起，含中间的空单元格），所读工作表合计。Node 宿主先用工作表声明的已用范围（`<dimension>`，`GetSheetDimension`）在载入行之前预检，超限直接拒绝（`The workbook sheets read declare more than … cells in their used ranges`）；声明的范围也包括只有格式的空单元格，所以值不多但大范围设过格式的文件也会在这里被拒。声明缺失或偏小（excelize 写出的文件总是 `A1`）时，载入行之后再按实际行数检查一次（`… hold more than … cells`）。
- **`sheets export <token> --out <file.xlsx|.csv>`**（只读）：先用第一次 `whoami` 的账户列出工作表，再按网格大小以整行为块读取（每块约 2 万格，`valueRenderOption=UnformattedValue`、`dateTimeRenderOption=FormattedString`），全部读完才一次写入。`.xlsx` 默认导出所有网格工作表（嵌入的多维表格等非网格工作表跳过并计入 `skipped`），`--sheet` 按 sheet ID 或精确标题选择（可重复）；工作表名按 XLSX 规则处理（`[]:*?/\` 与控制字符替换为 `_`、去掉两端单引号、截到 31 字符、忽略大小写重名时加 ` (2)`），结果里 `title` 与 `name` 对照。`.csv` 只装一个工作表，有多个时必须用 `--sheet` 指定；格式同 Base 导出（RFC 4180、CRLF、UTF-8 无 BOM、不做公式防护），布尔为 `TRUE`/`FALSE`。链接、@人、富文本取其文字（`projectedCells` 计数），没有文字的对象写成紧凑 JSON。`--out` 默认只新建，`--overwrite` 原子替换普通文件，链接与非普通文件一律拒绝。
  - **上限，不静默截断**：所选工作表的网格合计最多 200 万格（按 `grid_properties` 的行数 × 列数，在读取任何值之前检查），文件最大 256 MiB；XLSX 单元格最多 32767 字符、不能含 XML 不允许的控制字符，超过或含有时报错并建议导出 `.csv`，而不是让引擎截断或替换字符；飞书返回的块落在请求范围之外时整个导出失败。任何一步失败都不写文件。
- **`sheets diff <token> --xlsx <file>`**（只读）：工作簿工作表按**精确标题**匹配飞书工作表（同名多个时报错），读取匹配工作表的整个网格，在两边范围的并集上逐格比较，所以飞书一侧超出文件范围的旧数据也会报出。比较按文本：数字取最短形式、布尔为 `TRUE`/`FALSE`、空与空串相同；日期两边各自是文本（文件为 ISO 8601，飞书为其格式化结果），格式不同就算差异。每个工作表给出 `status`（`same`、`changed`、`missing` 即飞书没有、`unsupported` 即匹配到非网格工作表）、两侧行列数、`changedCells`（完整计数）与前 `--max-samples` 个差异（默认 20，最多 1000，含两侧文本）；不带 `--sheet` 时飞书有而文件没有的工作表为 `extra`。默认表格按工作表一行。文件最多 64 MiB、所读工作表合计 50 万个已用单元格。
  - **公式与类型**：每个匹配的网格再按同样的块读一次公式视图，所以 `reads` 是值读取的两倍。每个工作表与汇总都给出 `targetFormulas`（飞书一侧的公式单元格数）、`sameFormulaCells`（其中落在文件范围内、值与文件相同的个数：`diff` 显示没有变化，但 `import --mode overwrite` 会把它们换成静态值）和 `typeChangedCells`（文本相同但类型不同的单元格，如数字 `1` 与文本 `"1"`、布尔与文本 `TRUE`）。**`status` 仍只按文本判定**，类型不同不算 `changed`：飞书读回的日期等本来就是文本，按类型判定会让往返后的表格总显示有差异；需要时看 `typeChangedCells`。`same` 不代表可以安全覆盖，先看 `targetFormulas`。
- **`sheets import <token> --xlsx <file>`**（写）：工作簿工作表按精确标题匹配；飞书没有的标题先 `addSheet` 追加到末尾（空工作表不新建），再写值。复用 `sheets write|append` 的分批：每批最多 5000 行，超过 100 列、单元格超过 50000 字符、名称两端有空格在任何请求前拒绝；文件与单元格上限同 `diff`（64 MiB、50 万格）。
  - `--mode append`（默认，需 `--yes`）从 A1 所在范围向下找空行追加，默认 `INSERT_ROWS`（先插入足够的行再写，不覆盖任何已有单元格）；**不幂等**，重跑会再追加一次。显式 `--insert-data-option OVERWRITE` 时按飞书自身的默认行为从第一列为空的第一行开始写，空行不够时会覆盖下面已有的行（包括公式，不做公式检查），写到哪里只有飞书运行时才知道。
  - `--mode overwrite` 是**高风险写入**（需 `--yes --confirm-high-risk`）：从 A1 起覆盖文件范围（行数 × 最宽一行的列数）内的单元格，文件中为空的单元格以 `null` 写入，批次向下移动。**不删除任何东西**：文件范围之外的单元格、文件里没有的工作表都保持原样，结果的 `note` 会说明，需要时先用 `sheets diff` 确认。
  - **overwrite 的公式检查**：列出工作表之后、任何写入之前，对每个已存在的目标工作表按公式视图读取文件范围与网格的交集（新建的工作表不读）。有公式单元格时整个导入拒绝并报数量（`--mode overwrite would replace N Feishu formula cells with static values (workbook sheet 1: N); nothing was written; pass --replace-formulas to replace them`），一个单元格也不写。显式 `--replace-formulas` 才放行，它只能与 `--mode overwrite` 同用（因此同样需要 `--confirm-high-risk`），结果里每个工作表给出 `replacedFormulas`，汇总给出 `replacedFormulas` 与检查用的 `reads`。检查与写入之间别人新加的公式不在其内。`--dry-run` 不读取公式，`note` 说明运行时会先检查。
  - 门禁（只读服务、`--yes`、`--confirm-high-risk`、`--as`）都在读取文件之前检查；所有请求绑定第一次 `whoami` 的账户。`--dry-run` 在本机读取文件并给出每个工作表的序号、行列数、批次数与公式/合并计数，以及各批请求的预览，不输出工作表名和单元格值，不访问 runtime、凭据或网络，只读服务也可用；哪些工作表需要新建只有实际运行时才知道。
  - 部分失败时报告已确认的步骤（如 `completed 1 of 3 steps (through sheet 1: rows 1..5000)`）以及重跑的含义；结果给出每个工作表的 `sheetId`、`created`、行列数、批次数。
  - **与旧 wode-feishu-cli `import-xlsx` 的差异**：旧命令经 `sheet_ai/v2 tools/invoke_write` 同步样式、列宽行高、冻结、合并与图片，`--replace` 还会删除工作簿里没有的工作表；这里只写值、只走公开的 Sheets v2 接口、从不删除工作表。旧命令把所有单元格写成显示文本，这里数字与布尔保持类型。官方 lark-cli 的 `+workbook-import|+workbook-export` 走 Drive 导入导出任务（新建表格或下载服务端生成的文件，保留样式），不在本切片。
- **真实租户已验证**（2026-11-28）：公式视图返回以 `=` 开头的字符串（`=B1+B2`），字面以 `=` 开头的文本在该视图中形状相同，因此公式检查会把它也算作公式（只会多拒绝）；不带 `--value-render`（即 `ToString`）读取公式单元格得到的是去掉 `=` 的公式文本（`B1+B2`）而不是结果，要结果请用 `FormattedValue`/`UnformattedValue`（`sheets export`/`diff` 用的是 `UnformattedValue`）；overwrite 写入的 `null` 会清空原有内容；只差大小写的标题被飞书视为不同工作表（`Data` 与 `data` 可并存）；导入超出网格时 v2 自动扩展（新建工作表 200×20，导入 250×25 成功）；ISO 日期文本写入后仍是文本（`UnformattedValue` 也返回原文，不是日期序列值），飞书不识别为日期；`sheets/query` 的 `resource_type` 为 `sheet`；append 默认 `INSERT_ROWS` 插在范围内首个空行并把下方行下移，`OVERWRITE` 写入首个空行起并覆盖下方已有行。
- **待真实租户验证**：非网格工作表的 `resource_type`；读取块的返回范围是否总从请求起点开始；大表的读写限频。

除 `drive upload|mkdir|copy|move|delete`、`docs create|write|push` 与 `sheets write|append|add-sheet|import` 外，上述示例均为远端只读操作。JSON 默认保留 API 的业务值和字段，仅显式 `--redact` 处理展示副本；`--out` 文件内容不做展示投影。群消息附件仍使用 `feishu file download`（与 `drive download` 相同，`--out` 与 `--json` 二选一，`--out` 不覆盖已有路径），群消息上传仍使用 `feishu file upload`。

## 多维表格（Base）

```sh
woctl feishu base get 'https://acme.feishu.cn/base/APP_TOKEN' --json
woctl feishu base tables APP_TOKEN --page-all --json
woctl feishu base fields 'https://acme.feishu.cn/base/APP_TOKEN?table=TABLE_ID' --json
woctl feishu base records APP_TOKEN TABLE_ID --view VIEW_ID --field Name --field Status --page-all --output jsonl
woctl feishu base records APP_TOKEN TABLE_ID --filter @filter.json --sort '[{"field_name":"Updated","desc":true}]' --json
woctl feishu base export 'https://acme.feishu.cn/base/APP_TOKEN?table=TABLE_ID' --out tasks.csv
woctl feishu --as user base export APP_TOKEN TABLE_ID --out tasks.jsonl --overwrite
```

- **只读，接口为公开的 `bitable/v1`**：`base get`（应用信息 `app`）、`base tables`（数据表）、`base fields`（字段，`--view` 时按该视图列出）、`base records`（`records/search`，POST 但只读）、`base export`。全部是 read，bot 与 user 均可，可在只读服务运行；不封装任何写入。生成的 API 目录（lark-cli `internal/registry/catalog`）没有 Base 服务，所以这几个命令不在 `api list` 里，也没有目录 ID；风险与身份按 lark-cli `base +base-get|+table-list|+field-list|+record-list|+record-search`（read，user 与 bot）登记。lark-cli 这些 shortcut 用的是另一套 `base/v3`（offset 分页），这里选 v1：公开文档化、`page_token` 分页可直接交给共享翻页，旧 wode-feishu-cli 也用它。缺权限时补救提示里的 scope 来自飞书返回（v1 常见为 `bitable:app:readonly`、`bitable:app`、`base:record:retrieve`）。
- **参数与链接**：第一个参数是 app token 或 `/base/<app_token>` 链接；`fields|records|export` 的数据表 ID 作为第二个参数，或取自链接的 `?table=`，两者都给时必须一致。链接里的 `view` 不会自动套用，需要时显式 `--view`。wiki 里的 Base 先 `woctl feishu resolve <wiki 链接>` 找到 app token（`resolve` 与 `wiki node` 对 Base 会建议 `base get`/`base tables`，链接带表时再建议 `base records`）。品牌须与服务 `domain` 一致。
- **记录查询**：`--view` 返回该视图的记录（按视图顺序）；`--filter` 为飞书的 JSON 筛选结构（`conjunction`、`conditions[{field_name, operator, value}]`、一层 `children`），`--sort` 为 `[{field_name, desc}]`，两者都可写成内联 JSON、`@file` 或 `-`（不能同时读 stdin）。飞书在有 filter 或 sort 时会忽略 view，所以 `--view` 与 `--filter`/`--sort` 同时出现直接报错，而不是让视图被静默忽略。`--field`（别名 `--fields`，可重复）按表中字段名精确匹配，不做 trim；`--automatic-fields` 附带创建/修改时间与人；`--user-id-type` 同其他命令。筛选与排序的结构在任何请求前按合同校验，未知键只报“has an unknown key”，不回显键名与值。每页最多 500 条，`--page-all` 合并 `items`，`--output jsonl` 每行一条原样记录；默认表格为 `record_id` 加前 20 个字段，单元格按下文 CSV 规则显示。
- **导出**：`base export <app> [table] --out <file>` 以第一次 `whoami` 的账户读完所有字段页（CSV 需要）和记录页，再一次性写入；按扩展名选择格式：`.csv` 为 CSV，`.jsonl`/`.ndjson` 为 JSON Lines（每行一条原样记录，不读字段）。也接受 `--view`、`--field`、`--filter`、`--sort` 等记录查询选项。`--out` 默认只新建，已存在（包括链接）即失败并提示 `--overwrite`；`--overwrite` 以“独占写临时文件 + rename”原子替换普通文件，仍拒绝链接和非普通文件。不支持 `--page-all` 与 `--dry-run`（只读）。
  - **上限，不静默截断**：记录最多 `--max-records`（默认 20000，最大 100000），超过时在读到越过上限的那一页后停止，报错且不写文件；文件最大 256 MiB，超过同样不写；字段最多 10 页（1000 个）。任何一页失败整个导出失败，不留部分文件。
  - **CSV 列**：首列 `record_id`，其后按 `--field` 的顺序；未给 `--field` 时为飞书字段列表的全部字段（有 `--view` 时为该视图下列出的字段）；带 `--automatic-fields` 时再追加记录本身的 `created_time`、`created_by`、`last_modified_time`、`last_modified_by`。`--field` 中不属于该表的字段在读记录前按序号报错（`--field 2 is not a field of the table`）。结果为 `{ path, format, tableId, records, columns?（CSV 总列数，含 record_id）, omittedFields?, pages, bytes, note? }`，进度写 stderr。
  - **CSV 是文本投影，需要保真用 `.jsonl`**：附件只取文件名、多值以 `, ` 连接、富文本只留文字；有 `--view`（且未给 `--field`）时只导出飞书为该视图列出的字段。CSV 结果给出 `omittedFields: { outsideView, unnamed }`：`outsideView` 为表中有而视图未列出的字段数（为此另读一次不带视图的字段列表），`unnamed` 为没有 `field_name`、无法作为列头的字段数（同时在 stderr 提示），并附 `note` 说明是文本投影。显式 `--field` 时列就是所选字段，两项均为 0。
  - **CSV 单元格规则**：缺失或 null 为空；字符串原样（单选、电话、自动编号等）；布尔为 `true`/`false`；数字按 JavaScript 默认格式，日期类字段（类型 5、创建时间 1001、修改时间 1002）的毫秒时间戳转为 UTC 的 ISO 8601（如 `2023-02-04T16:00:00.000Z`），不使用主机时区；富文本（文本、邮箱、条码的 `{type: text|mention|url, text}` 片段数组）直接拼接各段 `text`；其他数组（多选、人员、群组、附件、关联）逐项取文本后以 `, ` 连接；超链接（类型 15）取 `link`；关联对象 `{link_record_ids}` 取记录 ID；公式与查找引用 `{type, value}` 按其内部 `type` 处理 `value`；其他对象依次取第一个非空的 `text`、`full_address`、`name`、`link`、`id`、`file_token`、`email`，都没有时为紧凑 JSON。
  - **CSV 格式**：RFC 4180，含逗号、双引号、CR 或 LF 的单元格加双引号并把引号写两遍，行尾 CRLF，UTF-8 无 BOM（Excel 直接打开中文可能乱码，可用导入向导选择 UTF-8）。单元格原样写出，不做公式防护，也没有开关：以 `=`、`+`、`-`、`@` 开头的单元格照原样写入，用电子表格打开前需自行注意它们可能被当作公式执行。需要完整原始值时用 `.jsonl`。
- **真实租户已验证**（2026-11-28）：飞书的 `fields?view_id=` 与 `records/search` 的 `view_id` **不排除视图中隐藏的字段**（视图 `property.hidden_fields` 已设置时仍全部列出、记录仍带该字段），因此 `fields --view` 与 `export --view` 的 CSV 列仍包含隐藏字段，`omittedFields.outsideView` 通常为 0；`--view` 实际只决定记录范围与顺序。`--automatic-fields` 的 `created_time`/`last_modified_time` 为毫秒数字，`created_by`/`last_modified_by` 为 `{ id, name, en_name, email, avatar_url }` 对象（CSV 末四列为 ISO 时间与名字）。
- **待真实租户验证**：记录搜索在大表上的实际页大小与 2 万条以上的表；开启高级权限的表（飞书说明调用身份缺少可管理权限时可能“成功但为空”）。

## Wiki 与日历

```sh
woctl feishu wiki spaces --page-all --json
woctl feishu wiki nodes SPACE_ID --page-size 50 --json
woctl feishu wiki nodes 'https://acme.feishu.cn/wiki/space/SPACE_ID' --parent 'https://acme.feishu.cn/wiki/WIKI_TOKEN' --page-all --output jsonl
woctl feishu wiki node 'https://acme.feishu.cn/wiki/WIKI_TOKEN' --json
woctl feishu wiki node 'https://acme.feishu.cn/docx/DOCUMENT_ID' --json
woctl feishu wiki node DOCUMENT_ID --obj-type docx
woctl feishu --as user calendar list --page-all --json
woctl feishu --as user calendar get primary --json
woctl feishu --as bot calendar get primary --json
woctl feishu calendar get 'feishu.cn_xxx@group.calendar.feishu.cn'
woctl feishu --as user calendar events primary --start 2026-11-20T00:00:00+08:00 --end 2026-11-21T00:00:00+08:00 --output jsonl
woctl feishu --as user calendar event primary EVENT_ID --attendees --max-attendees 50 --json
woctl feishu --as user calendar primary --json
woctl feishu --as user calendar agenda --days 7
woctl feishu --as user calendar event search primary "weekly sync" --start 2026-12-01 --end 2026-12-31
woctl feishu --as user calendar event create primary --summary Sync --start 2026-12-01T10:00 --end 2026-12-01T10:30 --timezone Asia/Shanghai --attendee ou_xxx --yes
woctl feishu --as user calendar event update primary EVENT_ID --start 2026-12-01T11:00 --end 2026-12-01T11:30 --timezone Asia/Shanghai --notify --yes
woctl feishu --as user calendar event delete primary EVENT_ID --yes --confirm-high-risk
woctl feishu --as user calendar event rsvp primary EVENT_ID --status accept --yes
woctl feishu --as user calendar attendee list primary EVENT_ID --page-all --json
woctl feishu --as user calendar attendee add primary EVENT_ID --attendee ou_xxx --yes
woctl feishu --as user calendar attendee remove primary EVENT_ID --attendee ou_xxx --yes --confirm-high-risk
woctl feishu --as user calendar freebusy --user ou_a --user ou_b --view common-free --min-duration 30m
woctl feishu calendar room find --start 2026-12-01T14:00 --end 2026-12-01T15:00 --building A
woctl feishu calendar suggest --attendee ou_a --start 2026-12-01T09:00 --end 2026-12-01T18:00 --duration 30
```

- **风险与身份**：wiki 与日历的读全部是 read，bot 与 user 均可，可在只读服务运行；身份随目录（目录外的 `+rsvp`、`+freebusy`、`+room-find`、`+suggestion` 随 lark-cli，均为 user 与 bot）。日历写入：建日程、改日程、RSVP、加参会人为 write（`--yes`）；删日程（`calendar +delete` 为 high-risk，目录为 write）与移除参会人（目录与 lark-cli 均为 write，按更严规则，因为会把日程从对方日历移除）为 high-risk（`--yes --confirm-high-risk`）。wiki 写入见下方“Wiki 写入”。
- **通知**：日程写入会让飞书给参会人发 bot 通知（飞书默认通知）；woctl 默认**不通知**，显式 `--notify` 才发（改日程、删日程、加/删参会人都发送 `need_notification`）。新建日程本身没有通知字段。
- **建日程与参会人**：`calendar event create` 是流程（`flows/calendar.ts`）：先建日程，再加 `--attendee`，两步绑定同一调用者。加参会人失败时**不删除**已建日程（与 lark-cli 自动回滚不同），报告 `partial`（或请求结果未知时 `unknown`）并在错误信息与报告 `detail.eventId` 中给出日程 ID，可再 `calendar attendee add` 或自行删除。`--attendee` 按前缀区分：`oc_` 群、`omm_` 会议室、含 `@` 的邮箱（第三方），其余为 `--user-id-type` 的用户。不像 lark-cli 那样自动把调用者本人加为参会人（bot 建的日程，bot 是组织者而不出现在参会人列表）。
- **改日程**：`calendar event update` 依次改字段、删参会人、加参会人，各自只在给出时发送；中途失败报告已完成的步骤（`detail.applied`），不回滚。只删参会人或含删参会人时需要 `--confirm-high-risk`。
- **重复日程**：`--rrule` 设置 RFC 5545 规则。删除主日程（`_0`）会删除整个系列（2026-11-28 实测，所有实例消失）；用实例 ID（`<uid>_<开始秒>`）删除未单独修改过的实例，飞书返回 404/193001。lark-cli 的 `--apply-to single|all|this-and-following`（截断 RRULE、清理例外）尚未实现。
- **agenda**：`calendar agenda [calendar-id]`（默认 `primary`）默认“今天”，`--date` 与 `--days`（1–40）或 `--start`/`--end` 指定区间；“今天”与无偏移的时间按 `--timezone`（默认主机时区，经 `Intl` 取得）计算。一次 `instance_view` 请求，按开始时间排序、去重，默认去掉已取消实例（`--include-cancelled` 保留），返回 `{calendarId, start, end, timeZone, items}`。
- **忙闲**：`calendar freebusy --user …`（1–10 人，`freebusy/batch`，最长 2 周）或 `--room omm_…`（一个会议室，`freebusy/list`，最长 90 天），默认今天。`--view busy`（合并重叠/相接的忙碌时段，默认）、`raw`（飞书原始条目含 `rsvp_status`）、`free`（每人空闲时段）、`common-free`（所有人共同空闲），后两者可用 `--min-duration 30m|1h` 过滤；合并与空闲计算是 `flows/calendar.ts` 的纯函数，输出 RFC 3339 时间用 `--timezone` 的偏移。
- **搜索、会议室与推荐时段**：`calendar event search <calendar> [关键词]` 走 `search_event`，`--attendee` 过滤用户/群/会议室，`--start`/`--end` 不给时飞书默认搜索前后一周；每页 1–30，支持 `--page-all`。结果形如 `{display_info, meta_data:{event_id, summary, start, end, …}}`。`calendar room find`（`freebusy/room_find`）一次查一个时段，`calendar suggest`（`freebusy/suggestion`）推荐时段，`--exclude start~end` 排除区间。
- **新命令的时间**：上述新命令接受 epoch 秒（恰好 10 位）或毫秒（恰好 13 位，不超过 2100 年）、带偏移的 RFC 3339、无偏移的日期时间、或日期 `YYYY-MM-DD`；其它长度的纯数字（如 `20261201`、`202612011000`）一律拒绝，不会被当成 1970 年代的时间（task 的时间参数同一规则）。读命令（agenda、search、freebusy 等）中无偏移时间与日期按 `--timezone`，默认主机时区；区间里日期作起点是当天 0 点、作终点是当天最后一秒，`--timezone` 不配区间时直接报错。
- **写入的时区**：写命令从不使用主机时区：无偏移的 `--start/--end` 必须带 `--timezone`（与 `calendar events` 拒绝无偏移时间的习惯一致），带偏移或 epoch 时可省略。`--timezone` 同时作为日程自己的 `timezone` 发送；只能与带时刻的 `--start/--end` 一起用（全天日期或 update 不改时间时给出直接报错），所以只改标题等字段的 update 不会改写日程原时区。update 改时刻时即使带偏移也必须给 `--timezone`：实测（2026-11-28）不带时区的新时间会让飞书把日程时区重置为 Asia/Shanghai（原为 America/New_York）。
- **全天日程**：两端都是日期即全天，`--end` 是**最后一天的次日**（不含），与读回的 `end_time.date` 一致，读到的值可原样写回而不多一天；woctl 发送前减一天（飞书按含当天接收，实测）。`--end` 必须晚于 `--start`。
- **用户 scope**：推荐集新增 `calendar:calendar.event:create|update|delete|reply` 与 `calendar:calendar.free_busy:read`；之前登录的用户需重新 `auth login --recommend` 才能以用户身份写日程或 RSVP（缺 scope 时报 99991679 并提示）。
- **知识空间**：`wiki spaces` 列出可见的知识空间，每页最多 50 条，支持 `--page-all`/`--page-limit` 与 `--output jsonl`。个人文档库 `my_library` 不在列表中；`wiki space get my_library --as user` 查出它的数字 ID，`wiki nodes` 等命令只收数字 ID（传 `my_library` 时报错并给出这条命令）。
- **子节点**：`wiki nodes <space>` 列出空间根下的节点，`--parent` 改为列出某个节点的子节点，分页同上。`<space>` 是数字空间 ID 或空间链接（`/wiki/space/<id>`、`/wiki/settings/<id>`），非数字的值在任何请求前拒绝；`--parent` 是节点 token 或 `/wiki/<token>` 链接，链接里的 token 就是节点 token，不需要先 `resolve`。
- **单个节点**：`wiki node <token|链接>` 调用 `get_node`，返回原始 `node`（`obj_type`、`obj_token`、`space_id`、`has_child` 等）和建议命令 `next`：节点背后对象的 docs/sheets/drive 命令（与 `resolve` 相同），有子节点时再加 `wiki nodes <space> --parent <node>`。只有形状校验过的标识符会进入建议命令，按 shell 规则引用，并保留用户传入的 `--context`、`--service` 与显式 `--as`。文档链接（docx、doc、sheet、bitable、mindnote、file、slides），或裸对象 token 加 `--obj-type`，用于查找挂载该文档的节点；链接类型与 `--obj-type` 不一致时报错。与 `resolve` 的区别：`resolve` 先在本机分类，只对 wiki 链接在线查询；`wiki node` 总是在线查询，也接受裸 token。链接的品牌必须与服务 `domain` 一致（见“链接与 ID”）。
- **Wiki 写入**（lark-cli `wiki` 全部快捷命令）：
  - 命令：`wiki space get|create|delete`、`wiki member list|add|remove`、`wiki node create|copy|move|rename|delete`、`wiki move-docs`、`wiki node move-to-drive`。节点写命令挂在 `wiki node` 下，与读命令 `wiki node <token>` 并存（首个参数是子命令名时选子命令）。
  - 风险：`copy`（随 lark-cli `+node-copy`，比目录 write 更严）、成员增删与建空间（随目录，比 lark-cli write 更严）、删节点与删空间为 high-risk，需 `--confirm-high-risk`；其余为 write。建空间仅 user，其余 bot 与 user 均可。
  - 空间解析：节点写命令省略 `--space` 时，先以同一调用者 `get_node` 查节点拿空间与节点 token（文档链接或裸文档 token 加 `--obj-type` 也行，此时总会先查）；给了 `--space` 则须与查到的一致。`wiki node create` 须给 `--space` 或 `--parent`，`--space my_library` 先查个人库（仅 user）。`wiki node delete` 总是先查再删（同 lark-cli，快捷方式只能按节点 token 删）。`--dry-run` 不查询，`reads` 列出将做的查询。
  - 异步：删节点、删空间、`move-docs`、`move-to-drive` 可能（删节点实测总是）返回 `task_id`；默认返回 `status: pending` 或原始结果，`--wait` 按退避等待，失败或超时以非零退出并给出 `drive task <id> --kind wiki --task-type …` 续查命令。`move-docs` 在需要审批（`--apply`）时返回 `status: applied`，不等待。
  - 成员：`--member-type openid|userid|email|unionid|openchat|opendepartmentid|appid`、`--member-id`、`--role admin|member`；移除时类型与角色必须与授权一致。公开空间不能加成员只能加管理员（131101）；部门只能以 user 身份添加。实测应用以 `appid` 加入后，在成员列表里显示为它的 `openid`。
  - 重命名用 `update_title`（飞书文档注明支持 doc/docx 与快捷方式），成功时返回空对象。
  - Wener 实测（2026-11-28）：user 与 bot（临时设为空间管理员）完成建、按父节点/文档 token 解析、改名、复制、移动、个人库建删、`move-docs --wait`、`move-to-drive --wait`、成员增删、删除（含异步等待与 `drive task` 续查），零残留；建/删空间只做了预览与单测，未在真实租户执行。
- **日历列表**：`calendar list` 保留原始 `calendar_list`、`has_more`、`page_token`（最后一页另有 `sync_token`），`--page-size` 取 50–1000（飞书默认 500），`--page-all` 合并 `calendar_list`。日历 ID 形如 `feishu.cn_xxx@group.calendar.feishu.cn`，含 `@` 与 `.`，按单个路径段编码。
- **`primary`**：日历 ID 写 `primary` 表示**当前调用身份**的主日历，与官方语义一致（飞书在 `calendar_id` 参数中识别这个别名，lark-cli 的日程命令同样直接传入）：`--as user` 时是登录用户自己的主日历；bot 身份（不传 `--as` 时 auto 选 bot，或 `--as bot`）时是应用自己的主日历，不是任何用户的。两种身份都放行，服务层（包括 `service call`）同样不拦截。想查自己的日历请显式 `--as user`；bot 读其他日历需传真实的日历 ID（应用自己或共享给应用的日历）。`calendar get primary` 用在 `GET calendars/{calendar_id}` 上，以及 bot 身份下 `primary` 的行为，尚待真实租户确认。
- **日程视图**：`calendar events <calendar> --start --end` 调用 `instance_view`，重复日程展开成实例，只发一次请求，不分页。区间必须大于 0 且不超过 40 天；实例超过 1000 个时飞书直接报错（不会截断；真实租户 1040 个实例报 193104，520 个正常返回），请缩小区间。重复日程实例 ID 形如 `<event_id 去掉 _0>_<实例开始的 Unix 秒>`；`+08:00` 与 `Z` 两种写法得到相同实例。飞书不展开 `FREQ=HOURLY` 的重复规则。没有 `--page-all`；`--output jsonl` 每行一个实例。不用“获取日程列表”接口的原因：它带 `start_time`/`end_time` 时不能分页，超出 `page_size` 的部分会被静默截断。
- **时间与时区**：`--start`/`--end` 只接受带 UTC 偏移的 RFC 3339 / ISO 8601 日期时间，如 `2026-11-20T09:00:00+08:00`、`2026-11-20T01:00:00Z`（`T` 可写成空格，秒与小数秒可省略，小数秒直接舍去）。没有偏移的时间和纯日期一律拒绝，因为它们的含义取决于运行命令的主机时区（容器常为 UTC）。时间换算为 Unix 秒发送，主机时区不参与。结果保持飞书原样：`start_time.timestamp` 是 Unix 秒，附日程自己的 `timezone`；全天日程用 `start_time.date`，其 `end_time.date` 不含当天。
- **单个日程**：`calendar event <calendar> <event_id>` 返回原始 `event`；`--attendees` 附参与人，`--max-attendees` 取 1–100（飞书默认 10），单独使用会报错。

## 任务（Task）

```sh
woctl feishu --as user task list --completed false --page-all --json
woctl feishu --as user task create --summary 'Review' --due 2026-12-01 --assignee ou_xxx --yes
woctl feishu task update TASK_GUID --summary 'Review v2' --clear due --yes
woctl feishu task complete TASK_GUID --yes
woctl feishu task reopen TASK_GUID --yes
woctl feishu task member add TASK_GUID --follower ou_xxx --yes
woctl feishu task comment create TASK_GUID --content @note.md --yes
woctl feishu task reminder add TASK_GUID --before 30m --yes
woctl feishu --as user task search 'release' --due-from 2026-12-01 --due-to 2026-12-07 --json
woctl feishu --as user task related --page-all --output jsonl
woctl feishu tasklist create --name 'Q4' --yes
woctl feishu tasklist add-task TASKLIST_GUID TASK_GUID --yes
woctl feishu tasklist delete TASKLIST_GUID --yes --confirm-high-risk
```

- **命令**：`task list|get|create|update|complete|reopen|delete|search|related|set-ancestor`、`task member add|remove`、`task comment create|list`、`task reminder add|remove`、`tasklist list|get|create|delete|tasks|search|add-task|remove-task`、`tasklist member add|remove`。GUID 参数也接受带 `guid=` 的任务/清单链接，`t123` 这类显示编号会被拒绝。列表与搜索支持 `--page-all`，未读完按通用规则 exit 3。
- **`task list` 的身份**：`task.tasks.list`（`type=my_tasks`）在目录中同时接受 tenant 与 user token，woctl 的身份声明跟目录；lark-cli `+get-my-tasks` 与 lark-openapi-mcp 只允许用户。不传 `--as` 时 auto 选 bot，列出的是**负责人为应用自己**的任务，通常为空（真实租户 2026-11-28：bot 新建但未指派的任务不在其中；把应用设为负责人后只列出这一条）。要看自己的任务请显式 `--as user`。`task search|related` 与 `tasklist search` 按 lark-cli 只支持用户身份。
- **风险**：删除任务/清单为高风险；移除负责人、关注人或清单成员（`task member remove`、`tasklist member remove`）比目录（write）更严，按高风险处理，因为它收回他人对任务或清单的访问，与移除群成员、Drive 协作者一致。其余写入为普通写。
- **完成与重开**：与 lark-cli `+complete`/`+reopen` 一样先读任务，状态已是目标状态时不写入，返回读到的任务与 `changed: false`（已完成任务的完成时间保持不变）；否则写 `completed_at`（当前时间，按秒取整，飞书只存到秒）或 `"0"`，返回 `changed: true`。读与写以同一调用者执行（先 `whoami` 绑定）。`--dry-run` 不读取：输出 `reads` 列出将要读取的 `GET` 和说明，`requests` 只列可能被跳过的那次 `PATCH`。服务层直接调用 `updateTask` 的 `completed` 不先读。
- **时间**：`--due`、`--start` 与搜索范围接受 epoch 秒或毫秒（小于 1e11 视为秒）、带 UTC 偏移的 RFC 3339，或 `YYYY-MM-DD`；`--due`/`--start` 的日期表示全天，按 UTC 零点发送（飞书只保留日期部分）。搜索范围两端都包含：日期作下界从当天 00:00:00Z 起，作上界到当天 23:59:59Z 止，因此 `--due-from 2026-12-01 --due-to 2026-12-01` 覆盖 12 月 1 日整天（UTC）；需要按本地日界时请写带偏移的时间。`task update --clear due|start|description` 清空字段。
- **其他**：`task reminder add --before 30m|2h|1d` 需任务已有截止时间，每个任务至多一个提醒；`task comment list` 每页至多 100 条；`task search` 每页至多 30 条；关键词搜索有数秒索引延迟，过滤条件即时生效。bot 建的任务或清单不会自动授权给用户。

## 本机群消息归档和事件

```sh
woctl feishu --as user chat pull ./chat-archive --chat oc_EXAMPLE --start-time 1700000000 --page-limit 10
woctl feishu chat pull ./chat-archive --chat oc_EXAMPLE
woctl feishu chat render ./chat-archive --check
woctl feishu chat render ./chat-archive --render-format json
woctl feishu chat import ./chat-archive ./messages.jsonl --chat oc_EXAMPLE --check
woctl feishu event types --json
```

`chat pull` 每页提交 `archive.jsonl`：首行是版本、群 ID 和 checkpoint，之后是按创建时间与消息 ID 稳定排序的原始消息。首次拉取时指定 `--chat`，之后仍需传同一个 ID。默认结束时间在启动时固定，续跑沿用 checkpoint 中的身份、时间窗口、排序和分页大小；`--restart` 开始新扫描但保留已有消息。`--page-token` 可用于显式起点。每次默认最多 20 页，可配置 1–100，单页最多 50 条；每次扫描最多 2,000 页，归档最多 50,000 条消息和 32 MiB。

stdout 只输出本次新加入或更新的消息，每条一行；进度和部分失败在 stderr。退出码 `2` 表示达到单次页数上限且可续跑；`1` 加 `reason: "scan-limit"` 表示已触及整个扫描的硬上限，应缩小时间窗口后 `--restart`。达到条数或字节数的容量上限时也返回 `1`，应改用新归档目录。正常 `0` 仅表示该窗口或指定游标后的页面已经读完。失败或取消保留最后一次提交。新归档首次拉取前用 `whoami` 记录主体（应用 ID 加 bot 的应用 ID 或用户 `open_id`），之后每一页请求都绑定该主体：换了应用或登录用户时，该页在发送前被拒绝，checkpoint 不推进，`reason: "principal-mismatch"` 表示不可续跑，应改用新归档目录。用户授权在登录时记录 `open_id`，刷新后保留；早于此改动保存的授权需重新 `auth login` 才能用于归档拉取。旧的未绑定归档仍可离线渲染，不能继续拉取。`--redact` 只影响 stdout；归档保留原始数据和附件引用，不下载附件，也不存放授权凭据。

归档使用专用目录（`0700`），文件是 `0600`，单写者加锁并原子替换。父目录必须存在，不接受将家目录、当前目录、其祖先或目标符号链接作为归档目录。若进程被强制杀死，确认没有写者后可删除归档里的空 `.woctl-lock` 目录，再从最后一次提交续跑。

`chat render` 和 `chat import` 不加载服务配置，也不创建 Feishu 客户端。`render` 生成稳定的 `messages.md` 或 `messages.json`；`--check` 对比现有输出，缺失或过期时退出码为 `1`，全过程不写文件。`import` 接受本机文件中的原始 IM 消息 JSON 数组或逐条 JSONL，按消息 ID 合并；`--check` 只验证输入，不修改归档。不会向 Feishu 发送消息。

`event types` 是离线事件类型目录（涵盖 IM、通讯录、日历、任务、Drive、审批、邮件、会议、卡片等常用事件）。原生 Node CLI 的 `event listen` 已内置真实的飞书 WebSocket 长连接适配器（`@wener/client/feishu/ws`）：通过 `POST /callback/ws/endpoint` 发现并严格校验对应品牌的 `wss:` 端点，处理 `pbbp2.Frame` 心跳、分片重组与 `code: 200` ACK，仅输出干净的业务事件（不含传输头、认证帧、URL/ticket 或 verification token）。使用前需在飞书开发者后台将应用事件订阅方式配置为“使用长连接接收事件”，且**仅支持 bot 身份**（`--as user` 会被拒绝）；web 宿主仍不支持。可按 `--type` 过滤、用 `--limit` 停止并设置有限重连（飞书返回不可重试错误码如 403/514/1000040350 时立即停止）；注意达到 `--limit` 退出时，本地已接收缓冲中尚未输出的事件会被丢弃（可能已回 ACK）。逐条 JSONL 输出到 stdout，连接进度走 stderr。它不会修改后台订阅、运行后台服务或持久化事件。真实租户（2026-11-28，`wener-ro`）已验证真实 `/callback/ws/endpoint` 握手、`msg-frontier.feishu.cn` 建连、ping/pong 心跳（服务端下发 90s 间隔）与 `SIGINT` 干净退出。

真实应用权限、网络和飞书租户数据需要在目标环境验证；本地 fixtures 和目录测试不代表真实租户调用已验证。
