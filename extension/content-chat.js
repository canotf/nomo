// 客户消息监听（卖家后台聊天页）：未读计数 → 扩展角标 + 提示音 + 立即邮件
(() => {
  if (window.__ttsChatWatch) return;
  window.__ttsChatWatch = true;

  const ENDPOINT = 'http://127.0.0.1:8787/api/chat/event';

  // 店铺名来自扩展识别结果（不再写死店铺）
  let shopLabel = '';
  function loadShop() {
    try {
      chrome.storage.local.get(['shopProfile', 'shopName'], (r) => {
        const p = r && r.shopProfile;
        shopLabel = (p && (p.shopName || p.sellerId)) || (r && r.shopName) || '';
      });
    } catch (e) {
      /* ignore */
    }
  }
  loadShop();
  try {
    chrome.storage.onChanged.addListener((changes, area) => {
      if (area === 'local' && (changes.shopProfile || changes.shopName)) loadShop();
    });
  } catch (e) {
    /* ignore */
  }

  function shopName() {
    return shopLabel || null;
  }

  function readNumber(sel) {
    const el = document.querySelector(sel);
    if (!el) return 0;
    const m = (el.innerText || '').match(/\d+/);
    return m ? Number(m[0]) : 0;
  }

  function snapshot() {
    const total = readNumber('[data-uid="menu.item_chat-v2-menu-UNREAD"] .p-menu-item-title-suffix');
    const rows = [];
    for (const row of document.querySelectorAll('div.pulse-library-infinite-scroll > *')) {
      const nameEl = row.querySelector('[data-testid="chat.chatroom.conversation_card_username"]');
      if (!nameEl) continue;
      const badgeEl = row.querySelector('.p-badge');
      const m = badgeEl && (badgeEl.innerText || '').match(/\d+/);
      const count = m ? Number(m[0]) : 0;
      if (count > 0) rows.push({ name: (nameEl.innerText || '').trim().slice(0, 40), count });
    }
    return { total, rows };
  }

  // ---- 提示音 ----
  let audioCtx = null;
  function ensureAudio() {
    if (!audioCtx) {
      try {
        audioCtx = new (window.AudioContext || window.webkitAudioContext)();
      } catch (e) {
        audioCtx = null;
      }
    }
    if (audioCtx && audioCtx.state === 'suspended') audioCtx.resume().catch(() => {});
    return audioCtx;
  }
  // 浏览器策略：没有用户交互时 AudioContext 会被挂起，这里在首次点击后解锁
  window.addEventListener('pointerdown', () => ensureAudio(), { once: true, capture: true });

  function beep() {
    const ctx = ensureAudio();
    if (!ctx) return;
    try {
      const now = ctx.currentTime;
      [0, 0.18].forEach((offset, i) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.value = i === 0 ? 880 : 1180;
        gain.gain.setValueAtTime(0.0001, now + offset);
        gain.gain.exponentialRampToValueAtTime(0.25, now + offset + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + offset + 0.15);
        osc.connect(gain).connect(ctx.destination);
        osc.start(now + offset);
        osc.stop(now + offset + 0.16);
      });
    } catch (e) {
      /* ignore */
    }
  }

  // ---- 上报 / 角标 ----
  let last = null;
  let lastPost = 0;

  async function report(snap) {
    const store = shopName();
    if (!store) return;
    try {
      chrome.runtime.sendMessage({ type: 'chat-badge', store, total: snap.total });
    } catch (e) {
      /* ignore */
    }
    if (Date.now() - lastPost < 5000) return;
    lastPost = Date.now();
    try {
      await fetch(ENDPOINT, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ store, rows: snap.rows, total: snap.total, at: Date.now() }),
      });
    } catch (e) {
      /* 服务端不在时忽略 */
    }
  }

  function tick() {
    const snap = snapshot();
    const sig = JSON.stringify([snap.total, snap.rows]);
    if (sig === last) return;
    const increased = !last || snap.total > (JSON.parse(last)[0] || 0);
    last = sig;
    if (increased && snap.total > 0) beep();
    report(snap);
  }

  let timer = null;
  const schedule = () => {
    if (timer) return;
    timer = setTimeout(() => {
      timer = null;
      tick();
    }, 800);
  };

  new MutationObserver(schedule).observe(document.documentElement, {
    subtree: true,
    childList: true,
    characterData: true,
    attributes: true,
    attributeFilter: ['class', 'data-uid'],
  });

  setInterval(tick, 15000);
  setTimeout(tick, 3000);
})();
