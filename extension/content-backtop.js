// 卖家后台页面右下角「返回顶部」按钮
// 距顶部超过安全距离（300px）才渐显；点击平滑回到顶部
(() => {
  if (window.__ttsBackTop) return;
  window.__ttsBackTop = true;

  const SAFE = 300;

  const host = document.createElement('div');
  host.id = 'tts-backtop-host';
  host.style.cssText = 'position:fixed;right:18px;bottom:24px;z-index:2147482000;pointer-events:none;';
  const shadow = host.attachShadow({ mode: 'open' });
  shadow.innerHTML = `
    <style>
      button {
        width: 44px; height: 44px; border: 0; border-radius: 50%;
        background: #7c3aed; color: #fff; cursor: pointer;
        display: flex; align-items: center; justify-content: center;
        box-shadow: 0 6px 18px rgba(0, 0, 0, .18);
        opacity: 0; transform: translateY(10px); pointer-events: none;
        transition: opacity .28s ease, transform .28s ease, filter .15s ease;
        padding: 0; margin: 0; font: inherit; -webkit-tap-highlight-color: transparent;
      }
      button.on { opacity: 1; transform: translateY(0); pointer-events: auto; }
      button:hover { filter: brightness(1.06); }
      button:active { transform: scale(.95); }
      svg { display: block; }
    </style>
    <button type="button" title="返回顶部" aria-label="返回顶部">
      <svg width="21" height="21" viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <path d="M12 19V5M6 11l6-6 6 6" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>
      </svg>
    </button>`;

  const btn = shadow.querySelector('button');
  let scroller = null;
  let shown = false;

  function show(on) {
    if (on === shown) return;
    shown = on;
    btn.classList.toggle('on', on);
  }

  function update(top) {
    show((Number(top) || 0) > SAFE);
  }

  function onScroll(e) {
    const t = e.target;
    if (t === document || t === window || t === document.documentElement || t === document.body) {
      update(window.scrollY || document.documentElement.scrollTop || document.body.scrollTop || 0);
      return;
    }
    if (t && t.nodeType === 1) {
      if (t.scrollTop > 0) scroller = t;
      update(t.scrollTop);
    }
  }

  window.addEventListener('scroll', onScroll, true);
  document.addEventListener('scroll', onScroll, true);

  function init() {
    const se = document.scrollingElement || document.documentElement;
    update(window.scrollY || (se && se.scrollTop) || 0);
  }
  init();

  // 页面有独立的滚动容器时，点按钮前找一下当前滚动位置最大的容器
  function findScroller() {
    if (scroller && scroller.scrollTop > 0) return scroller;
    const se = document.scrollingElement;
    let best = null;
    for (const el of document.querySelectorAll('div, main, section')) {
      if (el.scrollTop > 0 && el.scrollHeight > el.clientHeight + 40) {
        if (!best || el.scrollTop > best.scrollTop) best = el;
      }
    }
    if (best) return best;
    return se && se.scrollTop > 0 ? se : null;
  }

  btn.addEventListener('click', () => {
    const el = findScroller();
    if (el && el !== document.scrollingElement) {
      try {
        el.scrollTo({ top: 0, behavior: 'smooth' });
        return;
      } catch (e) {
        /* fall through */
      }
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  });

  document.documentElement.appendChild(host);
})();
