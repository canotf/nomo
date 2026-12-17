# NOMO Hub · 本地数据中台

把本地 HTTP / SQLite 服务装进 Electron 外壳，并内置 **Ant Design Pro** 管理后台，用来聚合本机所有 Chrome Profile / 浏览器店铺的 NOMO 插件数据。

## 目录

```
hub/
├─ main.js                 # Electron 外壳：单实例、托盘、启动动画、打开中台
├─ server.js               # 本地 HTTP API + SQLite (node:sqlite) + 静态资源
├─ splash.html / assets/   # 启动画面、图标
├─ web/                    # 前台管理后台（@umijs/max + antd + ProComponents）
│  ├─ .umirc.ts            # Ant Design Pro 路由与配置
│  ├─ src/pages/           # 总览 / 经营分析 / 店铺 / 消息 / 售后 / 评价 / 广告 / ERP / 任务 / 秒杀 / 飞书 / 设置
│  ├─ src/components/      # 通用 KPI、图表、状态、指令记录等
│  └─ dist/                # Ant Design Pro 构建产物（server.js 直接托管）
└─ package.json            # Electron 打包脚本
```

## 环境

- Node.js 22+（本机 22.14，使用内置 `node:sqlite`）
- Windows 10/11 x64
- 首次安装依赖 / 打包需要联网下载 Electron 与 npm 包

## 开发运行

```powershell
# 1. 安装依赖
cd hub
npm install
cd web
npm install

# 2. 构建前台（必须，server.js 会直接托管 web/dist）
cd ..
npm run build:web

# 3. 启动 Electron 中台
npm start
```

只调试前台（热更新）：先启动一次中台服务或在 `hub/web/.umirc.ts` 使用内置代理：

```powershell
npm run dev:web
```

浏览器访问 `http://127.0.0.1:17890/`（或 Umi 输出的本地地址）。
启动后会看到启动动画，随后打开独立的 Electron 桌面窗口；关闭窗口会隐藏到系统托盘继续运行，托盘图标在右下角（Win11 默认可能折叠在「^」里），托盘菜单也保留「在浏览器中打开」。

## 打包

```powershell
cd hub
npm run dist             # 构建 web + NSIS 安装包
npm run dist:portable    # 构建 web + 单文件便携版
```

`dist` / `dist:portable` 会自动先执行 `npm run build:web`，把 `web/dist` 打进 asar。
产物在 `hub/dist/`：

- `NomoHub-0.4.0-setup.exe`（NSIS 安装向导，安装时可选择安装目录；数据保存在 `<安装目录>\data`，不再默认写到 C 盘 `%APPDATA%`）
- `NomoHub-0.4.0-portable.exe`（免安装单文件绿色版，数据保存在便携 exe 同目录的 `data` 下）

### 便携版细节

- 每次启动解压到 `%TEMP%` 独立目录，退出自动清理；双击重复启动会被单实例锁拦住。
- `portable.splashImage` 在解压阶段显示静态启动画面，随后由 `splash.html` 动画接管。
- `unpackDirName: false` 避免重复双击时第二个解压进程删掉正在运行实例的文件。
- `useZip: true` 用 zip 替代 LZMA，启动更快。
- 开机自启通过 `PORTABLE_EXECUTABLE_FILE` 指回原始 exe。

## 扩展对接

`extension/manifest.json` 已包含 `http://127.0.0.1:17890/*` 权限；`extension/lib/hub.js` 负责 outbox 排队、批量上报与中台指令拉取；`extension/background-v10.js` 在聊天/售后/评价/看板/订单轮询后自动推送。

### 上报事件

| 事件 | 内容 |
| --- | --- |
| `shop.register` | 店铺名 / 区域 / 店铺码 / 广告账号 / BC / 版本 |
| `chat.snapshot` | 未读总数 + 买家明细（最多 50 条） |
| `returns.snapshot` | 商家/平台数量、新增未读、ID 列表 |
| `ratings.snapshot` | 待回复数量 + 评价明细（评分/内容/图片/订单金额） |
| `dashboard.snapshot` | 广告 / 余额 / 妙手订单 / 秒杀 / 任务 / 评价摘要 + 指标时序 |
| `orders.snapshot` | 今日/昨日 GMV、小时趋势、状态分布、取消分析、热卖商品 |
| `settings.snapshot` | 项目配置（不含 Webhook / App Secret 明文）与版本更新状态 |

中台没启动时事件留在 `chrome.storage.local` 的 `hubOutbox`（最多 300 条），`tts-hub` 每分钟重试补发；`tts-hub-snapshot` 每 10 分钟生成一次完整看板与订单快照。

### 指令下行

前台页面上的「刷新 / 标记已读 / 发送日报 / 测试消息 / 修改配置 / 打开平台页」都会写入 `commands` 队列；扩展每分钟从 `GET /api/commands/poll` 拉取并执行，再 `POST /api/commands/result` 回写结果。

| 指令 | 作用 |
| --- | --- |
| `refresh` | 立即拉取聊天、售后、评价、看板与订单快照 |
| `returns-ack` | 将当前店铺售后全部标记已读并同步中台 |
| `report-now` | 立即发送一次飞书日报 |
| `notify-test` / `ratings-test-card` | 飞书文本测试 / 评价卡片测试 |
| `check-update` | 立即检查 NOMO 扩展新版本 |
| `set-config` | 修改妙手增强开关、样品页快显、日报 Cron、更新选项、飞书配置、中台路由地址（`hubConfig`） |
| `open-url` | 在该店铺对应的浏览器 Profile 中打开指定平台页面（限制允许域名） |

## 多店铺管理规划

- **全局店铺上下文**：顶部栏固定「全部店铺 / 单店铺」选择器，保存在本机 localStorage；所有业务页（经营分析、消息、售后、评价、广告、ERP、任务、秒杀、飞书、设置）自动按当前范围过滤，详情页会同步该选择。
- **一屏判断优先级**：总览顶部 8 个 KPI，下方「店铺矩阵」每店一行展示全部关键指标，右侧「需要关注」按紧急/关注/提示汇总异常并可一键跳转到对应业务页并选中该店铺。
- **跨店明细聚合**：消息/评价/任务/秒杀按店铺 + 明细展开，支持排序、分页、筛选、导出 CSV。
- **单店深入**：店铺详情页聚合档案、广告、ERP、经营快照、任务秒杀、消息/售后/评价、配置与指令历史、事件流。
- **配置与操作闭环**：配置只同步非敏感摘要，修改通过指令队列回下发；飞书 Webhook / App Secret 不进入中台数据库。
- **数据准确性**：多币种经营分析提供币种选择；广告默认按 USD；金额展示不带入混合币种求和。
- **局域网互联**：中台默认监听 `0.0.0.0:17890`，`/api/health` 返回当前可用的局域网地址；在「插件设置 → 中台路由配置」或扩展设置页「本地中台路由」中可修改插件上报地址（默认 `http://127.0.0.1:17890`，同网段其他电脑可填 `http://中台IP:17890`）。
- **刷新节流**：插件上报数据通过 SSE `/api/stream` 通知前台；同一分钟内的多次上报合并为一次刷新（最多每分钟刷新一次），指令和提醒已读等主动操作仍立即刷新。

## 中台 API

| 路径 | 说明 |
| --- | --- |
| `GET /api/health` | 中台版本、端口、数据目录、店铺/事件/指标数量 |
| `GET /api/overview` | 全局 KPI、待处理提醒、店铺摘要 |
| `GET /api/shops` | 店铺列表 + 最新指标 + 最新快照 |
| `GET /api/shops/:key` | 店铺详情、事件、指令历史 |
| `GET /api/events` | 原始上报事件流（支持 `shopKey` / `type` / `limit`） |
| `GET /api/trends` | 指标时序聚合（`names` / `shopKey` / `from` / `to` / `bucketMs`） |
| `GET /api/metrics` | 单店单指标时序 |
| `POST /api/ingest` | 扩展事件批量上报（幂等键 `events[].id`） |
| `GET /api/commands` / `POST /api/commands` | 指令历史 / 创建指令 |
| `GET /api/commands/poll` | 扩展拉取待执行指令（标记 delivered） |
| `POST /api/commands/result` | 扩展回写执行结果 |

鉴权：默认关闭；设置环境变量 `NOMO_HUB_TOKEN=xxx` 后 `POST /api/ingest` 需带 `x-nomo-token`。服务只监听 `127.0.0.1` 并校验 `Host` 头防 DNS rebinding。

## 数据与日志

- 安装版数据目录：`<安装目录>\data`（数据库 `data\hub.db`，WAL 模式；自动迁移新增字段/指令表）
- 便携版数据目录：`<便携 exe 所在目录>\data`
- 开发模式数据目录：`hub\data`；也可用环境变量 `NOMO_HUB_DATA_DIR` 指定
- 日志：`<数据目录>\logs\hub.log`（超过 2MB 轮转为 `.1`）
- 旧版 `%APPDATA%\NOMO Hub` 中有数据库且新目录还没有时，首次启动会自动复制一份到新目录（旧目录保留）
- 托盘菜单「打开数据目录 / 打开日志」可直接定位

## 常见问题

- **SmartScreen 提示「Windows 已保护你的电脑」**：exe 未签名，内部使用点「更多信息 → 仍要运行」。
- **Win11 看不到托盘图标**：默认折叠，点任务栏右下角「^」把 NOMO 拖到常显区。
- **端口被占用**：先确认是不是另一个中台实例；如果被其他程序占用 17890，可设 `NOMO_HUB_PORT` 换端口，同时改扩展里的地址。
- **前台打不开 / 空白**：确认已执行 `npm run build:web` 生成 `hub/web/dist/index.html`。
- **开机自启在开发模式不可用**：托盘里的「开机自启」只在打包后可用。
