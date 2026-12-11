# README 视觉素材

README 里的产品展示图由 `showcase.html` 渲染生成，方便后续修改数据、文案或配色后重新出图。

- `showcase.html`：使用真实的 `extension/popup.css` 搭出店铺面板，并模拟飞书评价卡片与妙手面单。
- `render.js`：用 `puppeteer-core` 以 2x 分辨率截图到 `docs/assets/showcase.png`。

```bash
npm install
node docs/mock/render.js

# Chrome 不在默认路径时：
CHROME_PATH=/path/to/chrome node docs/mock/render.js
```

> 图中的店铺名、订单号、评价内容均为演示数据。
