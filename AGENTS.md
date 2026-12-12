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

## 安全

- 不要提交 `erp_cookies.json`、`*.db`、飞书 Webhook、App Secret、账号密码或任何登录态。
- 提交前检查 `git status` 与 `git diff`；发布前确认 `main` 不包含仅本机使用的文件。
