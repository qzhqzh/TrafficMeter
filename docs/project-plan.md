# TrafficMeter 项目计划书

## 1. 项目目标
构建一个类似 RevolverMaps 的网站访问统计平台，允许第三方网站通过独立 JS 引用快速接入访问统计，并展示可视化访问数据组件。

## 2. 范围定义
### 2.1 本期范围（MVP）
1. 网站注册与独立 Site ID 申请。
2. 提供可嵌入 JS SDK（按 Site ID 使用）。
3. 接收访问事件并完成服务端解析与存储。
4. 提供可嵌入可视化组件（iframe 方式）。
5. 提供基础统计接口（PV、UV、来源页面 TopN、最近访问记录）。
6. 核心功能与边界场景单元测试。
7. 基于 Docker Compose 的开发与部署。

### 2.2 非本期范围
1. 实时 WebSocket 推送。
2. 高级反作弊（设备指纹、行为模型）。
3. 多租户计费与套餐。
4. 超大规模分布式部署（本期以单机容器化可扩展设计为主）。

## 3. 架构与职责边界决策
### 3.1 数据解析放哪边
结论：**由 TrafficMeter 项目（服务端）统一解析为主**，用户仅负责接入 JS。

原因：
1. 统一口径，避免各站点自定义解析导致统计不一致。
2. 升级方便，解析策略可集中演进（UA/IP 规则、去重策略）。
3. 低接入成本，外部网站只需一段脚本。
4. 安全可控，服务端可做频控与防伪造策略。

用户可选扩展：允许用户在 SDK 初始化时传入自定义字段（如业务页面分类），但核心解析仍由平台完成。

### 3.2 数据统计由谁管理
结论：**由 TrafficMeter 项目统一托管统计数据**。

原因：
1. 托管模式最符合“开箱即用”的产品目标。
2. 可直接提供统一可视化组件与 API。
3. 降低用户维护数据库和统计逻辑的负担。

补充：后续可增加“数据导出/回传”能力，满足用户自建 BI 场景。

### 3.3 事件上报模型
- `track/pageview`：页面访问事件。
- 字段：siteId、url、referrer、title、timezone、screen、language、clientTs。
- 服务端补充：serverTs、ipHash、ua、geo（后续增强）。

### 3.4 身份与安全
- Site ID 作为公开标识（可暴露）。
- 预留写入密钥（Write Key）机制，用于未来强化签名校验。
- 基础防护：来源校验、速率限制、IP 哈希脱敏、CORS 白名单。

## 4. 技术方案
- 后端：Node.js + Express + PostgreSQL
- 前端可视化组件：服务端渲染 HTML widget（iframe），支持 `map` 与 `globe` 双主题
- SDK：原生 JavaScript（IIFE，零依赖）
- 测试：Vitest + Supertest
- 部署：Docker Compose

## 5. 数据模型（MVP）
1. `sites`
   - id (uuid)
   - name (text)
   - site_id (varchar, unique)
   - created_at (timestamp)
2. `visits`
   - id (bigserial)
   - site_id (varchar, index)
   - url (text)
   - referrer (text)
   - title (text)
   - ip_hash (varchar)
   - user_agent (text)
   - language (varchar)
   - screen (varchar)
   - timezone (varchar)
   - client_ts (timestamp)
   - server_ts (timestamp)

## 6. 里程碑
1. M1：项目骨架 + Docker Compose + 数据库初始化。
2. M2：站点注册 API + 事件接收 API。
3. M3：可嵌入 SDK + 可视化组件。
4. M4：测试覆盖核心与边界场景。
5. M5：文档收敛与交付。

## 7. 测试策略
1. 核心功能：site 注册、pageview 入库、聚合统计正确性。
2. 边界场景：缺失参数、非法 siteId、超长 URL、空 referrer。
3. 运行方式：本地/容器内统一执行 `npm test`。

## 8. 运维与可观测
1. 健康检查端点：`/health`。
2. 容器日志标准输出。
3. 后续可接 Prometheus/Grafana。

## 9. 风险与应对
1. 伪造流量风险：增加签名校验和速率限制。
2. 隐私合规风险：默认仅存 IP 哈希，不存明文 IP。
3. 跨域兼容风险：SDK 上报优先 `sendBeacon`，回退 `fetch`。

## 10. 变更记录
- v0.7.0 (2026-03-18): 新增精简组件变体 `variant=compact`，仅展示地球球体与 PV/UV 摘要；接入页新增 compact 脚本和 iframe 代码生成。
- v0.6.0 (2026-03-18): 新增用户接入页 `/demo/onboarding.html`，支持自动创建站点、生成 map/globe 脚本与 iframe 嵌入代码并一键复制。
- v0.5.0 (2026-03-18): 新增访问记录中的 IP 与解析结果展示，服务端增加 IP Geo 解析流程与入库字段；2D 主题改为真实经纬度纹理底图投影。
- v0.4.0 (2026-03-18): 新增双主题可视化能力，支持 `theme=map` 和 `theme=globe`，并将主题参数贯通到 SDK、widget 与目标站点演示页。
- v0.3.1 (2026-03-18): 修复地图灰屏问题，移除外部瓦片依赖，改为内置 SVG 世界底图渲染方案。
- v0.3.0 (2026-03-18): 将可视化组件升级为地图主视图（Leaflet），新增基于时区聚合的地理点统计与目标站点演示页面 `/demo/target-demo.html`。
- v0.2.0 (2026-03-18): 完成 MVP 首版落地：Docker Compose、站点注册 API、事件上报 API、统计 API、可嵌入 SDK、可视化 widget、核心与边界单元测试。
- v0.1.0 (2026-03-18): 初始化计划书，完成架构决策与 MVP 范围定义。

## 11. 当前实现状态（v0.7.0）
1. 已完成：`/api/sites` 站点创建与 Site ID 生成。
2. 已完成：`/sdk.js?id=...` 外部站点可直接引用。
3. 已完成：`/api/track/pageview` 服务端统一解析与入库。
4. 已完成：`/api/sites/:siteId/stats` 聚合统计查询（含 `geoPoints`）。
5. 已完成：`/widget/:siteId?theme=map|globe` 双主题 iframe 可视化组件。
6. 已完成：单元测试覆盖核心流程和边界输入。
7. 已完成：`/sdk.js?id=...&theme=map|globe` 主题透传。
8. 已完成：`/demo/target-demo.html` 目标站点效果模拟页面支持主题切换。
9. 已完成：最近访问记录展示 `IP` 和解析后的地理信息。
10. 已完成：用户接入页可自动生成接入代码（script/iframe）。
11. 已完成：精简组件模式（compact）用于前台轻量展示。
12. 待下一期：签名鉴权、反作弊增强、更高精度 GeoIP（离线库）、数据导出。
