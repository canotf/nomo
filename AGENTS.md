# AGENTS.md — NOMO

本仓库是 NOMO 的唯一工作区，remote 为 `https://gitee.com/gdpyy/nomo.git`。

## 分支约定

- 日常开发统一在 `dev` 分支进行，代码推送到 `origin dev`。
- `main` 只保留稳定 / 可发布版本；发布时从 `dev` 合并到 `main`。
- 不要在 `main` 上直接开发；紧急修复也先落到 `dev`，再合并到 `main`。

## 开发约定

- 扩展无构建：`extension/` 目录直接加载，改完在扩展页重新加载即可。
- 插件 UI 最小字号 **12px**（中台 `hub/web` 同样适用，含图表轴标签等 SVG 文字）；主色使用 NOMO 紫 `#7c3aed`，状态色（绿 / 橙 / 红）保留。唯一例外：`bigscreen.css` 数据大屏是固定画布等比缩放的密集排版，微标签保留 9~11px（经确认）。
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

## 样品管理（中台 `/samples`）

- **已删除（2026-12）**：中台样品管理页整套（`hub/samples.js`、`/api/samples*` 三个接口、`Samples.tsx` 及 `SampleContentDrawer/CreatorDetail`）按需求移除；平台接口知识见 git 历史。插件端「样品页快显」开关（`content-sample-detail.js`）保留。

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
- 店铺广告页里**官方**的「广告计划数据分析 / 商品数据分析」抽屉默认只有 ~55% 宽（列挤得看不清）：`content-ads-drawer.js` 按标题 + 右贴边面板定位抽屉容器（穿透 Shadow DOM，样式 `!important`），放宽到 **`100vw` 全宽**（高度不足一屏时放开到 `100vh`），定时 + MutationObserver 应对 SPA 重渲染。

## 广告管理平台简洁模式（ads.tiktok.com）

- `content-ads-simple.js`：**默认开启**简洁模式——删除官方左导航 `ttam-navigator-portal-root`（id 或自定义元素均认）。**删除前**先从导航里抓「结算 / GMV Max」的跳转地址存 `chrome.storage.local.adsNavUrls`（`a[href]/[data-href]/[to]` 多兜底，文本按「结算/账单/付款|GMV Max」匹配），然后在左上角空位自建「结算」「GMV Max」两个按钮直达（妙手快捷按钮同款样式：28px/4px 圆角，竖排两个都是深紫实心）。**跳转必须合并当前地址栏的账号参数**（`aaidvid/bc_id/oec_seller_id` 等）：官方导航链接只有裸路由，参数是 SPA 跳转时拼的，裸路由跳转会失败；目标地址自带的参数优先。
- 开关按钮放顶部黑栏「广告管理平台」六字右侧（垂直居中），显示当前模式（简洁模式/默认模式）；关闭时把留着的导航节点原位插回，官方已重建或节点丢失则刷新页面。
- 删除时机 = MutationObserver 新增节点即删（主路径）+ 1.5 秒节流深扫兜底（穿透 Shadow DOM），SPA 切页不闪导航；脚本启动打 `[NOMO] 广告管理平台简洁模式已注入` 日志便于排查。
- `content-ads-quickdate.js`：每条「时区标签 + 日期选择器」行（GMV Max 概览行、广告组/计划点「数据分析」的**广告计划数据分析**抽屉、抽屉商品行再点「数据分析」的**商品数据分析**内嵌弹窗）在时区标签左侧加「今天/昨天/前天/近7天/近30天」快捷按钮，点击改**该行**右侧官方日期选择器的范围（多行各插一组、各自绑定自己的输入框，SPA 重渲染后自动重插；抽屉日期行没有 `dashboard-date-picker` 类名时走兜底定位）——**优先模拟点击官方快捷项**（今天/昨天/近7天/近30天，含「确定」按钮）；**「前天」官方没有快捷项**，走日历把开始/结束都点到目标日期（「今天」小标定位基准日、月份头 `YYYY-MM` 定位面板、灰色/禁用格过滤、目标月不在视图时点月份箭头翻页）。按钮样式同妙手快捷按钮（深紫实心）。**官方日期区 DOM（实测）**：Arco RangePicker **两个独立 input**（placeholder 开始日期/结束日期，各带 value，中间只是 `-` 分隔符，没有单节点范围文本！），时区标签 `.timezone-Iwhv`，日期区容器类名前缀 `dashboard-date-picker`（带 hash 后缀，data-testid `dashboard-date-picker-index-*`），都在明文 DOM；定位按容器前缀 + 时区/日期输入框双重校验，类名变了走「时区标签向上找输入框」兜底。**「前天」的坑**：Arco 日历「今天」格子**没有文字标记**（只有类 `theme-arco-picker-cell-today`），月份头是 `<span>2026</span>-<span>12</span>` 两段拼的；同一天格子点两次 = 单日区间（实测验证），该面板**没有「确定」按钮**（选完自动生效），翻月箭头按 SVG 类名（`icon-left/icon-right`，单步优先）识别。匹配 `*.tiktokshopglobalselling.com/*` + `*.tiktok.com/*`（`all_frames: true`，覆盖数据分析抽屉可能所在的 iframe；商家中心广告数据面板同套组件）。

### 店铺商品列表（妙手 ERP → 中台）

- 链路：插件（`content-bridge.js` 页面加载发 `erp-auth-push` → background `pushErpAuth()`）把 `erp.91miaoshou.com` Cookie 上报 `POST /api/erp/auth`（仅内存）→ 中台 `hub/erpitems.js` 直连妙手接口 → 查询结果 upsert 存 `items` 表 → `/items` 页面（`hub/web/src/pages/Items.tsx`）。
- 接口（实测 2026-12）：`POST /api/platform/tiktok/item/item/searchItemList`（x-www-form-urlencoded，Cookie 即可，无签名）；筛选参数 `shopId[0..n]`（**必填，空则接口 fail「没有符合条件的记录，请修改店铺类型检索条件」**，缺省自动取全部绑定店铺）、`title`（titleType=multi 多标题逗号分隔）、`platformItemId`、`skuNum`+`skuNumRp(eq)`、`status`（onsale/forsale/suspendSales/draft/deleted）、`sortField`（gmtCreate/gmtModified/stock/originalPrice/sellCnt × asc/desc，实测有效）、`pageNo/pageSize`。`result:"fail"`+「没有符合条件的记录」= 空结果不算错误。
- **SKU 筛选语义（实测）**：`skuNum` 匹配 ES 字段 `platformSkuOuterIdsSearch` = **卖家 SKU 编码（SKU 编码/Seller SKU）**，不是平台 SKU ID（1738...）——用平台 SKU ID 搜索官方 UI 也返回 0 条（行为一致即正确）。本店 SKU 编码全为空 → SKU 筛选在本店数据上必然空。`skuNumRp` 合法值 `eq`（精确）/`like`（模糊，宽松到几乎全匹配）。
- 店铺匹配：`POST /api/auth/shop/getShopList`（`platform=tiktok`）返回 `platformShopId`（= TikTok **sellerId**）→ 与 `shops` 表 `seller_id` 对上即同一店铺（注意 shops 表 `app` 列值是 `'nomo'` 不是 `'tiktok'`，别按 app 过滤）。
- 响应字段（itemList）：itemId（妙手ID）、platformItemId（产品ID）、shopInfo{platformShopId,platformShopName}、title、picUrl、currency、originalPrice、stock、skuCount、sellCnt、status、itemUrl、breadcrumb、gmtCreate/gmtModified 等；**不带 SKU 明细列表**（只有 skuCount）；商品详情编辑跳 TikTok 侧，妙手无 SKU 明细接口。
- `node:sqlite` 坑：`stmt.run({...})` **不允许多余命名参数**（报 `Unknown named parameter`），只传 SQL 里有的；无 `.transaction()`，用 `db.exec('BEGIN')/COMMIT/ROLLBACK`。

## 订单处理（妙手 ERP → 中台，实时直连）

- **架构（2026-12 定稿）：直连妙手实时查询，不落本地库**（曾做过本地库同步架构，因大批量 upsert 性能开销且无意义而废弃——`orders` 表保留但不再写入，`saveOrders`/同步逻辑已删）。链路：`/api/erp/auth` Cookie → `hub/erporders.js` `fetchOrderPackages` 实时拉妙手 → 前端渲染。读写都依赖 Cookie（无 Cookie 回 409 `NO_AUTH`）。
- **查询**（`/api/orders/search`）：筛选全部模糊匹配（`platformOrderSnsRp/ss`、`itemIdRp/ss`、`platformSkuIdForSearch`）：店铺（`shopIds[]` 单选）、订单编号（逗号分隔多值）、产品ID、SKU id、下单时间区间；排序 `sortField=gmtOrderStart` + `sortType` asc/desc；分页 `pageSize` ≤200（**默认 20**）。Tab 计数 = `getAppPackageTabAndCountMap` 实时。**发货方式筛选妙手无参数**（实测被忽略），只能在返回行上行内过滤（只影响当前页）。
- **发货方式分类（shipType）**：`local` 本土店（`orderInfo.isCb != '1'`）/ `domestic` 跨境店国内发货（isCb=1 且 `opOrderTiktok.warehouseName=中国仓` 或直邮）/ `overseas` 跨境店海外仓发货（isCb=1 且海外仓）。
- **打印标记**：`gmtPrintWaybill` / `gmtPrintPickingList` 非空 = 面单/拣货单已打印（卡片操作行右侧两个标记）。
- **写操作**（都需要妙手 Cookie）：`/api/orders/apply-tracking`（选中批量申请运单号）、`/api/orders/apply-tracking-all`（实时分页收集当前筛选命中、**只收无运单号且未申请的**，分批 50 个/次）、`/api/orders/move-waitship`（移入待打单，接口实测自官方前端包：`POST /api/order/package/moveOpOrderPackagesToWaitShip`；大批量返回 `taskId` 转异步任务时轮询 `getMoveOpOrderPackagesToWaitShipAsyncTaskResult`）。
- **导出**：`/api/orders/export` CSV（实时分页拉妙手，上限 10 页 × 200）。
- **「申请运单号」按钮条件**：行上 `!logisticsNo && !gmtApplyLogisticsNo`（没运单号也没申请记录）才显示；**「全部申请运单号 / 移入待打单」只在「待处理」Tab 渲染**（与插件端一致）。
- **重复打印确认**：目标行已有 `gmtPrintWaybill` 时先弹「已打印过面单，是否继续打印？」（继续打印/取消），批量时提示「N 个包裹已打印过面单（本次共 M 个）」。
- **打印不跳新页**：面单字节由中台代取（`GET /api/orders/waybill-file?url=<downloadFileByNameAndUrl 地址>`，浏览器跨域带不了 erp Cookie）→ 前端隐藏 iframe + `print()` 在**当前页**吊起系统打印框；浏览器禁 iframe 打印时兜底退回新标签。
- **响应坑**：`packageList[].items` 是 **{itemId: {...}} 的 map 不是数组**（`Object.values()` 取）；`orderInfo/consigneeInfo/orderPackageAmountDetail` 是嵌套对象；`items[].platformSkuId/platformItemId/title/skuSubName/quantity/originalPrice/discountedPrice/picUrlThumb`。
- **字段映射（实测 2026-12，`shapeOrder`）**：金额明细在 `orderPackageAmountDetail`——订单金额 `orderAmount/CNYOrderAmount`、优惠 `discountAmount/CNYDiscountAmount`、买家运费 `buyerPaidShippingFee||estimatedShippingFee`、平台佣金 `estimatedCommissionFee`、税费 `orderInfo.taxAmount??buyTaxAmount`、预估结算 `escrowAmount/CNYEscrowAmount`、**预估利润 `orderProfit` 是 CNY**（THB 显示 = ×exchangeRate）；收件人 `consigneeInfo{countryName,name,phone,state,zipcode}` + `orderInfo.buyerMessage`（官方已脱敏）；物流 `deliveryOptionName` + `displayLogisticsCompany`、发货方式 `shippingMethod`（'0'=Drop-off / '1'=Pick-up，推断）；时间 `gmtOrderStart/gmtPay/gmtLastDelivery(发货倒计时)/gmtLastCancel(取消倒计时)`；表头 `shopName/platformName/siteName/appPackageTab`。
- **列表排版（`Orders.tsx`，对齐妙手）**：每单一张卡片 = 操作行（勾选/获取面单/申请运单号（仅未申请时显示）/详情 **靠左独立一行**，右侧面单/拣货单打印标记）+ 抬头行（状态 Tag + `[平台全球-站点]` + 店铺-站点 + 订单号 + 支付途径）+ 五列数据行（产品信息/订单金额/收件人/包裹号&物流信息/时间，antd Descriptions size=small）；行内「搜索此 SKUID/产品 ID」= 填筛选并立即搜索。**动作栏一排**：全部申请运单号 / 移入待打单 / 申请运单号 / 获取面单 + 搜索/重置 + 右侧「下单时间排序 / 导入导出（导出 CSV）」。**页面 = 固定高度 flex 列 + 列表区内部滚动**（`height: calc(100vh - 150px)`，超长时增高不裁内容），底部栏（全选/反选/条数 + 分页 + 条数/页，**默认 20**）因此永远钉在可视区底端。表头 `Typography.Title level={5}`（16px，比正文大一档）+ 产品信息左侧全选 checkbox（部分选中 = indeterminate 半选）。字号走组件库标准体系（ConfigProvider 作用域 token：正文 14 / small 组件 12 / 表头 16——中台全局主题基准 16px 过大，别直接继承）。
- **面单获取（官方「下载面单」链路实测，不触发打印）**：① `POST /api/order/package/createPrintDownloadPerformanceLog`（form `opOrderPackageIds[i]`+`printType=requestDownWaybill`）拿 `printDownloadPerformanceLogId` → ② `POST /api/order/waybill/getWaybillPdfUrl`（form ids+`isNewVersion=2`+logId）拿 `{url, taskId}` → ③ `GET url`（`/api/order/waybill/pdf?taskId=`）轮询任务结果拿 `filename/pdfAndZipOssPath/successOpOrderPackageIds` → ④ **拼官方下载地址**（实测自前端包 `hooks-DPjIJZ94.js` 的 `downloadSuccessPackage`：`${Jd}?filename=&fileOssPath=&isInline=`，`Jd`=`/api/order/waybill/downloadFileByNameAndUrl`）——`isInline=1` 浏览器内联预览（可直接打印），**别把 ③ 的轮询 URL 当下载地址**（只回 JSON）。**旧 `getWaybillPdfBase64` 已服务端下线**；面单字节由浏览器打开下载地址承接（带 erp Cookie 同域）。**「面单已打印」标记（实测 2026-12）**：`gmtPrintWaybill` 由**绩效日志 `printType=requestPrintWaybill`** 写入（同一接口 `createPrintDownloadPerformanceLog` 换 printType 即可，成功回 `printDownloadPerformanceLogId`）——`printType` 枚举：`requestDownWaybill`（下载）/ `requestPrintWaybill`（打印）/ `downloadAssemblyList` / `printWaybillAndAssemblyList`；获取面单成功后补一条 `requestPrintWaybill` 日志，页面重新查询即可见「面单已打印」标记。**坑**：`updateOpOrderPackagesWaybillPrint` 是**清打印记录**的（调了标记就没了），`addOpOrderPackagePrintTask` 必须带合法 `printType`。任务查询/创建接口在 `/api/order/waybill/` 前缀（GET 任务列表、POST 建任务），别用 `/api/platform/tiktok/...` 前缀（空响应）。

### 发货预报 / 大包（妙手「TikTok 发货预报」页）

- 接口基址 `/api/platform/tiktok/order/big_bag`（form-urlencoded，官方 axios 用 `qs.stringify`，嵌套数组按 `[i]` 编码；`referer` 带 `/purchase/tiktokBigBag/index`）。链路由 `hub/erporders.js` 封装，`hub/server.js` 提供 `/api/orders/forecast`（`mode=check|selected|all`）、`/api/orders/big-bags`、`/api/orders/big-bag-label`。
- 待组包查询 `searchWaitAddToBigBagOrderPackageInfoList`：必须带 `page=1&pageSize=50` + `containOrderPackageIdList[i]`（50/批），否则返回 `total` 有值但 `orderPackageInfoList` 为空。官方校验：未被组包 / 跨境（`isCb=1`）/ RTS（`platformPackageStatus=PROCESSING`）/ 支持站点 / 有 `waybillOssPath`。
- 预报 `batchAddBigBag`：`{handoverMethodDetail:'3', isSubmit:1, bigBagList:[{globalShopId, site, opOrderPackageIds, shippingProviderId:'7241159984803743490'}], uniqueTaskId}`，`site` 按官方站点类型 `GB` / `SG_MY_TH_PH_VN_JP` / `DE_FR_IT_ES` 分组（每组上限 5000 包裹）；`uniqueTaskId` = `crypto.randomUUID()`（官方 `zl()`）。`getBatchAddBigBagProcess?uniqueTaskId=` 轮询到 `process==100`；返回大包单号用 `searchBigBagList`（`appBigBagSn` + `appBigBagSnRp:'eq'`）按店铺分组回查。
- 交接单优先 `batchPrintWaybill`（`tiktokBigBagIds[i]`）返回 `pdfBase64`，个别旧大包报「交接单有误」时回退大包 `waybillUrl` 签名 PDF；中台代理字节，前端 `fetchPdfBlobUrl` + `printBlobUrl`（隐藏 iframe + `print()`）**一键直达打印预览，无 Modal 预览步骤**。预报只做一次，`mode=check` 只核对零遗漏、不写数据。
- 大包列表与计数（中台「发货预报」主 Tab）：`POST searchBigBagList` 固定 `appStatus:''` 查全部（不做状态 Tab 筛选），`hasPrint`：`1`/`0`，`gmtType`：`gmt_create`/`gmt_submit`/`gmt_out_storage`/`gmt_print`，`sortField:'gmt_create'&sortType:'desc'` 才按新到旧；`GET getAppStatusAndCountMap` + `getGlobalShopIdCountList` 给主 Tab 与店铺计数。该 Tab 只读 + 打印交接单，**不提供打印面单功能**。**实测坑**：`gmtFrom/gmtTo` 必须与 `gmtType` 同传才生效；`sites` 必须与 `globalShopId` 同传否则「服务器内部错误」，且 `sites` 吃国家码（`TH`/`GB`…，不是 `SG_MY_TH_PH_VN_JP` 分组码，传分组码返回 0）；`searchBigBagList` 每条带 `packageList[]`（`packageId/appPackageNo/platformOrderSn/logisticsNo/isShipped`）。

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

## 新订单提醒（中台全局）

- 后端：`hub/erporders.js` 的 `fetchOrderTipMsgs` 轮询妙手 `POST /api/order/purchase/checkRsyncOrderTipMsg`（`hub/server.js` 每 20 秒，`NOMO_ORDER_TIP_POLL_MS` 最小 10s，仅内存不写库），只取 `source=new_order`；按 `orderTipMsgId` 去重，首次成功拉取只记为已见、只提醒最近 2 分钟内的订单，之后新出现的通过 SSE `new-order-tip` 推送。端点 `GET /api/orders/new-tips`（不传 `since` 只返回基线序号）；中台重启 seq 归零，响应带 `bootId` 供前端识别。
- 前端：`hub/web/src/components/NewOrderNotifier.tsx` 挂在 `TopBar.tsx` 的 `WorkspaceShell`；`notification.useNotification({ placement:'topRight', top:56, maxCount:5 })`，`duration:0` 不自动关闭，展示店铺 / 订单号 / 时间；自己维护队列，超过 5 条先 `destroy` 最旧的一条（先进先出）。SSE 实时接收 + 每 15 秒轮询 `since` 补漏（只弹 10 分钟内未读）；sessionStorage 存 `nomo:new-order-tip-seq` / `nomo:new-order-tip-boot`，无序号时只取基线不弹旧提醒。

## 安全

- 不要提交 `erp_cookies.json`、`*.db`、飞书 Webhook、App Secret、账号密码或任何登录态。
- 提交前检查 `git status` 与 `git diff`；发布前确认 `main` 不包含仅本机使用的文件。
