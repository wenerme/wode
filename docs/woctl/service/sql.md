# SQL

SQL 服务提供只读查询、显式确认执行和表结构发现。`sqlite`、`postgres`、`postgresql`、`pg`、`mysql` 是 `sql` provider 的别名。`clickhouse` 是独立 provider，共用 SQL 能力、五个服务方法和 `woctl sql` 命令。

Service 是公共能力入口，CLI 是其命令视图。`woctl service type sql --typescript` 显示五个服务方法的输入与结果类型；`service schema <name> --json` 提供对应工具的 inputSchema/outputSchema。类型与 schema 发现不创建 driver、不读取凭据。

## 配置与选择

离线查询示例 `woctl.yaml`：

```yaml
version: 1
currentContext: local
services:
  - name: scratch
    type: sqlite
    readOnly: true
    options:
      filename: ':memory:'
defaults:
  services:
    sql: scratch
```

PostgreSQL 条目模板（占位 URL，不会自动读取环境变量）：

```yaml
services:
  - name: reporting
    type: postgres
    readOnly: true
    baseUrl: postgresql://example.test:5432/docs
    options:
      ssl: true
      timeoutMs: 30000
      connectTimeoutMs: 10000
      maxRowLimit: 10000
defaults:
  services:
    sql: reporting
```

这是完整 native 层的 `services/defaults` 部分，可放基础或 context 文件。只有 `type: sql` 可以用 `options.dialect` 选择后端；`pg`、`postgresql`、`sqlite`、`mysql` 等指向固定后端，冲突的 `dialect` 会被拒绝。用 `type: sql` 时，filename 或 file:/sqlite: URL 可推断 SQLite，其他情况默认 PostgreSQL。MySQL 需要设置 `type: mysql` 或 `options.dialect: mysql`。SQLite 没有 filename 或 URL 时使用 `:memory:`。

MySQL 与 ClickHouse 示例（占位地址，凭据通过 `${env.NAME}` 引用）：

```yaml
services:
  - name: inventory
    type: mysql
    baseUrl: mysql://mysql.example.test:3306/inventory
    readOnly: true
    options:
      username: report_reader
      password: '${env.MYSQL_REPORT_PASSWORD}'
      ssl: true
  - name: analytics
    type: clickhouse
    baseUrl: https://clickhouse.example.test:8443
    readOnly: true
    options:
      database: analytics
      username: report_reader
      password: '${env.CLICKHOUSE_REPORT_PASSWORD}'
      maxRowLimit: 500
```

MySQL 用 `mysql2`；`options.database/username/password` 优先于 URL 内对应值，`ssl: true` 开启证书和主机名校验。ClickHouse 用 `@clickhouse/client`，必须指定 `type: clickhouse`，只接受 HTTP(S) endpoint，用户名与密码放在 options；默认用户和数据库均为 `default`。建议使用 HTTPS 和只读账号。两者均不接受 URL 查询串或 fragment，也不能通过 `options.dialect` 将专用类型切换到其他后端。

timeoutMs、connectTimeoutMs 为 1..3600000 的整数，默认分别 30000/10000；SQLite 的 connectTimeoutMs 用作 busy timeout，ClickHouse 只使用 timeoutMs。maxRowLimit 为正整数，默认 10000。query/list 默认 limit 为 `min(100, maxRowLimit)`、offset 为 0。MySQL 和 ClickHouse 会在 SELECT/WITH 外层加分页，列详情也最多返回 maxRowLimit 项。该限制不是扫描行数或内存预算。命令不跨进程共享内存数据库，每次 CLI 调用都会建立并关闭自己的连接。

```sh
woctl --config ./woctl.yaml sql --help
woctl --config ./woctl.yaml sql --list-services --json
woctl --config ./woctl.yaml sql query 'SELECT 1 AS value' --service scratch --json
woctl --config ./woctl.yaml service default set sql scratch
```

多个 SQL 服务且无有效默认值会报歧义；`--service` 优先于默认值，`-c dev` 切换整套候选集合。细节见 [配置](../configuration.md)。`--list-services` 只接受在 `sql` 根执行，不与 query 合用。

`--provider mysql|pg|sqlite|clickhouse` 可以按实际后端过滤。若 `type: sql` 的 URL 来自环境且未声明方言，请指定 `--service`，或补上 `options.dialect`，避免在不知道目标后端时猜测。

`woctl svc type mysql`、`woctl svc type pg` 会显示该后端自己的选项；`svc type sql` 则描述通用 SQL provider 支持的三种后端。`svc default set mysql <name>` 也要求实例实际使用 MySQL，不接受 PostgreSQL 或 SQLite。自定义宿主可为没有 URL、文件名和方言的 `type: sql` 选择 driver；这种配置不匹配具体后端过滤，且 `exec` 需要双确认。

## 实际命令树

```text
sql
  query / q <statement...>         --params --var --limit --offset
  exec <statement...>              --params --var --limit --offset --yes [--confirm-high-risk]
  explain <statement...>           --params --var --limit --offset
  ping
  list                            --schema --search --limit --offset
  table list / ls                 --schema --search --limit --offset
  table info / describe / desc <table>
                                  --schema --search --limit --offset
```

`sql list` 是平铺的表列表入口，没有 `ls` 别名；`table info` 虽声明共享 table 选项，实际详情只使用 table 与 schema，不做 search/分页。`exec` 虽解析共享 limit/offset，但执行只传 statement/params，不对写入进行分页。`explain` 只接受只读语句，自动加 EXPLAIN 前缀。

```sh
woctl sql ping --service scratch --json
woctl sql query 'SELECT 42 AS answer' --service scratch --output table
woctl sql explain 'SELECT 42 AS answer' --service scratch --json
woctl sql table ls --service scratch --schema main --limit 20 --json
woctl sql table info sample --service scratch --schema main --json
```

最后一条要求数据库已有 sample 表；内存示例没有该表。可以使用 `schema.table`，也可通过 `--schema` 覆盖 schema。

## 文件与绑定参数

超出 JavaScript 安全整数范围的参数（包括数组中的值）必须写成十进制字符串，例如 ClickHouse 的 UInt64 参数用 `--params '["9007199254740993"]'`，不能传同样的 JSON 数字。

SQLite 和 MySQL 用 `?`，PostgreSQL 用 `$1`、`$2`。ClickHouse 使用 `{p0:UInt64}`、`{p1:String}` 等从 0 开始的带类型参数；`--var` 的位置仍从 1 开始。支持整数、浮点、Bool、String、Date、Date32、DateTime、UUID、IP 及一层 Array 或 Nullable，暂不支持任意嵌套类型和 Identifier。参数作为值绑定，不把变量插进 SQL 文本，也不绑定表名或关键字。ClickHouse 客户端可能通过 HTTP 查询参数发送绑定值，不要把敏感数据写入代理访问日志。

```sh
woctl sql query 'SELECT ? AS value' --params '["hello"]' --service scratch --json
woctl sql query 'SELECT ? AS value' --var '1="hello"' --service scratch --json
woctl sql query 'SELECT $1 AS value' --params '["hello"]' --service reporting --json
woctl sql query 'SELECT ? AS value' --params '[42]' --service inventory --json
woctl sql query 'SELECT {p0:UInt64} AS value' --params '[42]' --service analytics --json
woctl sql explain 'SELECT {p0:String} AS value' --var '1=hello' --service analytics
woctl sql query @query.sql --params @params.json --service scratch --json
printf 'SELECT 1 AS value' | woctl sql query - --service scratch --json
```

`query.sql` 内容：

```sql
SELECT ? AS value
```

`params.json` 内容：

```json
["hello"]
```

也可以准备 `query.json`：

```json
{"statement":"SELECT ? AS value","params":["from file"],"limit":10,"offset":0}
```

```sh
woctl sql query @query.json --var '1="override"' --limit 1 --service scratch --json
```

`.yaml/.yml` 接受同样对象；`query` 可作为 `statement` 的别名。`.sql` 和 stdin 是纯 SQL，不解析 JSON envelope。SQL 文件、参数文件和 SQL 文本受 1 MiB 限制。优先级：文件 params → `--params` 整体替换 → 每个 `--var` 覆盖指定位置；缺失位置补 null。var 值先 JSON.parse，失败则字符串；`--limit/--offset` 覆盖文件值。limit 必须为正安全整数且不超过 maxRowLimit，offset 为非负安全整数。

## 自有临时库写入流程

以下只在自己新建的临时目录内执行。创建 `woctl.yaml`：

```yaml
services:
  - name: scratch
    type: sqlite
    readOnly: false
    options:
      filename: ./scratch.sqlite
defaults:
  services:
    sql: scratch
```

filename 为相对当前工作目录的路径，不相对配置目录。不要把该示例指向已有数据库。

```sh
woctl --config ./woctl.yaml sql exec 'CREATE TABLE sample (id INTEGER PRIMARY KEY, value TEXT)' --service scratch --yes --json
woctl --config ./woctl.yaml sql exec 'INSERT INTO sample (value) VALUES (?)' --params '["example"]' --service scratch --yes --json
woctl --config ./woctl.yaml sql query 'SELECT id, value FROM sample' --service scratch --json > rows.json
woctl --config ./woctl.yaml sql table info sample --service scratch --json
```

完成后清理自己创建的临时目录和库。SQLite 和 PostgreSQL 的 `exec` 要求 `readOnly: false` 与 `--yes`。**MySQL 和 ClickHouse 的 `exec` 还必须加 `--confirm-high-risk`**，即使通过 `type: sql` 选择 MySQL 也一样。`sql exec` 和 `svc call <name> exec` 都要遵守这些确认要求。

`query` 即使选择可写服务也拒绝写 SQL。SQLite 子进程和 PostgreSQL 只读事务保留原约束；MySQL 在 `START TRANSACTION READ ONLY` 内使用预处理语句，ClickHouse 发送 `readonly=1` 并限制为单条语句。只读检查保守限制函数、标识符和语法，不接受任意 ClickHouse 表函数或查询内 SETTINGS/FORMAT。取消或超时会丢弃当前 MySQL 连接或中止 ClickHouse HTTP 请求，不保证服务端已执行的写入回滚。

通用工具入口为 `ping/query/exec/listObject/describeObject`，可通过 `service schema scratch` 核对。`service call scratch exec --input ... --yes` 同样要求 writable 和显式确认；领域命令还提供 SQL 文件、参数绑定与专用输出流程。

## 输出、错误与宿主

query/exec/explain 的 JSON 结果包含 columns、rows 等执行信息；table list 返回对象列表，table info 返回 object/children。表格模式使用专用列投影。完整结果用 `--json`，CSV/字段投影见 [命令约定](../patterns.md)。

参数、只读和选择错误多为退出 2；driver 创建/SQL 执行等普通异常通常退出 1；取消异常为 130，详见 [退出码](../patterns.md#错误与退出码)。错误会泛化，未必包含数据库原始错误文本。

Native 注入本地 SQL driver；Web 默认没有 driver，需宿主显式注入可用适配器或远程 runtime。远程 SQL 协议按 query/exec 等工具传输，服务端负责 SQL 方言与授权。`explain` 在客户端预检支持的方言；当 tool client 的 dialect 是 `remote`，由服务端 `query` 按实际 driver 再检查。

## 证据

定义在 `packages/wener-common/src/service/sql/cli/SQLCliDefinition.ts`，文件准备在同目录 `prepareStatement.ts`。离线合同见 `SQLCliDefinition.test.ts`、`sql/contract.test.ts`；真实 SQLite driver 用例和 mock PostgreSQL pool 在 `apps/woctl/src/native/sql.test.ts`，应用临时文件库链路在 `apps/woctl/src/sql.integration.test.ts`。`apps/woctl/src/native/sql-database.test.ts` 使用 MySQL 注入池与 ClickHouse 回环 HTTP fixture，不依赖外部数据库。最终运行状态统一见 [覆盖表](../coverage.md)。
