# Vault / OpenBao

`woctl vault` 使用同一个 `vault` provider 连接 HashiCorp Vault 和 OpenBao。`type: openbao` 是同义配置类型。当前支持健康、token 身份、KV v1/v2，以及 Database secrets engine 的用户名/密码角色（例如 MySQL）。AppRole 登录、租约续期、Transit、PKI 和集群管理不在当前版本。

[SQL 的 `type: mysql`](sql.md#配置与选择) 使用调用者提供的凭据直连 MySQL，不会自动向 Vault 领取、续期或撤销凭据。要从 Vault 取 MySQL 凭据，用下面的 [Database 命令](#database)。

## 配置

在本机受信任的用户配置目录中声明服务，默认配置文件为 `~/.wode/woctl.yaml`。`--config` 只选择文件，不提升该文件的信任级别。Vault 从用户基础配置和所选 context 计算候选服务与默认值，不使用自动发现的项目 YAML。项目层覆盖所选服务或声明 Vault 默认项时拒绝连接，项目 `.env` 也不提供 Vault 地址或凭据。用户配置目录与配置文件均不能是符号链接，也不能对同组或其他用户可写，建议分别使用 `0700` 和 `0600`（使用 Stow / Chezmoi / Nix 等 dotfiles 符号链接管理时，需改用真实目录与文件）。

```yaml
services:
  - name: team-secrets
    type: vault
    baseUrl: https://vault.example.test
    readOnly: true
    options:
      namespace: team/dev  # 可选；省略表示根命名空间
      auth:
        method: token
        token: '${env.TEAM_VAULT_TOKEN}'
      mounts:
        apps: { engine: kv, version: 2, path: org/apps }
        legacy: { engine: kv, version: 1, path: legacy-apps }
defaults:
  services:
    vault: team-secrets
```

使用已有、短期且按挂载点限权的 token，通过进程环境注入。不会自动读取 Vault/OpenBao token helper，也不接受 `--token` 或 `--url` 临时连接。`baseUrl` 必须是 HTTPS origin（原生 CLI 不启用环回明文 HTTP；本地 `vault server -dev` / `bao server -dev` 请配置本地 TLS），不带用户名、密码、代理路径、查询或片段。挂载点的真实路径和 KV 版本由管理员明确配置；woctl 不向服务器申请全局挂载列表，也不会在失败后换版重试。不要把非 KV 引擎配置成 KV；Vault ACL 仍是服务端权限依据。

连接非根命名空间时，在可信用户配置的 `options.namespace` 填写静态路径，如 `team/dev`，不带首尾斜线，并为该范围配置限权 token。`baseUrl` 不加入 namespace；挂载路径相对于所选 namespace。原生 CLI 将 HTTPS origin 和 namespace 一起绑定到已授权配置，不读取 `VAULT_NAMESPACE` / `BAO_NAMESPACE`，不在失败后退回根命名空间。省略该字段仍连接根命名空间。目标部署须支持 namespace。

HA 部署请使用 active 节点地址或支持请求转发的入口。客户端不跟随 standby 的重定向，也不会把 token 重发给重定向目标。

原生 Vault 连接要求启用 TLS 校验。用 Bun 启动时须指定 `--no-env-file`，且不能另传 `--env-file`，避免项目 dotenv 改变受信连接的地址或凭据。

本机也可以令 `options.auth.token` 为 `'${secrets.BAO_TOKEN}'`，按[本机秘密引用](../configuration.md#本机秘密引用)将值存入操作系统钥匙串。该引用只在实际需要 token 的请求前查询，匿名 `status` 不访问钥匙串。

## 读取

```sh
woctl vault --list-services
woctl vault mounts --service team-secrets
woctl vault status --service team-secrets
woctl vault whoami --service team-secrets
woctl vault kv list apps payments --json
woctl vault kv metadata apps payments/db --json
```

`--list-services`、`mounts` 和帮助不连接服务器。`status` 是集群健康检查，不发送 token 或 namespace；可用于只配置地址的服务。备用、密封、未初始化等状态用结构化结果报告。`whoami` 使用选定的 namespace，只返回策略、TTL 和是否可续期，不返回 token 或 accessor。V1 不支持版本或版本元数据。列表只返回一层目录/键名；服务端不按每个子 key 的读权限过滤这些名字。

如果列表端点对空目录或不存在的目录返回 404，woctl 保留该错误，不将其改成空列表。读取包含不安全或无法以 IEEE-754 双精度无损往返的 JSON number（例如超过 `MAX_SAFE_INTEGER` 的整数、高精度小数或 `-0`）的既有密钥会按无损保护拒绝，不会返回经过舍入的值；遇到此类存量密钥请改用原生 `vault`/`bao` CLI 检查，或将精确数值改为字符串存储。

```sh
# 先创建只有自己可以写入的目录。已存在的输出文件不会被覆盖。
mkdir -m 700 ./private
woctl vault kv get apps payments/db --field password --secret-out ./private/db-password
woctl vault kv get apps payments/db --version 7 --secret-out ./private/db-v7.json
```

读取密钥值必须选择受保护的 `--secret-out FILE` 或受宿主许可的 `--reveal`。本机 `--reveal` 只允许真实 TTY，并输出 JSON；不适用于管道。`--secret-out` 以 `0600` 独占创建文件、不接受 `-`、已有文件或链接，也不会创建父目录。文件输出单个字符串字段时保留原 UTF-8、不添加换行；其它值输出 JSON。`--json` 不是披露授权。普通 `svc call` 只支持 `status`、`whoami`、`kvList` 和 `kvMetadata`，不能取值或写入；woctl 不向注入的远程 runtime 转发 Vault 操作。

## 写入与版本

写入需要在可信配置中设置 `readOnly: false`，调用时传 `--yes`。全量替换、永久删除和销毁还需 `--confirm-high-risk`。写入值只允许从 `--input @file` 或 `--input -` 传入 UTF-8 JSON 对象，不通过命令参数传值。不能用 JSON number 无损往返的数字会被拒绝，精确数字可存为字符串。

```sh
woctl vault kv create apps payments/db --input @secret.json --yes
woctl vault kv put apps payments/db --cas 7 --input @replace.json --yes --confirm-high-risk
woctl vault kv patch apps payments/db --cas 8 --input @patch.json --yes
woctl vault kv delete apps payments/db --yes
woctl vault kv undelete apps payments/db --version 9 --yes
woctl vault kv destroy apps payments/db --version 7 --yes --confirm-high-risk
```

V2 的 `create` 使用 CAS 0，不会覆盖现有键；`put` 必须给出当前正整数版本，`patch` 必须给出当前版本并使用原生 JSON Merge Patch（`null` 删除字段）。V1 的 `put` 没有 CAS，也不提供 patch。`delete` 是 V2 软删除最新版本，`delete-versions`、`undelete` 和 `destroy` 用可重复的 `--version` 指定版本。`purge` 永久清除 V2 键的全部历史和元数据，`delete-v1` 永久删除 V1 键。

出现 CAS 冲突时，用 `kv metadata` 核对当前版本后再决定是否写入。请求发送后超时或响应丢失时，写入结果可能未知；woctl 不自动重放。成功摘要、配置发现和诊断不会回显写入正文。

## Database

先由管理员在 Vault/OpenBao 配好 Database 挂载、数据库连接及角色；woctl 不创建连接、配置权限或轮换角色。`options.mounts` 要按真实类型声明。Database 角色用本地别名指向真实角色名，并明确标注 `static` 或 `dynamic`：

```yaml
services:
  - name: db-secrets
    type: openbao
    baseUrl: https://vault.example.test
    readOnly: false  # 只读已有账号时保持 true；签发和撤销才需要 false
    options:
      auth:
        method: token
        token: '${env.TEAM_VAULT_TOKEN}'
      mounts:
        mysql:
          path: database
          engine: database
          roles:
            reporting: { name: mysql-reporting, kind: static }
            reader: { name: mysql-reader, kind: dynamic }
```

```sh
mkdir -m 700 ./private
woctl vault database static-creds mysql reporting --service db-secrets --secret-out ./private/reporting.json
woctl vault database issue mysql reader --service db-secrets --secret-out ./private/reader.json --yes
woctl vault database revoke mysql reader --service db-secrets --input @./private/reader.json --yes --confirm-high-risk
```

- `static-creds` 读取上游已托管的账号密码，不签发租约，可用于 `readOnly: true`。JSON 包含 `credentials: { username, password }`，如上游返回则附带距下次轮换的 `ttlSeconds`。
- `issue` **会创建数据库账号和租约**，即使上游接口用的是 HTTP `GET`。除 `credentials` 外，私有文件还含 `lease: { id, ttlSeconds, renewable }`。`renewable` 是服务端状态，当前 woctl 不提供续租，也不会自动再签。静态读取和动态签发都必须指定新 `--secret-out` 文件：不覆盖、不接受 stdout、`--reveal` 或普通 `--json` 输出。
- `revoke` 从签发回执中读取租约 ID，只接受属于所选动态角色的单个租约，并要求同步撤销。它不改写回执文件，也不能撤销静态角色。不要把租约 ID、回执或密码放到命令参数、日志或共享文件。
- 签发后响应不明时不要直接再签；如果远端已签发但文件没交付，命令会单独报错，租约可能仍有效直到 TTL 到期。连接结束后撤销临时账号；撤销后数据库通常会拒绝新登录，已有数据库连接不一定立即断开。

服务端 ACL 应限到确切角色；读取静态角色和签发动态角色用各自端点。若需要撤销，只授该角色下单个租约的 update，并将请求参数限制为 `sync=true`。例如：

```hcl
path "database/static-creds/mysql-reporting" { capabilities = ["read"] }
path "database/creds/mysql-reader" { capabilities = ["read"] }
path "sys/leases/revoke/database/creds/mysql-reader/+" {
  capabilities = ["update"]
  required_parameters = ["sync"]
  allowed_parameters = { "sync" = [true] }
}
```

不需要撤销的身份不应获该权限。撤销请求的 URL 路径含租约 ID，代理访问日志应对该段脱敏。不要添加全局租约或批量撤销权限，也不要将 Database 挂载伪装成 KV；不同引擎的挂载路径不可相同或互为父子。普通 service schema/call 不公开这三个 Database 操作。

独立客户端见 `@wener/client/vault`，完整 typed service 见 `@wener/common/service/vault`。客户端无隐式环境读取或本地文件依赖；嵌入宿主需显式传入授权端口，普通工具目录只公开元数据方法。
