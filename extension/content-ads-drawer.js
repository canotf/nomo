// 店铺广告「数据分析」抽屉加宽：官方默认 ~55% 宽，创意素材/指标列被挤得看不清
// 策略：页面出现「广告计划数据分析 / 商品数据分析」标题时，把所有「右贴边的宽面板」放宽到视口 80%，
// 再按标题向上找容器兜底；样式带 !important 防被官方 CSS 压回；穿透 Shadow DOM
(() => {
  if (window.__ttsAdsDrawer) return;
  window.__ttsAdsDrawer = true;

  // eslint-disable-next-line no-console
  console.log('[NOMO] 数据分析抽屉脚本 v2 已注入:', location.href);

  const WANTED = '100vw';
  const TITLES = ['广告计划数据分析', '商品数据分析'];

  // 穿透 open shadow root 的全量元素遍历
  function* allElements(root) {
    const nodes = root.querySelectorAll('*');
    for (const el of nodes) {
      yield el;
      if (el.shadowRoot) yield* allElements(el.shadowRoot);
    }
  }

  const forceSize = (el) => {
    el.style.setProperty('width', WANTED, 'important');
    el.style.setProperty('max-width', WANTED, 'important');
    const r = el.getBoundingClientRect();
    if (r.height < window.innerHeight * 0.9) {
      el.style.setProperty('height', '100vh', 'important');
      el.style.setProperty('max-height', '100vh', 'important');
    }
    el.dataset.ttsDrawerWiden = '1';
    // eslint-disable-next-line no-console
    console.log('[NOMO] 数据分析抽屉已加宽:', el.tagName, String(el.className || '').slice(0, 80));
  };

  function collect() {
    let titleHit = false;
    const panels = new Set();
    for (const el of allElements(document.body)) {
      // 标题命中（标题节点或包含标题的小节点）
      if (!titleHit) {
        const text = (el.textContent || '').trim();
        if (TITLES.some((t) => text === t || (text.includes(t) && text.length < t.length + 12))) titleHit = true;
      }
      // 右贴边、25~80vw 宽、过半屏高的定位面板 = 抽屉本体
      if (el.dataset.ttsDrawerWiden) continue;
      const cs = getComputedStyle(el);
      if (cs.position !== 'fixed' && cs.position !== 'absolute') continue;
      const r = el.getBoundingClientRect();
      if (r.width < window.innerWidth * 0.25 || r.width > window.innerWidth * 0.8) continue;
      if (r.height < window.innerHeight * 0.5) continue;
      if (r.right < window.innerWidth * 0.95) continue;
      panels.add(el);
    }
    return { titleHit, panels: [...panels] };
  }

  let last = 0;
  function apply() {
    const { titleHit, panels } = collect();
    if (!titleHit) return; // 只在数据分析抽屉出现时动手，避免影响其他页面
    for (const el of panels) forceSize(el);
  }

  const tick = () => {
    const now = Date.now();
    if (now - last < 300) return;
    last = now;
    apply();
  };
  setInterval(apply, 1000);
  try {
    new MutationObserver(tick).observe(document.documentElement, { childList: true, subtree: true });
  } catch (e) {
    /* ignore */
  }
  window.addEventListener('resize', apply);

  // 自诊断：出现标题 8 秒后仍没加宽过，把候选面板结构打到控制台便于排查
  setTimeout(() => {
    const { titleHit, panels } = collect();
    if (titleHit && !document.querySelector('[data-tts-drawer-widen]')) {
      // eslint-disable-next-line no-console
      console.log(
        '[NOMO] 标题已出现但未匹配到抽屉容器，候选面板:',
        panels.map((el) => `${el.tagName}.${String(el.className || '').slice(0, 60)} ${Math.round(el.getBoundingClientRect().width)}x${Math.round(el.getBoundingClientRect().height)}`)
      );
    }
    if (!titleHit) {
      // eslint-disable-next-line no-console
      console.log('[NOMO] 页面未发现「数据分析」标题，脚本待命中');
    }
  }, 8000);
})();
