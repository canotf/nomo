<p align="center">
  <img src="docs/assets/banner.svg" alt="NOMO — TikTok Shop 店铺运营工作台" />
</p>

<p align="center">
  <img src="https://img.shields.io/badge/Chrome-MV3-fe2c55?style=flat-square&logo=googlechrome&logoColor=white" alt="Chrome MV3" />
  <img src="https://img.shields.io/badge/version-0.18.0-111827?style=flat-square" alt="version" />
  <img src="https://img.shields.io/badge/backend-none-0ea5e9?style=flat-square" alt="no backend" />
  <img src="https://img.shields.io/badge/Feishu-Bot-3370ff?style=flat-square" alt="Feishu" />
  <img src="https://img.shields.io/badge/license-MIT-2fbf71?style=flat-square" alt="MIT" />
</p>

<p align="center">
  面向 TikTok Shop 跨境卖家的浏览器运营工作台。<br/>
  客户消息 · 广告 · 售后 · 评价 · 店铺任务 · 妙手 ERP · 飞书提醒，一屏掌握。
</p>

---

## 为什么是 NOMO

TikTok Shop 卖家每天要在 **卖家后台、广告后台、妙手 ERP、飞书** 之间来回切换：看未读消息、盯广告 ROI、处理售后、回复评价、打印面单、做平台任务……信息分散，容易漏。

NOMO 把这些动作收进一个 Chrome 扩展里：

- **一个浏览器 = 一个店铺**，登录哪个店铺就自动识别哪个，不写死店铺。
- **没有中间服务器**，扩展直接用当前浏览器的登录态请求平台接口，Cookie 不离开本机。
- **该提醒的主动推送**，客户消息、售后、未回复评价、整点日报都能发到飞书。
- **该省事的直接增强**，面单自动标注、批量申请运单号、达人数据快显、任务一键完成。

> 不是又一个大而全的 ERP，而是一个贴合日常动作的「运营副驾」。

<p align="center">
  <a href="https://gdpyy.gitee.io/nomo">官网</a> ·
  <a href="#为什么是-nomo">为什么</a> ·
  <a href="#界面预览">界面</a> ·
  <a href="#功能总览">功能</a> ·
  <a href="#架构">架构</a> ·
  <a href="#快速开始">快速开始</a> ·
  <a href="#配置说明">配置</a> ·
  <a href="#数据来源">数据来源</a> ·
  <a href="#项目结构">项目结构</a> ·
  <a href="#隐私与安全">隐私</a> ·
  <a href="CHANGELOG.md">更新日志</a> ·
  <a href="docs/privacy.md">隐私政策</a> ·
  <a href="#license">License</a>
</p>

---

## 界面预览

<p align="center">
  <img src="docs/assets/showcase.png" width="980" alt="店铺数据面板、飞书评价卡片与妙手面单自动标注" />
</p>

<p align="center">
  <sub>店铺数据面板 · 飞书评价卡片 · 妙手面单自动标注</sub>
</p>

---

## 功能总览

| 模块 | 能力 |
| --- | --- |
| 📊 **店铺面板** | 客户消息、售后、今日广告、秒杀倒计时、未回复评价、妙手订单、余额、店铺任务 |
| 🔔 **飞书通知** | 未读消息提醒、售后新增、评价交互卡片、可视化 Cron 日报 |
| 🧾 **妙手 ERP** | 面单智能标注、全部申请运单号、移入待打单、订单 ID 快捷搜索、登录态保障 |
| 🎯 **卖家后台** | 任务一键完成、返回顶部、达人二维码固定 |
| 🤝 **达人样品页** | 排序平铺、点击展开达人数据、骨架屏、指标可视化、站内看视频、扫码进主页 |
| 🛍 **商品详情页** | 主图图库覆盖层：缩略图、左右切换、自动回到第一张 |
| 🏪 **店铺识别** | 自动识别 seller_id / 店铺名 / 区域 / 广告账号 / BC，多浏览器互不干扰 |
| 🚀 **版本更新** | 每 6 小时检查发行版；新版本通过浏览器通知、扩展标题、弹窗横幅和可选飞书提醒 |

---

## 功能详解

### 📊 店铺数据面板

扩展弹窗与侧边栏使用同一套面板，深色 / 浅色主题可切换。

| 卡片 | 说明 |
| --- | --- |
| **客户消息** | 未读总数 + 每个买家的未读数；有新消息时播放提示音，扩展图标显示角标 |
| **售后** | 「待商家处理 / 待客户处理」两栏数量、新增数量、全部已读、一键打开售后列表 |
| **今日广告** | 花费 / 订单 / 收入 / ROI；按曼谷时区取「今天」，优先走卖家后台代理，无需登录广告后台 |
| **秒杀倒计时** | 进行中的闪购活动，秒级倒计时；24 小时内标红 |
| **商品评价** | 未回复总数 + 最近 3 条；没有未回复评价时整块隐藏 |
| **妙手订单** | 待打单 / 待发货 / 交运 / 已发货 四个状态的数量 |
| **余额 / 预算** | 广告账户可用余额；自助店走卖家后台代理，代理商账号走 Ads 接口 |
| **店铺任务** | 已完成待领取的任务置顶，其余进行中的任务按剩余时间升序，显示进度与奖励 |
| **飞书通知** | Webhook 配置、发送测试、立即发一次日报 |

面板数据采用「缓存快照 + 后台刷新」，打开即显示上次结果，不闪白。

<details>
<summary><b>展开：数据刷新与展示细节</b></summary>

- 客户消息、售后、评价、任务、广告、余额由 Service Worker 聚合为 `snapshot` 写入 `chrome.storage.local`。
- 弹窗打开时先渲染缓存，再拉取最新数据；停留期间每 60 秒自动刷新。
- 弹窗通过 `withSig()` 做签名比对，数据没变化就不重绘，避免闪烁。
- 妙手订单只有登录了 ERP 的浏览器才能取到；取不到时显示「未登录妙手 ERP」。
- 广告数据读取失败时会给出明确提示（如「先打开一次广告后台」），不会显示 0 误导判断。

</details>

---

### 🔔 飞书通知

每个浏览器单独配置一个飞书机器人 Webhook，互不影响。未配置时不会发送任何消息。

| 事件 | 频率 | 内容 |
| --- | --- | --- |
| **客户消息增加** | 每 1 分钟 | `几个人发来几条未读`，附前 10 个买家与条数 |
| **售后增加** | 每 3 分钟 | 待商家处理 / 待客户处理数量与新增数量 |
| **未回复评价** | 每 5 分钟 | 每条新评价发一张交互卡片（单轮最多 3 条；首次只记录，不推送） |
| **定时日报** | 按 Cron | 广告花费 / 订单 / 收入 / ROI + 余额 + 妙手订单数 |
| **手动测试** | 即时 | 设置页可发送文本测试、评价卡片测试、立即日报 |

**评价卡片**采用飞书卡片 JSON 2.0：

- 标题横幅：5 星绿色、≥3 星黄色、<3 星红色。
- 内容顺序：时间 → 可点击订单号 → 评分 / 用户 → 评价文字 → 评价图片（96px 小图）→ 商品图 + SKU → 订单总金额。
- 填写飞书自建应用 `App ID / App Secret` 后，扩展会把图片上传到飞书并内联展示；没有应用凭证时自动退回图片链接或纯文本。
- 卡片发送失败会退回纯文本提醒，保证不漏消息。

**日报 Cron** 在设置页用可视化构造器配置，默认 `0 8-23 * * *`（每天 8:00–23:00 整点发送）。日报时间戳使用北京时间，广告「今日」口径使用曼谷时区。

<details>
<summary><b>展开：如何创建飞书机器人</b></summary>

1. 在飞书群 → 设置 → 群机器人 → 添加机器人 → **自定义机器人**。
2. 复制 Webhook 地址（`https://open.feishu.cn/open-apis/bot/v2/hook/...`）。
3. 打开扩展设置页，粘贴到「机器人 Webhook 地址」，点「发送测试消息」。
4. 如需评价图片内联：在[飞书开放平台](https://open.feishu.cn/)创建自建应用，获取 `App ID` / `App Secret`，填入设置页并给应用开通图片上传权限。

</details>

---

### 🚀 版本更新

- 每个客户端启动时检查一次，之后每 **6 小时**读取仓库里的 `docs/update.json`。
- 发现新版本时：扩展标题变为「NOMO · 新版本 vX」、弹出 Chrome 通知、弹窗 / 侧边栏显示更新横幅。
- 可选：通过已配置的飞书机器人推送一次更新说明（每个浏览器每个版本只发一次）。
- 设置页可「立即检查」，也可以关闭自动检查或飞书提醒。
- 更新清单是仓库里的静态 JSON，不需要服务端；网络失败时静默，不影响现有功能。

| 提醒渠道 | 行为 |
| --- | --- |
| Chrome 通知 | 所有正在运行的客户端都会收到；点击打开发行版页面 |
| 扩展标题 | 有更新时显示 `NOMO · 新版本 vX`，点击扩展即可看到横幅 |
| 弹窗 / 侧边栏 | 顶部横幅显示版本号与更新摘要，可「查看更新」或「忽略此版本」 |
| 飞书 | 可选；发送当前店铺名、版本号和更新链接 |

---

### 🧾 妙手 ERP 增强

#### 面单智能标注

打印面单时，扩展在页面内旁听妙手的订单明细与 PDF 请求，把标记直接画进 PDF：

| 场景 | 标记 |
| --- | --- |
| 样品订单 | `SAMPLE` |
| 多个订单合并 | `MULTI-ORDER` |
| 一个 SKU 多件 | `MULTI-ITEM` |
| 多个订单 + 多件 | `MULTI-ORDER+ITEM` |
| 下单时间 | `2026-12-09 13:38` |

- 判定依据是**妙手订单数据**，不靠 PDF 猜测；没有订单数据时不标注。
- 文案全部使用英文 / 数字与 PDF 内置 Helvetica，小字号也清晰。
- 画在页脚横线上方（`x=14, y=26, 7pt`），贴边留白，不会被打印机裁掉。
- 多个标记用两个空格连接，例如 `SAMPLE  MULTI-ORDER+ITEM  2026-12-09 13:38`。
- 下单时间按妙手后台显示原样打印（北京时间，不做时区换算）。

#### 待处理页批量按钮

在妙手「订单处理 → 待处理」操作栏注入两个按钮：

- **全部申请运单号**：按页面当前筛选条件分页取单，分批调用批量申请接口，新进的单会补一轮。
- **移入待打单**：直接点击页面 DOM 里妙手原生的「移入待打单」按钮，不展开「更多」菜单；勾选、校验、确认沿用妙手页面。

> 「移入待打单」只负责打开原生菜单，勾选、校验、确认都由妙手页面处理；插件不再维护勾选状态，也不显示数量。

#### 订单 ID 快捷搜索

在 `/order/package/*` 的订单列表（所有 Tab）：

- 表格已显示 `SKU ID` / `产品 ID` 时，在 ID 后加紫色「搜索此SKUID / 搜索此产品ID」。
- 点击后把 ID 填进上方的 `SKUID` / `产品ID` 筛选框，再点最近的「搜索」按钮。
- 表格没显示这两项 ID 时，从 `searchOrderPackageList` 的 `items[].platformItemId / platformSkuId` 取数，按原布局补紫色 ID 行。
- 筛选区没有对应输入框时，文字变成「请添加筛选项[产品ID/SKUID]」，点击无效。
- 批量操作栏右侧增加「搜索 / 重置」按钮（NOMO 紫色），直接触发上方筛选区的原生按钮；6 个 Tab 都可用。
- 设置页可关闭「订单 ID 快捷搜索」。

#### 扩展更新后自动补注入

插件更新 / 重载后，已打开的妙手页面不会自动注入新脚本。Service Worker 会给页面打版本标记：同版本跳过、旧版本刷新页面、无标记则直接补注入，保证面单钩子和按钮始终可用。

---

### 🎯 卖家后台增强

| 功能 | 说明 |
| --- | --- |
| **店铺任务一键完成** | 在 `/challenges/missions` 的「商品折扣 N 个」旁注入按钮，打开遮罩层选一个商品，自动「创建 → 等待 → 终止」直到完成数量 |
| **联盟页返回顶部** | 滚动超过 300px 后右下角渐显红色回顶按钮，支持页面内部滚动容器 |
| **达人详情二维码固定** | 达人详情页把悬浮才显示的 160×160 二维码固定到图标左侧，方便直接扫码 |
| **商品页图库** | 分享链接进入商品详情时，用自建图库覆盖原轮播，始终从第一张开始，支持缩略图与左右切换 |

<details>
<summary><b>展开：商品折扣助手的工作方式</b></summary>

平台任务只统计「活动时间与任务窗口有交集」的折扣活动。扩展会：

1. 读取「商品折扣」任务的剩余数量（默认创建数量 = 剩余个数，最大 50，可手填）。
2. 拉取进行中的商品折扣活动，排除已在活动内的商品，列出可参与商品。
3. 对用户选中的**单个商品**循环执行：创建 1% 折扣（1 小时后开始、持续 10 分钟）→ 等待 1.8s → 立即终止。
4. 任务完成后 0.5 秒自动刷新任务页，让平台重新加载进度。
5. 运行中有 `beforeunload` 提示；关闭页面任务即结束，状态只存在当前页面。

创建 / 终止请求在 **MAIN world** 执行（`destroy` 在隔离世界会返回 `code 10000`）。

</details>

---

### 🤝 达人样品页

在 `/affiliate/sample/sample-request` 页面：

- **排序平铺**：把原生「排序依据」下拉换成 5 个 tab（相关性 / GMV / 每个视频的平均播放量 / 履约率 / 申请日期），点击仍走页面原生排序逻辑。
- **点击展开达人数据**：点列表行的「N 条申请」，在下方展开达人详情；加载时显示与真实面板结构一致的骨架屏。
- **快显开关**：设置页可关闭「快显达人数据」，关闭后只展开商品明细，不请求达人接口。
- **详情指标**：销量、合作指标、视频数据、直播数据、粉丝画像、各渠道 GMV、商品类目 GMV。
- **重点放大**：GMV、成交件数、预计发布率、平均视频播放量用 19px / 800 强调；男女人数用红蓝区分；渠道 / 类目按占比做阶梯配色。
- **电商视频**：展示最近 3 条视频的封面、标题、发布时间、播放 / 点赞、时长；点击在页面内 `<video>` 弹层播放，不跳转。
- **达人二维码**：用本地 qrcode 库生成 140px 二维码（`aweme://user/profile/...` 深链），扫码直接进达人主页。
- **恢复滚动条**：样品页主滚动容器原本隐藏滚动条，扩展用 `!important` 恢复 12px 常显滚动条。

> 进入页面不会自动请求任何达人详情接口，只有点击申请行时才按需加载，避免页面卡顿与触发风控。

---

## 架构

<p align="center">
  <img src="docs/assets/architecture.svg" width="100%" alt="NOMO 架构总览" />
</p>

```
Chrome (MV3)
├─ Popup / Side Panel  →  店铺数据面板、设置、可视化 Cron
├─ Service Worker      →  定时轮询、店铺识别、飞书推送、日报
├─ Content Scripts     →  页面注入、面单钩子、达人数据、任务助手
└─ chrome.storage.local →  配置、快照、已读状态（仅本机）

        │  credentials: include
        ▼
TikTok 卖家后台  ·  TikTok Ads  ·  妙手 ERP
        │
        ▼
飞书机器人  ·  PDF 面单  ·  页面 UI
```

**店铺识别**不维护店铺清单，登录哪个店就识别哪个：

1. 优先读卖家后台 Cookie `oec_seller_id_unified_seller_env`。
2. 调 `GET /api/v3/seller/common/get` 取店铺名、区域、店铺码。
3. 后台请求带不上 Cookie 时，借已打开的卖家页面同源请求。
4. 广告账号优先取卖家后台 `get_onboard_info`（`primary_adv_id` + `bind_bc_info`），其次读广告后台 localStorage，最后用历史店铺兜底。
5. 结果缓存 30 分钟，检测失败时沿用上一次。

**广告数据**同样优先走卖家后台代理，用户不登录 `ads.tiktok.com` 也能看到 GMV Max 数据；代理商账号的余额查询才需要 Ads 登录。

---

## 快速开始

### 环境要求

- Chrome **110+**（Side Panel 需要）
- 可选：Node.js 18+（只用于自动化脚本，扩展本身无需构建）
- 可选：Python 3 + `ddddocr`（只用于妙手自动登录）

### 安装扩展

```bash
git clone https://gitee.com/gdpyy/nomo.git
cd nomo
```

1. 打开 `chrome://extensions`，开启右上角「开发者模式」。
2. 点击「加载已解压的扩展程序」，选择仓库里的 `extension/` 目录。
3. 打开并登录 TikTok 卖家后台（`seller.tiktokshopglobalselling.com`）。
4. 点击扩展图标，面板会自动识别当前店铺。
5. 进入扩展「设置」→ 填飞书 Webhook → 发送测试消息。

> 扩展是**无构建**的：`extension/manifest.json` 直接指向源码，改完代码在扩展页点一次「重新加载」即可。

### 首次配置清单

- [ ] 登录 TikTok 卖家后台（店铺识别）
- [ ] 配置飞书 Webhook（消息 / 售后 / 评价提醒）
- [ ] 可选：填飞书自建应用 `App ID / App Secret`（评价图片内联）
- [ ] 可选：登录妙手 ERP（订单数、面单标注、批量按钮）
- [ ] 可选：打开一次广告后台（用于记录广告账号；仅代理商余额需要）
- [ ] 可选：在设置页调整日报 Cron、面单标注 / 批量按钮开关
- [ ] 可选：启动本地中台（见下节）聚合多浏览器店铺数据

---

## 本地中台（多店铺聚合）

`hub/` 是 NOMO 的本地数据中台（Electron + 内置 HTTP/SQLite 服务 + Ant Design Pro 管理后台），用来聚合本机所有 Chrome Profile / 浏览器里插件上报的店铺数据。

```powershell
cd hub
npm install
cd web && npm install && cd ..
npm run build:web
npm start
```

启动后默认浏览器打开 `http://127.0.0.1:17890/`。扩展会在后台把聊天未读、售后、评价、广告、余额、妙手订单、秒杀、店铺任务、经营订单快照与插件配置（不含密钥明文）自动上报到中台；中台页面上的刷新、标记已读、发送日报、修改配置、打开平台页面等操作会通过指令队列下发回对应店铺浏览器。

中台页面包括：运营总览、经营分析、店铺管理、店铺详情、客户消息、售后工单、评价管理、广告投放、妙手 ERP、店铺任务、秒杀活动、飞书与日报、插件设置与事件流。顶部全局店铺选择器可切换「全部店铺 / 单店铺」，所有业务页自动按范围过滤；多币种经营数据分开呈现。

> 中台默认监听 `0.0.0.0:17890`，安装版数据保存在用户所选安装目录下的 `data\hub.db`（便携版在 exe 同目录 `data\hub.db`）；同一局域网其他电脑的插件可在「插件设置 → 中台路由配置」或扩展设置页「本地中台路由」填写 `http://中台IP:17890` 互联。不启动中台时扩展照常工作，事件先留在本地 outbox 排队，待中台启动后自动补发。详见 [`hub/README.md`](hub/README.md)。

---

## 单页官网

`docs/index.html` 是项目官网，纯静态、无构建，资源使用 `docs/assets/` 下的展示图与架构图。

在 Gitee 仓库 → 服务 → Gitee Pages，部署目录选择 `docs/`，即可通过 `https://gdpyy.gitee.io/nomo` 访问；也可以直接放到任意静态托管。

官网包含：产品定位、功能、日常流程、架构、安装步骤、隐私说明与 FAQ。

---

## 配置说明

所有配置保存在 `chrome.storage.local`，不会上传。

| 设置项 | 位置 | 默认 | 说明 |
| --- | --- | --- | --- |
| 飞书 Webhook | 设置 / 弹窗 | 空 | 机器人地址；为空时不推送 |
| 飞书 App ID / Secret | 设置 | 空 | 可选，用于评价图片上传 |
| 日报 Cron | 设置 | `0 8-23 * * *` | 可视化构造器，支持自定义表达式 |
| 主题 | 弹窗 / 设置 | 深色 | 深色 / 浅色 |
| 标注面单 | 设置 | 开 | 打印时写入多单 / 多件 / 样品 / 时间 |
| 全部申请运单号 | 设置 | 开 | 妙手待处理页显示批量按钮 |
| 移入待打单 | 设置 | 开 | 模拟妙手原生「更多 → 移入待打单」，勾选与校验沿用妙手页面 |
| 订单 ID 快捷搜索 | 设置 | 开 | 在订单列表的 SKU ID / 产品 ID 后加「搜索此…」 |
| 快显达人数据 | 设置 | 开 | 样品页点击申请行展开达人详情 |
| 自动检查更新 | 设置 | 开 | 每 6 小时检查一次发行版 |
| 新版本飞书提醒 | 设置 | 开 | 有新版本时通过当前店铺的机器人提醒 |
| 店铺识别 | 设置 | 自动 | 显示 seller_id / 店铺 / 广告账号，可手动重新检测 |

---

## 数据来源

| 平台 | 用途 | 关键接口 / 页面 |
| --- | --- | --- |
| TikTok 卖家后台 | 订单、售后、评价、IM、闪购、任务 | `seller.tiktokshopglobalselling.com` / `api16-normal-sg...` |
| TikTok Ads | GMV Max、余额、预算 | 卖家后台 `oec_ads` 代理优先；`ads.tiktok.com` 兜底 |
| 妙手 ERP | 订单状态、面单、批量操作 | `erp.91miaoshou.com` |
| 飞书 | 文本提醒、交互卡片、日报 | 群机器人 Webhook + 自建应用图片上传 |
| Gitee | 版本更新清单 | `docs/update.json`（公开静态 JSON） |

<details>
<summary><b>展开：关键接口速查</b></summary>

- 店铺信息：`GET https://seller.tiktokshopglobalselling.com/api/v3/seller/common/get`
- 广告账号：`GET /oec_ads/shopping/v1/oec/get_onboard_info`
- 广告统计：`POST /oec_ads/shopping/v1/oec/stat/post_overview_stat`
- 客户消息：`GET /api/v1/shop_im/shop/conversation/get_wait_user_count`
- 售后：`POST /api/v1/reverse/component/orders/list`（tab `800` / `900`）
- 评价：`POST /api/v1/review/biz_backend/list`（`is_replied:false`）
- 评价详情：`GET /api/v1/review/biz_backend/detail`
- 订单金额：`POST /api/fulfillment/order/get`
- 闪购：`GET /api/v1/promotion/flash_sale/list`
- 店铺任务：`GET /api/v1/cb/seller/incentives/tasks/get`
- 待领取奖励：`GET /api/v1/cb/seller/incentives/unclaimed/get`
- 妙手订单：`POST /api/order/package/render_list/searchOrderPackageList`
- 妙手运单 PDF：`getWaybillPdfBase64` + `getOpOrderPackageIdAndLogisticsTemplateConfigInfoMap`

</details>

---

## 项目结构

```
nomo/
├─ extension/                     # Chrome MV3 扩展（核心，无构建）
│  ├─ manifest.json
│  ├─ background-v10.js           # Service Worker：轮询 / 通知 / 店铺识别 / 日报
│  ├─ popup.html / popup.css / popup.js
│  ├─ sidepanel.html              # 侧边栏
│  ├─ settings.html / settings.js # 设置页 + 可视化 Cron
│  ├─ content-chat.js             # 聊天页未读监听
│  ├─ content-ads-ui.js           # 广告账号采集（adv_id / bc_id）
│  ├─ content-erp.js              # 妙手面单 PDF 钩子（MAIN world）
│  ├─ content-erp-batch.js        # 全部申请运单号 / 移入待打单
│  ├─ content-erp-search.js       # 订单列表 SKU ID / 产品 ID 快捷搜索
│  ├─ content-bridge.js           # 妙手功能开关桥接（ISOLATED world）
│  ├─ content-missions.js         # 商品折扣任务遮罩层
│  ├─ content-discount-main.js    # 折扣创建 / 终止执行器（MAIN world）
│  ├─ content-sample-main.js      # 样品页接口代理（MAIN world）
│  ├─ content-sample-detail.js    # 达人数据展开 UI
│  ├─ content-creator-qr.js       # 达人详情二维码固定
│  ├─ content-backtop.js          # 联盟页返回顶部
│  ├─ content-product.js          # 商品页图库覆盖层
│  ├─ content-relay.js            # 售后同源转发
│  └─ lib/                        # shop / report / dashboard / ratings / missions / annotate / cron / update
├─ hub/                           # 本地数据中台（Electron + SQLite + Ant Design Pro 后台）
│  ├─ main.js / server.js         # 托盘外壳 / 本地 HTTP API 与静态托管
│  ├─ web/                        # @umijs/max + antd + ProComponents 管理后台源码与 dist
│  └─ assets/                     # 托盘、启动画面、Logo
├─ docs/                          # 单页官网、展示图、隐私政策、update.json、发行说明与 mock 源文件
├─ tools/release.js               # 打包 dist/*.zip + 生成 docs/update.json
├─ dist/                          # 扩展发行包（客户端下载）
├─ package.json / package-lock.json
└─ README.md / CHANGELOG.md / LICENSE
```

---

## 开发笔记

几个做这个项目时踩过的坑，也是代码里的关键设计：

- **MAIN world vs ISOLATED world**：达人详情、折扣创建 / 终止等接口必须在页面 MAIN world 发；隔离世界可能被风控或跨域拦截。UI 留在 ISOLATED world，通过 `postMessage` 通信。
- **Chrome 158 禁用了 `--load-extension`**：本地加载扩展请用「加载已解压的扩展程序」；如需脚本化加载，启动时加 `--enable-unsafe-extension-debugging`，再用 CDP 的 `Extensions.loadUnpacked`。
- **面单标注在扩展内完成**：用 `pdf-lib` 直接改 base64 PDF，不依赖本地服务，也不重新排版面单。
- **已读集合只增不减**：售后订单状态变化会在 `reverse_main_order_id` 与 `main_order_id` 之间换 ID，已读列表按当前列表裁剪会导致重复提醒，所以最多保留 4000 条并持续追加。
- **勾选以 DOM 为准**：平台的全选 / 反选不派发事件，任何内存记忆都会和页面真实状态对不上。
- **同源兜底**：后台 `fetch` 带不上 Cookie 时，用 `chrome.scripting.executeScript` 在已打开的卖家页面里发同样的请求。
- **广告代理优先**：卖家后台的 `/oec_ads/...` 代理不需要登录 Ads，能覆盖大多数日常查看；代理商余额才走 `ads.tiktok.com`。

技术栈：Chrome MV3 · 原生 ES Modules · `pdf-lib` · `qrcode-generator` · `puppeteer-core`（脚本）。

---

## 发布新版本

日常开发在 `dev`，`main` 只用于发布。

1. 修改 `extension/manifest.json` 的 `version`，并在 `CHANGELOG.md` 写更新说明。
2. 运行 `npm run release`：生成 `dist/nomo-extension-vX.zip` 和 `docs/update.json`。
3. 在 `dev` 上提交 `dist/`、`docs/update.json`、`docs/releases/`，推送到 `origin dev`。
4. 合并到 `main` 并推送：`git checkout main && git merge dev --no-ff && git push origin main`。
5. 在 `main` 上打 tag：`git tag vX && git push origin main --tags`。
6. 在 Gitee 创建发行版页（tag 选 `vX`，正文使用 `docs/releases/vX.md`）。
7. 已安装的客户端会在 6 小时内或下次启动时收到更新提醒。

`npm run release -- --tag` 会自动创建本地 tag；`download` 默认指向 `dist/` 的 raw 文件，如果改用 Gitee 发行版附件，把 `docs/update.json` 里的 `download` 换成附件地址即可。

冒烟测试：`node tools/smoke-update.js` 会用临时 Chrome 加载扩展，验证 `update.json` 拉取、版本比较和弹窗横幅。

> Gitee 的发行版页面需要登录网页或使用 API Token 创建；扩展更新提醒本身不依赖发行版页面，只要 `update.json` 和 zip 可访问即可。

---

## 隐私与安全

- **无服务端**：没有自建 API、没有数据库、没有遥测；所有请求从当前浏览器发出。
- **Cookie 不上传**：扩展只在本机使用登录态，不把 Cookie 发送到任何第三方。
- **本地存储**：配置、快照、已读状态写入 `chrome.storage.local`；可选本地中台只把聚合数据写入本机安装目录下的 `data\hub.db`（随所选安装目录存放），仅监听 `127.0.0.1`，飞书 Webhook / App Secret 明文不会同步到中台。
- **更新检查**：只请求 Gitee 上公开的 `docs/update.json`，不上传任何本地数据。
- **飞书只收到消息内容**：客户消息、售后数量、评价卡片、日报由你配置的机器人接收。
- **权限最小化**：`storage` / `alarms` / `tabs` / `sidePanel` / `scripting` / `cookies` / `notifications`，host 权限覆盖 TikTok、妙手、飞书、Gitee 更新清单、图片 CDN，以及用于连接用户自定义中台地址的 HTTP/HTTPS 主机（默认 `http://127.0.0.1:17890`，同一局域网其他电脑可配置为 `http://中台IP:17890`）。

> **发布前请自查**：不要提交 `erp_cookies.json`、`*.db`、账号密码、飞书 Webhook、邮箱授权码等敏感信息；如果脚本里需要凭证，请改用环境变量或本地未跟踪文件。

---

## 已知限制

- 仅支持 Chrome（MV3）；Side Panel 需要 Chrome 110+。
- 未上架 Chrome 应用商店，需要手动「加载已解压的扩展程序」并自行更新。
- 一个浏览器 profile 对应一个店铺；多店铺请使用多个 Chrome 实例 / profile。
- 平台接口与页面 DOM 随时可能变化，相关增强可能需要跟进适配。
- 图形验证码（广告登录）仍需人工或视觉模型处理；妙手验证码可用本地 OCR。
- GMV Max 广告接口只到商品层级，没有 SKU、曝光、点击、CTR、CPM。
- 广告「今日」按曼谷时区统计，日报时间戳按北京时间显示。
- 自动更新检查需要 Chrome 正在运行且能访问 Gitee；网络失败时静默重试，不影响主功能。

---

## 路线图

- [ ] 增加自动化测试与端到端回归脚本
- [ ] 支持更多平台（Shopee / Lazada）
- [ ] 英文界面与多语言
- [ ] 数据导出（CSV / 飞书表格）
- [ ] 更细的广告与商品维度分析

---

## 贡献

欢迎 Issue 与 PR：

1. Fork 仓库并创建分支：`feat/xxx` 或 `fix/xxx`。
2. 保持现有代码风格：原生 JS、无构建、中文注释。
3. UI 约定：最小字号 12px；主色使用 NOMO 紫 `#7c3aed`；状态色保留绿 / 橙 / 红。
4. 提交前在本地加载扩展，确认受影响页面功能正常。
5. PR 描述里写清楚「改了什么、怎么验证、影响哪些页面」。

---

## License

[MIT](LICENSE) © 2026 NOMO Contributors

---

## English

**NOMO** is a Chrome MV3 extension that turns TikTok Shop seller operations into one local workspace: a live shop dashboard, Feishu (Lark) alerts, Miaoshou ERP waybill annotation, creator/sample analytics, and one-click platform tasks. One browser profile equals one shop; the extension detects the logged-in shop automatically and calls platform APIs with the browser's own session. No backend, no cookie upload.

<p align="center"><sub>Not affiliated with TikTok, Miaoshou ERP, or Feishu. Use automation responsibly and at your own risk.</sub></p>
