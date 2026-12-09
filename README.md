# 脚本拦截看板

登记跨域脚本拦截规则，核对启用前后的请求过滤及安全风险处置。

界面使用 Vue 3 + Vite + TypeScript。业务数据由
`frontend/src/data/` 下的本地数据层提供：首次打开用示例数据播种，之后的登记、筛选与状态流转
结果都持久化在浏览器 `localStorage` 里，刷新或重开浏览器都还在。dev server 已关掉自动打开页面，
启动后按终端打印的地址手工打开。

## 目录结构

```text
.
├── frontend/                 Vue 3 + Vite + TypeScript 前端（唯一运行单元）
│   ├── src/views/WorkbenchView.vue|tsx  全部模块共享工作台
│   ├── src/domain/           每个模块独立数据计算与状态逻辑
│   ├── src/api/local-service.ts   本地数据服务：列表、筛选、动作流转、导出
│   ├── src/data/             模块元数据 / 示例数据 / localStorage 持久化
│   ├── bulletin-engine.mjs   公告公开投影：编辑区剔除 / 公开字数 / 可省略段
│   ├── bulletin-store.mjs    公告办件落盘：原稿、发布结果、当班上限、前台采用
│   ├── desk.html|js          现场简报编辑台
│   ├── bulletin.html|js      公告栏（访客视图）
│   ├── frontdesk.html|js     前台现场指引
│   ├── review.html|js        接班核对（交接链接，另一个浏览器）
│   └── vite.config.ts        dev server 配置（open: false，无 /api 代理）
├── .gitignore
└── docker-compose.yml
```

## 启动

```bash
cd frontend
npm ci
npm run dev
```

前端默认监听 `http://127.0.0.1:5173/`，dev server 不会自动打开浏览器，需要自己访问。
现场简报相关页面：`/desk.html`、`/bulletin.html`、`/frontdesk.html`、`/review.html`。

生产构建：

```bash
cd frontend
npm run build
```

## 业务模块

| 模块 | 目录 | 业务对象 | 主要字段 |
| --- | --- | --- | --- |
| 拦截规则 | `filtr` | 拦截规则 | 规则名称、匹配模式、生效范围 |
| 跨域白名单 | `domain` | 跨域白名单 | 域名、通配范围、协议限制 |
| 脚本标签 | `script` | 脚本标签 | 标签来源、脚本摘要、哈希校验 |
| CSP策略 | `csp` | CSP策略 | 策略名称、允许来源、报告端点 |
| 违规事件 | `violation` | 违规事件 | 受侵资源、违规类型、发生时刻 |
| 注入检测 | `inject` | 注入检测 | 检测规则、目标元素、检测时刻 |
| 沙箱隔离 | `sandbox` | 沙箱隔离 | 隔离标识、宿主页面、隔离等级 |
| 内嵌框架 | `iframe` | 内嵌框架 | 框架来源、权限声明、嵌套深度 |
| Cookie策略 | `cookie` | Cookie策略 | 站点范围、跨站行为、安全标记 |
| 重定向链 | `redirect` | 重定向链 | 起始URL、跳转次数、最终目标 |
| 表单提交 | `form` | 表单提交 | 表单编号、提交目标、字段加密 |
| 存储审计 | `storage` | 存储审计 | 存储类型、键名列表、数据体积 |
| Worker审查 | `worker` | Worker审查 | Worker脚本、消息端口、终止条件 |
| eval追踪 | `eval` | eval追踪 | 调用来源、参数预览、异常处理 |
| 导航策略 | `nav` | 导航策略 | 目标URL、打开方式、来源验证 |
| 协议检查 | `protoc` | 协议检查 | 请求URL、协议版本、证书链 |
| 资源哈希 | `hash` | 资源哈希 | 资源路径、算法名称、哈希数值 |
| 污点汇集 | `sink` | 污点汇集 | 汇点路径、来源分支、流经标记 |

## 约定

- 所有模块共享 `frontend/src/views/WorkbenchView.vue|tsx`，读写统一走
  `frontend/src/api/local-service.ts`。
- 字段、状态、动作与流转目标集中在 `frontend/src/data/modules.ts`；示例数据在
  `frontend/src/data/seed.ts`。
- 状态流转由 `local-service.ts` 统一落盘，模块级字段校验和动作规则在
  `frontend/src/domain/<模块>.ts`，共享页面不写业务判断。
- 想回到初始数据：清掉浏览器里 `script-guard-desk:entries` 这一项，或调用 `resetModule(模块)`。

## 现场简报与公告公开字数

`desk.html`（编辑台）、`bulletin.html`（公告栏）、`frontdesk.html`（前台指引）、
`review.html`（接班核对）共用同一份公告办件，数据在 `localStorage` 的
`field-bulletin:*` 键下；跨浏览器核对用编辑台生成的交接链接（`#case=` 交接包）。

公开字数规则：

- 只统计已获准的正文，允许的排版为 `<p>`、`<em>`、`<strong>`、`<br>`；
- 标注为编辑区的配图说明（`<figcaption data-editor-only>`、`data-editor-only`、
  `editor-caption`、`data-role="caption"` 等）整段剔除：不占公开字数，也不进入公告响应；
- 正式发布与访客投影都按**当班已经生效**的上限 `field-bulletin:limit` 计算；
- 超出上限时只整段省略明确标为可单独省略的段落（`<p data-optional>` 等），
  绝不截断已获准正文；没有可省略的段落则拒绝发布；
- 已发布正文在当前上限下超限时，公告栏与前台转为阻断态，不展示超限正文；
- 发布结果保留编辑原稿全文与历史发布，供核对。
