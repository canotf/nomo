// 商机中心(/product/opportunity)表格视图
// 隐藏官方卡片流，改为「表格 + 手动分页」：直连 seller_product_opportunity/seller/lead/list，
// 把接口里官方没展示的数据（搜索次数、在售商品、GMV、订单、潜力分等）全部铺出来。
// 请求由 content-opportunity-main.js 在 MAIN world 代发；翻译走后台（见 background-v10.js opp-translate）。
(() => {
  if (window.__nomoOpportunity) return;
  window.__nomoOpportunity = true;

  /* ================= 常量 ================= */
  const API_BASE =
    'https://api16-normal-sg.tiktokshopglobalselling.com/api/v1/product/oc/seller_product_opportunity/seller/lead/list';
  const PAGE_SIZES = [20, 50, 100];
  const DEFAULT_SIZE = 20;
  const TOTAL_CAP = 500; // 接口 total_product_count 上限
  const THB_CNY = 0.2; // 泰铢→人民币 近似汇率，仅展示参考

  // 各 Tab 的请求体（实测自官方页面实际请求）
  const TABS = [
    {
      key: 'high_potential_products',
      label: '高潜力商品',
      make: (p, s) => ({
        opportunity_type: 3,
        tab_code_filter: ['high_potential_products'],
        use_like: false,
        sort_field: 27,
        tab: 'high_potential_products',
        page_number: p,
        page_size: s,
        traffic_source: 'seller_organic',
      }),
    },
    {
      key: 'trending_keywords',
      label: '热门关键词',
      make: (p, s) => ({
        opportunity_type: 2,
        tab_code_filter: ['trending_keywords'],
        use_like: false,
        sort_field: 1,
        tab: 'trending_keywords',
        page_number: p,
        page_size: s,
        traffic_source: 'seller_organic',
      }),
    },
    {
      key: 'low_competition_category',
      label: '低竞争类目',
      make: (p, s) => ({
        opportunity_type: 4,
        tab_code_filter: ['low_competition_category'],
        use_like: false,
        sort_field: 1,
        tab: 'low_competition_category',
        page_number: p,
        page_size: s,
        traffic_source: 'seller_organic',
      }),
    },
    {
      key: 'liked',
      label: '我的收藏',
      make: (p, s) => ({
        opportunity_type: 3,
        tab_code_filter: ['high_potential_products'],
        use_like: true,
        sort_field: 1,
        page_number: p,
        page_size: s,
        traffic_source: 'seller_organic',
      }),
    },
    {
      key: 'all',
      label: '全部',
      make: (p, s) => ({
        opportunity_type_list: [3, 2, 4],
        tab_code_filter: [],
        use_like: false,
        sort_field: 27,
        tab: 'all',
        page_number: p,
        page_size: s,
        traffic_source: 'seller_organic',
      }),
    },
  ];

  // 数据列：key=接口字段（服务端 sort_field 枚举未知，不做排序）
  const COLS = [
    { key: 'priceLow', label: '价格' },
    { key: 'search_volume', label: '搜索次数' },
    { key: 'online_products', label: '在售商品' },
    { key: 'l30d_sales_volume', label: '近30天销量' },
    { key: 'order', label: '订单数' },
    { key: 'gmv', label: 'GMV', accent: true },
    { key: 'gmv_l30d', label: '近30天GMV' },
    { key: 'potential_score', label: '潜力分' },
  ];

  /* ================= 状态 ================= */
  const state = {
    tab: TABS[0],
    page: 1,
    pageSize: DEFAULT_SIZE,
    total: 0,
    rows: [],
    loading: false,
    error: '',
    translate: true,
    sellerId: '',
    region: 'TH',
    enabled: true,
  };

  /* ================= 工具 ================= */
  const esc = (s) =>
    String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const num = (v) => {
    const n = parseFloat(String(v == null ? '' : v).replace(/[^0-9.\-]/g, ''));
    return isNaN(n) ? 0 : n;
  };
  const cny = (v) => {
    const n = num(v);
    if (!n) return '';
    const c = n * THB_CNY;
    return '(¥' + (c >= 10000 ? (c / 10000).toFixed(2) + '万' : c.toFixed(2)) + ')';
  };

  // MAIN world 请求桥
  const pending = new Map();
  let reqSeq = 0;
  window.addEventListener('message', (ev) => {
    if (ev.source !== window) return;
    const d = ev.data;
    if (!d || d.__tts !== 'tts-opportunity-api-result') return;
    const p = pending.get(d.reqId);
    if (p) {
      pending.delete(d.reqId);
      p(d);
    }
  });

  function apiUrl() {
    const q = new URLSearchParams({
      locale: 'zh-CN',
      language: 'zh-CN',
      oec_seller_id: state.sellerId,
      seller_id: state.sellerId,
      aid: '6556',
      app_name: 'i18n_ecom_shop',
    });
    return API_BASE + '?' + q.toString();
  }

  function api(body) {
    return new Promise((resolve, reject) => {
      const reqId = 'nomo-opp-' + ++reqSeq + '-' + Date.now();
      pending.set(reqId, (d) => (d.ok && d.json ? resolve(d.json) : reject(new Error(d.error || d.text || 'HTTP ' + d.status))));
      window.postMessage(
        { __tts: 'tts-opportunity-api', reqId, url: apiUrl(), method: 'POST', headers: { 'x-tt-oec-region': state.region }, body },
        '*'
      );
      setTimeout(() => {
        if (pending.has(reqId)) {
          pending.delete(reqId);
          reject(new Error('请求超时'));
        }
      }, 30000);
    });
  }

  // seller_id：优先读卖家后台 Cookie（同 lib/shop.js 的来源）
  function loadSellerId() {
    return new Promise((resolve) => {
      try {
        if (!chrome.cookies || !chrome.cookies.get) return resolve('');
        chrome.cookies.get({ url: 'https://seller.tiktokshopglobalselling.com/', name: 'oec_seller_id_unified_seller_env' }, (c) => {
          const v = c && /^\d{8,}$/.test(String(c.value || '')) ? String(c.value) : '';
          resolve(v);
        });
      } catch (e) {
        resolve('');
      }
    });
  }

  /* ================= 翻译（走后台，免 CORS） ================= */
  const transCache = new Map();
  try {
    chrome.storage.local.get('oppTranslateCache', (v) => {
      const c = (v && v.oppTranslateCache) || {};
      for (const k of Object.keys(c)) transCache.set(k, c[k]);
    });
  } catch (e) {
    /* 无 storage 时只用内存缓存 */
  }

  function saveTransCache() {
    try {
      const obj = {};
      let i = 0;
      for (const [k, v] of transCache) {
        if (i++ > 3000) break;
        obj[k] = v;
      }
      chrome.storage.local.set({ oppTranslateCache: obj });
    } catch (e) {
      /* 忽略 */
    }
  }

  function translateBatch(texts) {
    return new Promise((resolve) => {
      try {
        chrome.runtime.sendMessage({ type: 'opp-translate', texts }, (r) => {
          resolve(r && r.ok ? r.texts : null);
        });
      } catch (e) {
        resolve(null);
      }
    });
  }

  async function runTranslate() {
    if (!state.translate) return;
    const need = state.rows.filter((r) => r.lead_name && !transCache.get(r.lead_id)).map((r) => ({ id: r.lead_id, text: r.lead_name }));
    for (let i = 0; i < need.length; i += 20) {
      const part = need.slice(i, i + 20);
      const out = await translateBatch(part.map((x) => x.text));
      if (!out) return; // 后台不可用/失败，保留原文
      part.forEach((x, j) => {
        if (out[j]) transCache.set(x.id, out[j]);
      });
      saveTransCache();
      applyTranslate();
    }
  }

  function applyTranslate() {
    if (!state.translate) return;
    document.querySelectorAll('.nomo-opp-name[data-lead]').forEach((el) => {
      const zh = transCache.get(el.getAttribute('data-lead'));
      if (zh) {
        if (!el.getAttribute('data-orig')) el.setAttribute('data-orig', el.textContent);
        el.textContent = zh;
        el.classList.add('nomo-opp-translated');
      }
    });
  }

  /* ================= 数据 ================= */
  async function fetchPage() {
    state.loading = true;
    state.error = '';
    renderBody();
    try {
      const body = state.tab.make(state.page, state.pageSize);
      const j = await api(body);
      if (!j || j.code !== 0) {
        throw new Error('接口返回 code=' + (j && j.code) + ' ' + ((j && j.message) || ''));
      }
      state.rows = Array.isArray(j.data) ? j.data : [];
      state.total = num(j.total_product_count) || state.rows.length;
      state.loading = false;
      renderBody();
      runTranslate();
    } catch (e) {
      state.loading = false;
      state.error = String((e && e.message) || e);
      renderBody();
    }
  }

  /* ================= 图片放大 ================= */
  let lightbox = null;
  function onLightboxKey(e) {
    if (e.key === 'Escape') closeLightbox();
  }
  function openLightbox(url) {
    if (!url) return;
    if (!lightbox) {
      lightbox = document.createElement('div');
      lightbox.className = 'nomo-opp-lightbox';
      lightbox.addEventListener('click', closeLightbox);
      document.body.appendChild(lightbox);
    }
    lightbox.innerHTML = `<img src="${esc(url)}" alt=""/>`;
    lightbox.style.display = 'flex';
    document.addEventListener('keydown', onLightboxKey);
  }
  function closeLightbox() {
    if (lightbox) lightbox.style.display = 'none';
    document.removeEventListener('keydown', onLightboxKey);
  }

  /* ================= 样式 ================= */
  const CSS = `
  .nomo-opp-panel{position:fixed;right:0;bottom:0;background:#fff;z-index:999;overflow:hidden;display:flex;flex-direction:column;padding:16px 20px 12px;font-size:13px;color:#1f2329;line-height:1.5}
  .nomo-opp-panel *{box-sizing:border-box}
  .nomo-opp-toolbar{display:flex;align-items:center;gap:12px;flex-wrap:wrap;margin-bottom:10px;flex:none}
  .nomo-opp-title{font-size:16px;font-weight:700}
  .nomo-opp-tabs{display:flex;gap:6px;flex-wrap:wrap}
  .nomo-opp-tab{padding:5px 14px;border:1px solid #e5e6eb;border-radius:16px;cursor:pointer;font-size:13px;background:#fff;white-space:nowrap}
  .nomo-opp-tab:hover{border-color:#7c3aed;color:#7c3aed}
  .nomo-opp-tab.on{background:#7c3aed;border-color:#7c3aed;color:#fff;font-weight:600}
  .nomo-opp-right{margin-left:auto;display:flex;align-items:center;gap:12px}
  .nomo-opp-switch{display:inline-flex;align-items:center;gap:6px;cursor:pointer;user-select:none;font-size:13px;color:#646a73}
  .nomo-opp-switch input{appearance:none;width:34px;height:18px;border-radius:9px;background:#d0d3d9;position:relative;cursor:pointer;outline:none;border:none;margin:0}
  .nomo-opp-switch input:checked{background:#7c3aed}
  .nomo-opp-switch input::after{content:'';position:absolute;top:2px;left:2px;width:14px;height:14px;border-radius:50%;background:#fff;transition:left .15s}
  .nomo-opp-switch input:checked::after{left:18px}
  .nomo-opp-btn{padding:5px 14px;border:1px solid #e5e6eb;border-radius:6px;background:#fff;cursor:pointer;font-size:13px;color:#1f2329}
  .nomo-opp-btn:hover{border-color:#7c3aed;color:#7c3aed}
  .nomo-opp-btn.primary{background:#7c3aed;border-color:#7c3aed;color:#fff}
  .nomo-opp-btn.primary:hover{background:#6d28d9}
  .nomo-opp-meta{color:#8f959e;font-size:12px;margin-bottom:10px;flex:none}
  .nomo-opp-table-wrap{border:1px solid #e5e6eb;border-radius:8px;overflow:auto;flex:1;min-height:0}
  .nomo-opp-table{border-collapse:collapse;width:100%;min-width:1480px}
  .nomo-opp-table th{position:sticky;top:0;background:#f7f8fa;font-weight:600;font-size:13px;padding:10px 8px;text-align:left;border-bottom:1px solid #e5e6eb;white-space:nowrap;z-index:2}
  .nomo-opp-table th.accent{color:#7c3aed}
  .nomo-opp-table td{padding:10px 8px;border-bottom:1px solid #f2f3f5;vertical-align:top}
  .nomo-opp-table tbody tr:hover{background:#faf7ff}
  .nomo-opp-idx{color:#8f959e;font-size:12px;width:40px}
  .nomo-opp-goods{display:flex;gap:10px;min-width:320px;max-width:420px}
  .nomo-opp-thumb{width:64px;height:64px;border-radius:6px;object-fit:cover;background:#f2f3f5;flex:none;cursor:zoom-in}
  .nomo-opp-name{font-size:13px;line-height:1.45;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;word-break:break-word}
  .nomo-opp-name.nomo-opp-translated{color:#1f2329}
  .nomo-opp-price{font-weight:700;font-size:13px;margin-top:3px;color:#f04142}
  .nomo-opp-tags{margin-top:4px;display:flex;gap:4px;flex-wrap:wrap}
  .nomo-opp-tag{font-size:12px;padding:1px 6px;border-radius:4px;background:#f2f3f5;color:#646a73}
  .nomo-opp-tag.cate{background:#f5f3ff;color:#7c3aed}
  .nomo-opp-tag.good{background:#e8f7ee;color:#16a34a}
  .nomo-opp-tag.score{background:#fff7e8;color:#d97706}
  .nomo-opp-num{font-size:13px;font-weight:600;white-space:nowrap}
  .nomo-opp-sub{font-size:12px;color:#8f959e;margin-top:2px;white-space:nowrap}
  .nomo-opp-gmv{color:#f04142}
  .nomo-opp-act{white-space:nowrap}
  .nomo-opp-gen{margin-left:6px;font-size:12px;padding:3px 10px;border:1px solid #7c3aed;border-radius:6px;color:#7c3aed;background:#fff;cursor:pointer}
  .nomo-opp-gen:hover{background:#7c3aed;color:#fff}
  .nomo-opp-gen[disabled]{border-color:#e5e6eb;color:#c0c4cc;cursor:not-allowed;background:#fff}
  .nomo-opp-status{padding:40px 0;text-align:center;color:#8f959e;font-size:13px}
  .nomo-opp-status.err{color:#f04142}
  .nomo-opp-skel{height:16px;border-radius:4px;background:linear-gradient(90deg,#f2f3f5 25%,#e9eaed 37%,#f2f3f5 63%);background-size:400% 100%;animation:nomo-opp-shine 1.2s ease infinite}
  @keyframes nomo-opp-shine{0%{background-position:100% 0}100%{background-position:0 0}}
  .nomo-opp-pager{display:flex;align-items:center;gap:10px;margin-top:12px;flex-wrap:wrap;flex:none}
  .nomo-opp-pager .grow{flex:1}
  .nomo-opp-page{min-width:28px;height:28px;padding:0 8px;border:1px solid #e5e6eb;border-radius:6px;background:#fff;cursor:pointer;font-size:13px;color:#1f2329}
  .nomo-opp-page:hover{border-color:#7c3aed;color:#7c3aed}
  .nomo-opp-page.on{background:#7c3aed;border-color:#7c3aed;color:#fff}
  .nomo-opp-page[disabled]{color:#c0c4cc;cursor:not-allowed}
  .nomo-opp-dots{color:#8f959e;padding:0 2px}
  .nomo-opp-select,.nomo-opp-jump input{height:28px;border:1px solid #e5e6eb;border-radius:6px;padding:0 8px;font-size:13px;color:#1f2329;background:#fff}
  .nomo-opp-jump{display:flex;align-items:center;gap:6px;color:#646a73;font-size:13px}
  .nomo-opp-jump input{width:52px;text-align:center}
  .nomo-opp-lightbox{position:fixed;inset:0;background:rgba(0,0,0,.72);z-index:2147483000;display:flex;align-items:center;justify-content:center;cursor:zoom-out}
  .nomo-opp-lightbox img{max-width:92vw;max-height:92vh;border-radius:10px;box-shadow:0 12px 48px rgba(0,0,0,.55);background:#fff}
  .nomo-opp-pill{position:fixed;bottom:24px;right:24px;z-index:999;display:flex;align-items:center;gap:8px;background:#fff;border:1px solid #e5e6eb;border-radius:20px;padding:6px 14px;box-shadow:0 4px 16px rgba(0,0,0,.12);font-size:13px;color:#646a73}
  `;

  /* ================= 渲染 ================= */
  let panel = null;

  function contentOffsets() {
    let left = 200;
    let top = 56;
    try {
      // 侧边栏：拿 sidebar-item-link 往上找容器，或按文本兜底
      const link = document.querySelector('.sidebar-item-link');
      let side = link;
      while (side && side.getBoundingClientRect().width < 150) side = side.parentElement;
      if (side && side.getBoundingClientRect().width < 320) {
        left = Math.ceil(side.getBoundingClientRect().right) + 4;
      } else {
        const cand = [...document.querySelectorAll('div,nav,aside')].filter((e) => {
          const r = e.getBoundingClientRect();
          return (e.innerText || '').includes('合规中心') && r.height > 300 && r.width > 100 && r.width < 320;
        });
        if (cand.length) left = Math.ceil(Math.min(...cand.map((e) => e.getBoundingClientRect().right))) + 4;
      }
    } catch (e) {
      /* 用默认值 */
    }
    try {
      // 顶栏：贴顶且横跨整宽的窄条
      const bars = [...document.querySelectorAll('div,header')].filter((e) => {
        const r = e.getBoundingClientRect();
        return r.top <= 2 && r.height >= 40 && r.height <= 88 && r.width > 800;
      });
      if (bars.length) top = Math.ceil(Math.max(...bars.map((e) => e.getBoundingClientRect().bottom))) + 4;
    } catch (e) {
      /* 用默认值 */
    }
    return { left, top };
  }

  function injectStyle() {
    if (document.getElementById('nomo-opp-style')) return;
    const style = document.createElement('style');
    style.id = 'nomo-opp-style';
    style.textContent = CSS;
    document.documentElement.appendChild(style);
  }

  // 模式切换：隐藏数据(表格) ↔ 默认页面(官方)；写入后由 storage.onChanged 统一刷新页面生效
  function setMode(on) {
    try {
      chrome.storage.local.set({ oppTableView: !!on });
    } catch (e) {
      location.reload();
    }
  }

  let pill = null;
  function mountModePill() {
    if (pill || state.enabled) return;
    injectStyle();
    pill = document.createElement('div');
    pill.className = 'nomo-opp-pill';
    pill.innerHTML = '<label class="nomo-opp-switch" style="margin:0"><input type="checkbox" id="nomo-opp-mode-pill"/>开启隐藏数据</label>';
    document.body.appendChild(pill);
    pill.querySelector('#nomo-opp-mode-pill').addEventListener('change', (e) => {
      if (e.target.checked) setMode(true);
    });
  }

  function mount() {
    if (panel || !state.enabled) return;
    injectStyle();
    panel = document.createElement('div');
    panel.className = 'nomo-opp-panel';
    const { left, top } = contentOffsets();
    panel.style.left = left + 'px';
    panel.style.top = top + 'px';
    document.body.appendChild(panel);
    renderAll();
    fetchPage();
  }

  function renderAll() {
    if (!panel) return;
    panel.innerHTML = `
      <div class="nomo-opp-toolbar">
        <div class="nomo-opp-title">商机中心 · 商品机会</div>
        <div class="nomo-opp-tabs">${TABS.map((t) => `<button class="nomo-opp-tab${t.key === state.tab.key ? ' on' : ''}" data-tab="${t.key}">${t.label}</button>`).join('')}</div>
        <div class="nomo-opp-right">
          <label class="nomo-opp-switch" title="关闭后恢复官方页面并刷新"><input type="checkbox" id="nomo-opp-mode" checked/>开启隐藏数据</label>
          <label class="nomo-opp-switch"><input type="checkbox" id="nomo-opp-trans" ${state.translate ? 'checked' : ''}/>一键翻译</label>
          <button class="nomo-opp-btn" id="nomo-opp-refresh">刷新</button>
        </div>
      </div>
      <div class="nomo-opp-meta" id="nomo-opp-meta"></div>
      <div class="nomo-opp-table-wrap">
        <table class="nomo-opp-table">
          <thead>
            <tr>
              <th class="nomo-opp-idx">#</th>
              <th>商品</th>
              ${COLS.map((c) => `<th class="${c.accent ? 'accent' : ''}">${c.label}</th>`).join('')}
              <th>操作</th>
            </tr>
          </thead>
          <tbody id="nomo-opp-tbody"></tbody>
        </table>
      </div>
      <div class="nomo-opp-pager" id="nomo-opp-pager"></div>
    `;
    panel.querySelectorAll('.nomo-opp-tab').forEach((b) =>
      b.addEventListener('click', () => {
        const t = TABS.find((x) => x.key === b.getAttribute('data-tab'));
        if (!t || t.key === state.tab.key) return;
        state.tab = t;
        state.page = 1;
        state.sortKey = null;
        state.sortDir = 0;
        panel.querySelectorAll('.nomo-opp-tab').forEach((x) => x.classList.toggle('on', x === b));
        fetchPage();
      })
    );
    panel.querySelector('#nomo-opp-refresh').addEventListener('click', fetchPage);
    panel.querySelector('#nomo-opp-mode').addEventListener('change', (e) => {
      if (!e.target.checked) setMode(false);
    });
    panel.querySelector('#nomo-opp-trans').addEventListener('change', (e) => {
      state.translate = !!e.target.checked;
      try {
        chrome.storage.local.set({ oppTranslate: state.translate });
      } catch (err) {
        /* 忽略 */
      }
      if (state.translate) {
        runTranslate();
      } else {
        panel.querySelectorAll('.nomo-opp-name[data-orig]').forEach((el) => {
          el.textContent = el.getAttribute('data-orig');
          el.classList.remove('nomo-opp-translated');
        });
      }
    });
    panel.querySelector('#nomo-opp-tbody').addEventListener('click', (e) => {
      const img = e.target.closest && e.target.closest('.nomo-opp-thumb[data-full]');
      if (img) openLightbox(img.getAttribute('data-full'));
    });
    renderBody();
    renderPager();
  }

  function renderBody() {
    if (!panel) return;
    const tbody = panel.querySelector('#nomo-opp-tbody');
    const meta = panel.querySelector('#nomo-opp-meta');
    if (!tbody) return;
    renderPager();

    const pages = Math.max(1, Math.ceil(state.total / state.pageSize));
    meta.textContent = state.loading
      ? '正在加载…'
      : state.error
        ? ''
        : `共 ${state.total} 条${state.total >= TOTAL_CAP ? '（接口上限 500）' : ''} · 第 ${state.page}/${pages} 页`;

    if (state.loading) {
      tbody.innerHTML = Array.from({ length: 6 })
        .map(
          () =>
            `<tr><td class="nomo-opp-idx"><div class="nomo-opp-skel" style="width:20px"></div></td>` +
            `<td><div class="nomo-opp-skel" style="width:320px"></div></td>` +
            COLS.map(() => `<td><div class="nomo-opp-skel" style="width:72px"></div></td>`).join('') +
            `<td><div class="nomo-opp-skel" style="width:48px"></div></td></tr>`
        )
        .join('');
      return;
    }

    if (state.error) {
      tbody.innerHTML = `<tr><td colspan="${COLS.length + 3}"><div class="nomo-opp-status err">加载失败：${esc(state.error)}　<button class="nomo-opp-btn" id="nomo-opp-retry">重试</button></div></td></tr>`;
      const retry = tbody.querySelector('#nomo-opp-retry');
      if (retry) retry.addEventListener('click', fetchPage);
      return;
    }

    if (!state.rows.length) {
      tbody.innerHTML = `<tr><td colspan="${COLS.length + 3}"><div class="nomo-opp-status">没有数据</div></td></tr>`;
      return;
    }

    tbody.innerHTML = state.rows
      .map((r, i) => {
        const idx = (state.page - 1) * state.pageSize + i + 1;
        const pic = (r.pic_url && r.pic_url[0]) || (r.high_resolution_pic_url && r.high_resolution_pic_url[0]) || '';
        const name = r.lead_name || '';
        const priceText = num(r.recommend_price_low) || num(r.recommend_price_high)
          ? `${r.curreny || '฿'}${r.recommend_price_low || '?'}-${r.recommend_price_high || '?'}`
          : r.display_price || '';
        const zhName = transCache.get(r.lead_id) || '';
        const tags = [];
        if (r.level1_cate_name) tags.push(`<span class="nomo-opp-tag cate">${esc(r.level1_cate_name)}</span>`);
        if (r.sku_names) tags.push(`<span class="nomo-opp-tag">规格 ${esc(String(r.sku_names).slice(0, 12))}</span>`);
        if (num(r.online_products) === 1) tags.push('<span class="nomo-opp-tag good">无竞争对手</span>');
        if (num(r.potential_score) > 0) tags.push(`<span class="nomo-opp-tag score">潜力 ${esc(r.potential_score)}</span>`);
        return `<tr>
          <td class="nomo-opp-idx">${idx}</td>
          <td>
            <div class="nomo-opp-goods">
              ${pic ? `<img class="nomo-opp-thumb" src="${esc(pic)}" data-full="${esc((r.high_resolution_pic_url && r.high_resolution_pic_url[0]) || pic)}" loading="lazy" referrerpolicy="no-referrer" alt=""/>` : '<div class="nomo-opp-thumb"></div>'}
              <div style="min-width:0">
                <div class="nomo-opp-name" data-lead="${esc(r.lead_id)}" title="${esc(name)}">${esc(zhName || name)}</div>
                <div class="nomo-opp-price">${esc(priceText)}</div>
                <div class="nomo-opp-tags">${tags.join('')}</div>
              </div>
            </div>
          </td>
          ${COLS.map((c) => renderCell(r, c)).join('')}
          <td class="nomo-opp-act">
            <button class="nomo-opp-gen" data-lead="${esc(r.lead_id)}">添加同款</button>
          </td>
        </tr>`;
      })
      .join('');

    tbody.querySelectorAll('.nomo-opp-gen').forEach((b) =>
      b.addEventListener('click', () => triggerNativeAdd(b.getAttribute('data-lead')))
    );
    applyTranslate();
  }

  function renderCell(r, c) {
    if (c.key === 'priceLow') {
      const t = num(r.recommend_price_low) || num(r.recommend_price_high) ? `${r.curreny || '฿'}${r.recommend_price_low || '?'}-${r.recommend_price_high || '?'}` : r.display_price || '-';
      return `<td><div class="nomo-opp-num">${esc(t)}</div>${cny(r.recommend_price_low) ? `<div class="nomo-opp-sub">${cny(r.recommend_price_low)}</div>` : ''}</td>`;
    }
    if (c.key === 'gmv' || c.key === 'gmv_l30d') {
      const v = r[c.key] || '-';
      return `<td><div class="nomo-opp-num ${c.key === 'gmv' ? 'nomo-opp-gmv' : ''}">${esc(v)}</div>${cny(v) ? `<div class="nomo-opp-sub">${cny(v)}</div>` : ''}</td>`;
    }
    if (c.key === 'online_products') {
      const cnt = r.online_product_seller_cnt_l30_format || '';
      return `<td><div class="nomo-opp-num">${esc(r[c.key] != null ? r[c.key] : '-')}</div>${cnt ? `<div class="nomo-opp-sub">卖家 ${esc(cnt)}</div>` : ''}</td>`;
    }
    const v = r[c.key];
    return `<td><div class="nomo-opp-num">${esc(v != null && v !== '' ? v : '-')}</div></td>`;
  }

  // 「添加同款」：优先模拟点击官方卡片的原生按钮（AGENTS.md：能模拟点击就不直接调接口）
  function triggerNativeAdd(leadId) {
    try {
      const row = state.rows.find((r) => String(r.lead_id) === String(leadId));
      const name = row && row.lead_name ? row.lead_name.slice(0, 24) : '';
      const btns = [...document.querySelectorAll('button, a')].filter((b) => /添加同款/.test(b.textContent || ''));
      let hit = null;
      if (name) hit = btns.find((b) => ((b.closest('div') && b.closest('div').parentElement && b.closest('div').parentElement.parentElement) || b).textContent.includes(name));
      if (!hit && btns.length) hit = btns[0];
      if (hit) {
        hit.click();
        return;
      }
    } catch (e) {
      /* 落到提示 */
    }
    alert('未找到官方「添加同款商品」按钮，请点右上角刷新后重试，或在官方视图操作。');
  }

  function renderPager() {
    if (!panel) return;
    const el = panel.querySelector('#nomo-opp-pager');
    if (!el) return;
    const pages = Math.max(1, Math.ceil(state.total / state.pageSize));
    const cur = state.page;
    // 页码窗口：当前页居中、最多 5 个连续页码 + 首尾页 + 省略号
    let start = Math.max(1, cur - 2);
    let end = Math.min(pages, start + 4);
    start = Math.max(1, end - 4);
    const nums = [];
    for (let p = start; p <= end; p++) nums.push(p);
    if (start > 1) nums.unshift(1);
    if (end < pages) nums.push(pages);
    const uniq = [...new Set(nums)].sort((a, b) => a - b);
    let html = `
      <span class="nomo-opp-sub">每页</span>
      <select class="nomo-opp-select" id="nomo-opp-size">
        ${PAGE_SIZES.map((s) => `<option value="${s}" ${s === state.pageSize ? 'selected' : ''}>${s}</option>`).join('')}
      </select>
      <button class="nomo-opp-page" data-page="${cur - 1}" ${cur <= 1 ? 'disabled' : ''}>‹</button>`;
    let last = 0;
    for (const p of uniq) {
      if (last && p - last > 1) html += '<span class="nomo-opp-dots">…</span>';
      html += `<button class="nomo-opp-page ${p === cur ? 'on' : ''}" data-page="${p}">${p}</button>`;
      last = p;
    }
    html += `
      <button class="nomo-opp-page" data-page="${cur + 1}" ${cur >= pages ? 'disabled' : ''}>›</button>
      <span class="grow"></span>
      <div class="nomo-opp-jump">跳至 <input id="nomo-opp-jump" type="number" min="1" max="${pages}" value="${cur}"/> 页</div>`;
    el.innerHTML = html;

    el.querySelector('#nomo-opp-size').addEventListener('change', (e) => {
      state.pageSize = parseInt(e.target.value, 10) || DEFAULT_SIZE;
      state.page = 1;
      fetchPage();
    });
    el.querySelectorAll('.nomo-opp-page[data-page]').forEach((b) =>
      b.addEventListener('click', () => {
        const p = parseInt(b.getAttribute('data-page'), 10);
        if (!p || p < 1 || p > pages || p === state.page) return;
        state.page = p;
        fetchPage();
        const wrap = panel.querySelector('.nomo-opp-table-wrap');
        if (wrap) wrap.scrollTop = 0;
      })
    );
    const jump = el.querySelector('#nomo-opp-jump');
    jump.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter') return;
      const p = parseInt(jump.value, 10);
      if (p && p >= 1 && p <= pages && p !== state.page) {
        state.page = p;
        fetchPage();
        const wrap = panel.querySelector('.nomo-opp-table-wrap');
        if (wrap) wrap.scrollTop = 0;
      }
    });
  }

  /* ================= 启动 ================= */
  (async () => {
    const st = await new Promise((resolve) => {
      try {
        chrome.storage.local.get(['oppTableView', 'oppTranslate'], resolve);
      } catch (e) {
        resolve({});
      }
    });
    state.enabled = st.oppTableView !== false;
    state.translate = st.oppTranslate !== false;
    state.sellerId = await loadSellerId();
    const m = location.search.match(/shop_region=([A-Z]{2})/i);
    state.region = m ? m[1].toUpperCase() : 'TH';

    if (state.enabled) {
      // SPA 环境：DOM 就绪后再挂载
      const boot = () => (document.body ? mount() : setTimeout(boot, 300));
      boot();
    } else {
      // 默认页面模式：只留一个浮标开关，随时切回隐藏数据
      const bootPill = () => (document.body ? mountModePill() : setTimeout(bootPill, 300));
      bootPill();
    }

    try {
      chrome.storage.onChanged.addListener((changes, area) => {
        if (area !== 'local') return;
        // 模式切换（页面开关或设置页）统一刷新页面生效
        if (changes.oppTableView) location.reload();
      });
    } catch (e) {
      /* 忽略 */
    }

    // 视口 / 侧边栏变化时重算面板位置
    window.addEventListener('resize', () => {
      if (!panel) return;
      const { left, top } = contentOffsets();
      panel.style.left = left + 'px';
      panel.style.top = top + 'px';
    });
  })();
})();
