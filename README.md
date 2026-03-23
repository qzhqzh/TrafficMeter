# TrafficMeter

一个可嵌入第三方网站的访问统计系统，提供：
1. 独立 Site ID 申请。
2. 可直接引用的 JS SDK。
3. 自动渲染访问可视化组件（iframe），支持 2D map 和 3D globe 两种主题。
4. 统一托管数据解析与统计。
5. 最近访问中展示 IP 与解析后的地理信息（国家/地区/城市）。

## 快速开始（Docker Compose 开发模式）

先创建环境变量文件（用于管理员登录）：

```bash
cp .env.example .env
```

按需修改 `.env` 中的管理员账号密码。

```bash
docker compose up --build
```

默认管理员账号密码（可在 `.env` 中修改）：
- 用户名：`admin`
- 密码：`change-me`

服务启动后：
- API: `http://localhost:3000`
- DB: `localhost:5432`

说明：开发模式保留热更新与快速调试能力，源码变更会实时生效。

## 生产部署（构建后运行 + Nginx 反向代理）

1. 配置生产环境变量（至少修改管理员密码和数据库密码）。
2. 使用生产编排文件启动：

```bash
docker compose -p trafficmeter-prod -f docker-compose.prod.yml up -d --build
```

3. 访问入口：
  - 应用入口（Nginx）：`http://localhost`（或你设置的 `HTTP_PORT`）

生产模式说明：
1. Node 服务使用 TypeScript 构建产物（`dist`）运行。
2. Nginx 对外暴露端口并反向代理到应用容器。
3. 保留 `docker-compose.yml` 作为开发调试模式，不冲突。
4. 通过 `-p trafficmeter-prod` 使用独立项目名，可与开发环境并行存在。

停止生产环境：

```bash
docker compose -p trafficmeter-prod -f docker-compose.prod.yml down
```

## 申请 Site ID

```bash
curl -X POST http://localhost:3000/api/sites \
  -H "Content-Type: application/json" \
  -d '{"name":"我的网站"}'
```

返回示例：

```json
{
  "siteId": "tm_abcd1234abcd1234",
  "embedScript": "http://localhost:3000/sdk.js?id=tm_abcd1234abcd1234",
  "widgetUrl": "http://localhost:3000/widget/tm_abcd1234abcd1234"
}
```

## 外部网站接入

将脚本加入页面：

```html
<script src="http://localhost:3000/sdk.js?id=tm_abcd1234abcd1234&theme=map" defer></script>
```

或使用 3D 地球主题：

```html
<script src="http://localhost:3000/sdk.js?id=tm_abcd1234abcd1234&theme=globe" defer></script>
```

精简组件（仅地球 + PV/UV 小字）：

```html
<script src="http://localhost:3000/sdk.js?id=tm_abcd1234abcd1234&theme=globe&variant=compact" defer></script>
```

SDK 会自动完成：
1. 上报当前页面访问。
2. 在脚本父容器插入统计可视化 iframe。

## 目标站点效果预览页

先申请 Site ID，然后访问：

`http://localhost:3000/demo/target-demo.html?id=你的siteId&theme=map`

该页面用于模拟第三方目标网站接入效果。

## 用户接入页

可直接使用接入页自动申请站点并生成嵌入代码：

`http://localhost:3000/demo/onboarding.html`

精简组件直链示例：

`http://localhost:3000/widget/tm_abcd1234abcd1234?theme=globe&variant=compact`

## 管理员页面

管理员管理入口：

`http://localhost:3000/admin`

鉴权说明：
1. 当前版本启用独立登录页鉴权（基于会话 Cookie）。
2. 未登录访问后台页面时会自动跳转到 `/admin/login`。
3. 账号密码来自环境变量：`ADMIN_USERNAME`、`ADMIN_PASSWORD`。
4. 鉴权仅作用于后台管理路径：`/admin`、`/admin/*`、`/api/admin/*`，不会影响 SDK、统计上报和公开组件访问。
5. 已登录后可访问 `/admin/logout` 退出登录。

当前支持：
1. 查看全部站点（名称、Site ID、PV、UV、最近访问时间、创建时间）。
2. 进入站点详情页，查看分页访问明细（IP、地理位置、Geo 来源、URL、Referrer、UA 等）。
3. 打开站点预览和组件链接。
4. 删除站点及其全部访问记录。

说明：如果未配置 `ADMIN_USERNAME` 与 `ADMIN_PASSWORD`，则不会启用管理员鉴权。生产环境建议务必配置。

## 数据存储与丢失风险

默认数据存储在 PostgreSQL 容器内，并通过 Docker volume 持久化：
1. 卷名：`db_data`
2. 挂载目录：`/var/lib/postgresql/data`

在以下场景下有数据丢失风险：
1. 手动删除 volume（例如执行 `docker compose down -v`）。
2. 主机磁盘损坏、误删数据目录。
3. 无备份情况下进行不可逆 SQL 操作。

建议至少做两件事：
1. 定期逻辑备份（`pg_dump`）。
2. 在生产环境把 PostgreSQL 放到独立持久化存储并启用监控告警。

## 统计接口

- `GET /api/sites/:siteId/stats?days=7`
  - `recent` 中包含 `ip`, `geoCountry`, `geoRegion`, `geoCity`

## 测试

```bash
docker compose run --rm app npm test
```

## 文档

- 项目计划书：`docs/project-plan.md`
- 样式指导：`docs/style-guide.md`
