# SQL Mixin 工具链

SQL 文件始终保留展开后的 DDL，PostgreSQL / Atlas 不需要任何模板运行时。修改公共语义编辑 `scripts/mixins.ts`，修改单表选择编辑 `--region include(...)` 参数，然后重新渲染并审查 SQL diff。

```sh
cd db
just list       # 列出 mixin、参数和 common fields
just render     # 默认递归 db/schemas/**/*.sql
just check      # 只读、严格比较受管区，漂移或非法标记退出非零
just test
just typecheck
just lint
```

`render` / `check` 可传多个 `.sql` 文件或目录。显式相对路径以调用时的工作目录为准，例如在仓库根执行 `just -f db/justfile check db/schemas/tables/kv.sql`。递归扫描跳过符号链接，直接传入符号链接目标报错；显式路径的父目录可按文件系统正常解析。工具使用 Bun TS ESM 与内置模块，不安装依赖、不读取数据库连接。

## Region 契约

```sql
create table example (
  --region include(id, prefix='ex', vendor)
  --endregion
  --region include(constraints, vendor)
  --endregion
);
```

- 参数支持 `key=value`、`flag`、`!flag`，位置值（如 `state, Active, Archived`）仅用于相应 mixin。逗号或空白分隔；带空白、逗号或括号的值用单/双引号。未知 mixin/参数、重复和非法值、未闭合或嵌套标记均报文件及行号。仅接受 SQL 注释协议，不解释 YAML 对象、TS/Proto 区块或任意 SQL 表达式。
- 未使用 `include(...)` 的普通 `--region unlisted` / `--endregion` 只做折叠，字节不变。普通 SQL 注释、嵌套块注释、PostgreSQL 默认 `standard_conforming_strings` 下的单引号（包括跨换行续接的 `E'...'`）、引号标识符及 dollar-quote（包括 Unicode tag）内的伪标记不参与渲染。保留所有锚点和手写区、各自换行；受管区统一按模板对齐。末尾逗号默认根据后续 SQL 是否关闭列清单确定，必要时显式 `comma=true/false`。
- 全部目标先解析/渲染到内存，任何语义/标记错误发生时不写入任何文件。真正写入只发生在 `render`，每个变动文件同目录原子替换；磁盘等 I/O 故障不保证跨文件事务。第二次渲染应零写入。

## Wode 本地默认值

- `id` 与 `constraints` 共用多租户默认 `DEFAULT_TID = true`。Wode 的 ID 默认是 `'<prefix>_' || public.gen_ulid()`；`tid` 默认 `not null default public.current_tenant_id() references public.tenant (tid)`，保留原 FK 的无级联删除行为。`uid` 用 `gen_random_uuid()`；`uid=v7` 需要 PostgreSQL 的 `uuidv7()`。
- 对单租户定义，在每个租户相关 region 显式 `!tid`（如 `include(id, prefix='ex', !tid, vendor)` 与 `include(constraints, !tid, vendor)`），不产生 `tid` 列、FK 或引用它的受管唯一约束。不会自动改写其他手写约束/索引；表作者必须保证这些引用正确。`constraints` 只生成显式选择的标准 `eid` / `vendor` / `entity` 唯一约束（由 PG 创建相应唯一索引）；业务唯一范围、查询索引、外键策略与触发器仍留给表。
- `id, timestamps` 为 Wode 经典表的可选组合，时间列位于 `id/uid` 与 `tid` 之间，以保留 `setting` / `kv` 的既有列序；普通 `id` 不强制增加审计列。扩展 JSONB 默认 `'{}'`；`raw` 仍可空。`order` 默认 `bigint` 与 `seq_display_order`，显式数值保留原十进制文本，整数按目标类型范围校验；也可给出安全的 `nextval('sequence_name')`。涉及 SQL 函数或领域 FK 的模板须在目标 schema 提供相应依赖（例如严格 `schedule` 所用 `check_timezone(text)`），不能只依靠渲染器验证其存在。
- `include(id, prefix='project', sid)` 可选生成 `sid bigint not null default public.next_entity_sid('project')`。`seq='TypeName'` 只在 `sid` 启用时覆盖默认的 prefix。计数按 `(tenant, type_name)` 分开：首次返回 `1` 并以 `type_name` 填充 `display_name`，后续递增且不改已登记的显示名。默认表达式使用 `current_tenant_id()`，与行是否有 `tid` 列无关；跨租户插入时须用 `next_entity_sid('TypeName', tid)` 显式取号。若表使用 `insert_entity_sid` 触发器按 `NEW.tid` 取号，须移除列默认值或显式传 `sid = NULL`，因为触发器只补 `NULL`。本次没有给任何既有表新增 `sid` 列。

`just check` 只验证模板与展开字节一致，不解析完整 DDL，也不能判断用户是否选择了正确的 prefix 或业务约束。接入既有表必须另外核对手写区、以真实 PostgreSQL 解析/对照列、默认值、约束和索引，并以迁移评审处理真正的 DDL 变更。本轮试点仅 `setting.sql` 和 `kv.sql`；没有执行任何数据库迁移。
