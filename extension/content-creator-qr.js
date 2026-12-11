// 达人详情页：把「悬浮才显示」的二维码固定显示在二维码图标左侧
(() => {
  if (window.__ttsCreatorQr) return;
  window.__ttsCreatorQr = true;

  const TRIGGER = 'div[data-e2e="e460d013-b125-536c"]';
  const QR_SEL = 'img[alt="profile_qr_code"]';

  let trig = null;
  let host = null;
  let placing = 0;
  let cloned = false;

  function findTrigger() {
    const direct = document.querySelector(TRIGGER);
    if (direct) return direct;
    // 兜底：头部两个图标按钮里，第一个是二维码
    const cands = [...document.querySelectorAll('div.rounded-4.bg-neutral-bg2.p-4')];
    return cands.find((e) => e.querySelector('svg')) || null;
  }

  function place() {
    if (!host || !trig) return;
    const r = trig.getBoundingClientRect();
    const w = 182; // 160 图片 + 10*2 内边距 + 2 边框
    const left = Math.max(8, r.left - w - 12);
    const top = Math.max(8, r.top);
    const onDetail = location.pathname.includes('/affiliate/creator/detail');
    const visible = onDetail && r.width > 0 && r.top > 30 && r.bottom < window.innerHeight && r.left > w + 20;
    host.style.display = visible ? 'block' : 'none';
    host.style.left = `${left}px`;
    host.style.top = `${top}px`;
  }

  function tick() {
    if (!placing && host) placing = setInterval(place, 700);
  }

  function show(img) {
    if (host) host.remove();
    cloned = true;
    host = document.createElement('div');
    host.id = 'tts-creator-qr';
    host.style.cssText = 'position:fixed;z-index:2147482000;pointer-events:none;';

    const box = document.createElement('div');
    box.style.cssText =
      'background:#fff;border:1px solid #e5e7eb;border-radius:8px;padding:10px;box-shadow:0 8px 24px rgba(0,0,0,.14);';
    const i = img.cloneNode(true);
    i.removeAttribute('srcset');
    i.width = 160;
    i.height = 160;
    i.style.cssText = 'display:block;width:160px;height:160px;';
    i.alt = '二维码';
    box.append(i);
    host.append(box);
    document.body.appendChild(host);

    place();
    window.addEventListener('scroll', place, true);
    window.addEventListener('resize', place);
    tick();
  }

  function hover() {
    trig = findTrigger();
    if (!trig) return false;
    const r = trig.getBoundingClientRect();
    const opts = { bubbles: true, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2 };
    try {
      for (const type of ['pointerover', 'pointerenter', 'mouseover', 'mouseenter', 'mousemove']) {
        trig.dispatchEvent(new MouseEvent(type, opts));
      }
    } catch (e) {
      /* ignore */
    }
    return true;
  }

  function tryClone() {
    if (!hover()) return;
    let tries = 0;
    const iv = setInterval(() => {
      const img = document.querySelector(QR_SEL);
      if (img && img.src) {
        clearInterval(iv);
        show(img);
        // 关掉悬浮层，避免遮挡
        try {
          trig.dispatchEvent(new MouseEvent('mouseleave', { bubbles: true }));
          trig.dispatchEvent(new MouseEvent('mouseout', { bubbles: true }));
        } catch (e) {
          /* ignore */
        }
      } else if (++tries >= 25) {
        clearInterval(iv);
      }
    }, 300);
  }

  // 页面是 SPA，图标可能晚一点才渲染
  let n = 0;
  const wait = setInterval(() => {
    if (findTrigger()) {
      clearInterval(wait);
      tryClone();
    } else if (++n > 40) {
      clearInterval(wait);
    }
  }, 700);

  // 万一合成 hover 没打开浮层，用户手动 hover 时也能把二维码固定出来
  const watch = setInterval(() => {
    if (cloned) {
      clearInterval(watch);
      return;
    }
    if (!location.pathname.includes('/affiliate/creator/detail')) return;
    const img = document.querySelector(QR_SEL);
    if (img && img.src) {
      show(img);
      clearInterval(watch);
    }
  }, 1200);
})();
