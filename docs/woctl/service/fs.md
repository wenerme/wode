# 文件和 WebDAV

`woctl fs` 访问本地目录、S3 兼容存储和 WebDAV。统一使用 `type: fs`，由 `options.url` 选择后端：

| 后端 | `options.url` |
| --- | --- |
| 本地 | `file:///path/to/files` 或普通路径 |
| S3 兼容 | `s3://storage.example.test/bucket/prefix`（HTTPS）；明文用 `s3+http://` |
| WebDAV | `webdavs://dav.example.test/files/`（HTTPS，推荐），也接受 `https://`；只有明确需要明文时用 `webdav://` 或 `http://` |

WebDAV 示例：

```yaml
services:
  - name: files
    type: fs
    options:
      url: webdavs://dav.example.test/files/
      username: '${env.DAV_USERNAME}'
      password: '${env.DAV_PASSWORD}'
```

URL 应指向服务器允许 `PROPFIND` 的集合。用 Bearer token 时只设 `token: '${env.DAV_TOKEN}'`，不要同时设置用户名和密码。WebDAV 不携带浏览器 Cookie 等环境凭据，只使用显式配置的认证。

也可写 `url: 'https://${env.DAV_USERNAME}:${env.DAV_PASSWORD}@dav.example.test/files/'`。URL 模板会将账号和密码作为组件编码；推荐上例的独立字段。完整语法见[环境变量引用](../configuration.md#环境变量引用)。

`type: webdav` 和 `type: dav` 是只接受 WebDAV URL 的 `fs` 别名。`--provider webdav`／`--provider dav` 按实际后端筛选，也匹配 `type: fs` 配 WebDAV URL 的服务。若通用 `type: fs` 的 URL 整体引用环境变量，离线发现不会读取环境来猜后端；用 `--service <name>` 显式选择，或用 WebDAV 别名固定后端。别名连接时仍会校验环境变量指向 WebDAV。`type: s3` 的专用对象操作不受影响。

```sh
woctl svc type fs
woctl fs --list-services --provider webdav
woctl fs list / --service files --json
woctl fs read /report.txt --service files
```

写操作要求 `readOnly: false` 和 `--yes`；替换已有文件还要根据命令明确设置 `--overwrite`。本地路径需要宿主提供文件系统；WebDAV 走宿主 `fetch`，浏览器直连受 CORS 和服务器权限约束。
