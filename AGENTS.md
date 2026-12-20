# AGENTS.md — NOMO

本仓库是 NOMO 的唯一工作区，remote 为 `https://gitee.com/gdpyy/nomo.git`。

## 分支约定

- 日常开发统一在 `dev` 分支进行，代码推送到 `origin dev`。
- `main` 只保留稳定 / 可发布版本；发布时从 `dev` 合并到 `main`。
- 不要在 `main` 上直接开发；紧急修复也先落到 `dev`，再合并到 `main`。

## 开发约定

- 扩展无构建：`extension/` 目录直接加载，改完在扩展页重新加载即可。
- 插件 UI 最小字号 **12px**；主色使用 NOMO 紫 `#7c3aed`，状态色（绿 / 橙 / 红）保留。
- 给平台做增强时，优先复用平台原生的按钮、菜单和确认流程；能模拟点击就不要直接调接口。
- 平台接口和 DOM 可能变化，新增选择器尽量用文本 / 语义兜底，并在页面加载时做存在性判断。

## 妙手 ERP 订单页

- `content-erp-search.js`：在 `/order/package/*` 给 SKU ID / 产品 ID 加「搜索此…」。
- 表格已显示 ID：直接在 ID 后加紫色文字；表格没显示：从 `window.__ttsOrderItemMap` 补紫色 ID 行。该缓存由 `content-erp.js` 旁听 `searchOrderPackageList` 的 `items[].platformItemId / platformSkuId` 生成。
- 点击文字：填入对应的产品ID / SKUID 筛选输入框，再点最近的「搜索」按钮。
- 筛选框不存在：显示「请添加筛选项[产品ID/SKUID]」，点击无效。
- 批量操作栏右侧增加「搜索 / 重置」按钮（紫色主题），触发原生筛选按钮；6 个 Tab 都生效。
- 开关：`data-tts-id-search`（设置页「订单 ID 快捷搜索」）。

## 妙手 ERP 批量按钮

- 「移入待打单」不要打开「更多」菜单；直接在 DOM 里找妙手原生的「移入待打单」按钮并 `click()`，勾选、校验、确认都沿用妙手页面。
- 「全部申请运单号」仍按页面筛选条件分页取单，分批调用申请接口。

## 商机中心表格视图（`/product/opportunity`）

- `content-opportunity.js`：隐藏官方卡片流，改「表格 + 手动分页」；数据直连 `/api/v1/product/oc/seller_product_opportunity/seller/lead/list`（**免签名**，Cookie 即可调），请求由 `content-opportunity-main.js` 在 MAIN world 代发。
- 列表请求体按官方实测：`{opportunity_type, tab_code_filter, use_like, sort_field, tab, page_number, page_size, traffic_source}`；「我的收藏」= `use_like:true`；「全部」= `opportunity_type_list:[3,2,4]` + `tab:'all'`。
- 接口 `total_product_count` 上限 **500**、`page_size` 最大 100；数值多为格式化字符串（`"9,479"`、`"฿33,231"`）；货币字段名是 `curreny`（平台拼写错误）。
- 官方口径对照：`search_volume`=搜索次数、`online_products`=在售商品、`l30d_sales_volume`=近30天销量；两列 GMV 对应 `gmv` / `gmv_l30d`；来源平台在 `external_platform` + `real_external_product_id`。
- 「添加同款」优先模拟点击官方原生按钮（找不到再提示）；「一键翻译」走后台 `opp-translate`（Google 公共翻译接口，只送商品标题等公开文本）。
- 开关：`oppTableView`（默认开 = 隐藏数据表格视图）。页面右上「开启隐藏数据」开关与设置页「商品机会表格视图」都能切换；**切换即刷新页面**，默认页面模式下右下角留小浮标可切回。翻译开关 `oppTranslate`，译文缓存 `oppTranslateCache`（Google 免费公开翻译接口，后台代发）。
- **不做排序**：服务端 `sort_field` 枚举未知（实测只有 1 / 27），客户端排序只能排当前页没有意义，表头保持纯展示。
- 布局：面板高度 = 视口高度（flex 纵向），工具栏 / meta 固定，表格区 `flex:1` 内部滚动，分页条钉在屏幕底部；点商品图弹灯箱看高清图（`high_resolution_pic_url`，点空白或 Esc 关闭）。
- 脚本化测试：用 CDP `Extensions.loadUnpacked` 加载扩展（Chrome 需带 `--enable-unsafe-extension-debugging`）；**不要调 `chrome.runtime.reload()`**——会把 CDP 加载的扩展打成禁用态（SW 消失、内容脚本不注入），改完代码重启 Chrome 重载即可。

## 店铺广告 GMV Max（插件 → 中台）

- 链路：`extension/lib/gmvmax.js` 用卖家后台 Cookie 调 `oec_ads/shopping/v1/oec/stat/post_overview_stat` + `post_campaign_list_v2` → `lib/hub.js` 的 `pushGmvMaxSnapshot` 上报 `gmvmax.snapshot` → `hub/server.js` 的 `SNAPSHOT_TYPES` → 中台 `/gmvmax` 页（`hub/web/src/pages/GmvMax.tsx`）。
- 必填 query：`oec_seller_id` + `aadvid`（`aadvid` 取自 `get_onboard_info`，缺了返回 `code=3`）；`x-csrftoken` 不需要，只要 Cookie。
- 分组取自页面自身请求：商品 GMV Max = `external_type` `304/307`，直播 GMV Max = `305`；列表用 `dims:["campaign_id"]`，每行是 `[{name,data}]` 要转对象。
- 概览固定 5 个指标键：`cost` / `onsite_roi2_shopping_sku` / `cost_per_onsite_roi2_shopping_sku` / `onsite_roi2_shopping_value` / `onsite_roi2_shopping`；环比在 `compare.rate`，图表在 `chart.categories` + `chart.series`（单日 24 小时，多日按天）。
- 日期范围：中台发 `gmvmax-fetch` 命令（payload `{start,end}`），插件存 `chrome.storage.local.gmvMaxRange`，之后每 10 分钟的快照沿用该范围；缺省为曼谷时区今天（中台侧 `todayInBangkok()` 必须同源，否则范围永远对不上）。
- 多店铺：`GmvMax.tsx` 按 range 对齐各店后汇总；**比值指标（ROI、平均下单成本）必须用汇总后的成本 / 订单重算，不能直接相加**；单店时直接用接口原值和 `compare.rate`。
- `boost_tools`、`creative_readiness`、`creative_readiness_advice_count` 在 `post_campaign_list_v2` 里会返回 `code=1 系统错误`，别加进 `query_list`（页面上的「加热工具 / 健康状态」拿不到）。

### 「数据分析」抽屉（`hub/web/src/components/CampaignDrawer.tsx`）

- 四个接口（实测自 TikTok 自己的抽屉）：
  - `post_overview_stat` + `campaign_ids:[id]` → 5 张概览卡 + `compare.rate`（无数据时 `rate` 为空对象，显示「—」）
  - `post_ecomm_overview_stat` + `campaign_ids` → 抽屉图表（「当前店铺」口径，和概览卡不是同一套数）；`cost_per_...` 不在 eomm 里，回落到概览的图
  - `post_product_list` → 商品明细，**body 顶层 `campaign_id` 是字符串**，返回 `data.table`（对象数组，不是 `table_v2`）；`creative_readiness` 在这里可用
  - `GET creation/all_ad_data/detail?campaign_id=` → `campaign_info.create_time`（秒）即抽屉的「排期时间」
- 默认区间固定「今天往前 33 天」（实测 2026-11-14 ~ 2026-12-16），与 `gmvDetailRange()` 保持一致。
- **目标 ROI 取 `template_ad_roas_bid`**（2.00 / 4.20 / 2.80 与计划名一致）；`campaign_target_roi_budget` 名字骗人，它等于预算。
- 链路：命令 `gmvmax-campaign`（payload `{campaignId,start,end}`）→ 快照 `gmvmax.campaign.snapshot` → 服务端每个店铺只留最新一条，页面用 `campaignId|start|end` 做会话内缓存，命中就不下发指令。

### 平台接口的几个坑

- **店铺区域取 `shop_region`（TH）**，`region_code` 是卖家主体所在地（CN），别把后者当店铺国家显示。
- **并发打多条 stat 接口会回 `code=1 系统错误`**（分开调都正常），`lib/gmvmax.js` 的 `statPost()` 失败会重试一次，拉取时也把商品 / 创意素材改成串行。
- **`page_size` 超过 50 会报 `code=2 参数无效`**，列表接口一律用 50。
- **接口用字符串 `"0"` 表示空值**（名称 / 头像 / 时间都是），`str()` 统一转成空串；`item_create_time` 返回的就是 `"2026-12-12 22:13"` 这种字符串，别再当时间戳转。
- 列表三个维度：`post_campaign_list_v2`（dims `campaign_id`）/ `post_product_list_v2`（dims `spu_id`）/ `post_creative_list_v2`（dims `item_id`，`material_video_info` 是整段视频元数据、上报时要丢掉）。返回 `table_v2`，每行是 `[{name,data}]`。
- 中台的加载占位统一走 `components/LoadingSkeleton.tsx`（骨架屏，`inline / cards / chart / table / block` 几种仿形）：**5 秒内只有骨架，5~20 秒「正在努力加载中」，20 秒以上「您的网络状态不佳，结果请求可能延迟，正在努力加载中」**；不要写「正在抓取」或「预计 N 秒」，也不要用转圈。
- 时区只显示接口给的 UTC 偏移（`tzOffsetText()` → `UTC+07:00`），不加国家名。
- 这个页面只读：不放任何「修改 / 打开广告后台」之类让插件代开浏览器的按钮。

### 中台图表

- `hub/web/src/components/ComboChart.tsx`：柱状（可堆叠）+ 折线（可挂左 / 右轴）+ 数值标注 + 图例，总览页两张趋势图用它；单系列折线图仍用 `GmvChart`。
- 总览页现状：**待处理负载趋势** = 三项堆叠柱（客户未读 / 售后待处理 / 待回复评价）+「合计」折线；**广告花费趋势** = 每 30 分钟花费柱 +「累计花费」折线（右轴）。
- `hub/server.js` 的 `aggregateOverview()` 里 `snap['x.snapshot'].ts` 一律要带兜底：只上报指标、没上报对应快照时会直接 500（已踩过）。

## 安全

- 不要提交 `erp_cookies.json`、`*.db`、飞书 Webhook、App Secret、账号密码或任何登录态。
- 提交前检查 `git status` 与 `git diff`；发布前确认 `main` 不包含仅本机使用的文件。
