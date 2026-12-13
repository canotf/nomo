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
- 广告后台简洁模式：只保留概览、GMV Max、账单；导航可能是图标栏，按 href / aria / 位置识别，不要只依赖 innerText；SPA 切换页面后要重新应用。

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

## 安全

- 不要提交 `erp_cookies.json`、`*.db`、飞书 Webhook、App Secret、账号密码或任何登录态。
- 提交前检查 `git status` 与 `git diff`；发布前确认 `main` 不包含仅本机使用的文件。
