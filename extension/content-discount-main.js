// 商品折扣任务执行器（MAIN world）
// 只在卖家后台页面里跑：创建折扣 → 等平台记录 → 立即终止。
// 关闭/刷新页面任务即结束（任务状态只存在页面里）。
(() => {
  if (window.__ttsDiscountRunner) return;
  window.__ttsDiscountRunner = true;

  const API = 'https://api16-normal-sg.tiktokshopglobalselling.com/api/v1';
  const APIV2 = 'https://api16-normal-sg.tiktokshopglobalselling.com/api/v2';
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  const state = {
    running: false,
    done: 0,
    failed: 0,
    target: 0,
    total: 0,
    current: '',
    lastError: '',
    startedAt: 0,
    finishedAt: 0,
    doneIds: [],
    log: [],
  };

  function post() {
    const payload = Object.assign({}, state, { log: state.log.slice(-40) });
    window.__ttsDiscountState = payload;
    window.postMessage({ __tts: 'tts-discount-state', state: payload }, '*');
  }

  function qs(seller) {
    return `locale=zh-CN&language=zh-CN&oec_seller_id=${seller}&seller_id=${seller}&aid=6556&app_name=i18n_ecom_shop`;
  }

  function newName() {
    const d = new Date(Date.now() + 8 * 3600 * 1000);
    const p = (n) => String(n).padStart(2, '0');
    return `折扣助手 ${d.getUTCFullYear()}/${d.getUTCMonth() + 1}/${d.getUTCDate()} ${p(d.getUTCHours())}:${p(d.getUTCMinutes())}:${p(d.getUTCSeconds())} ${Math.random()
      .toString(36)
      .slice(2, 6)}`.slice(0, 100);
  }

  async function postJson(url, body) {
    try {
      const r = await fetch(url, {
        method: 'POST',
        credentials: 'include',
        headers: { 'content-type': 'application/json', accept: 'application/json' },
        body: JSON.stringify(body),
      });
      const j = await r.json();
      return j && j.code === 0 ? j : null;
    } catch (e) {
      return null;
    }
  }

  /* ---------------- 候选商品（必须在 MAIN world 请求，隔离世界会 code 10000） ---------------- */
  async function searchProducts(seller, win) {
    const out = [];
    const seen = new Set();
    let offset = 0;
    let total = Infinity;
    for (let i = 0; i < 10; i++) {
      const body = {
        page_index: offset,
        page_size: 100,
        promotion_type: 4,
        pagination_type: 0,
        search_options: {
          search_with_exist_discount: { search_period: { start_time: String(win.start), end_time: String(win.end) } },
          with_abnormal_check: { seller_promotion_template: 2, period: { start_time: String(win.start), end_time: String(win.end) }, need_warning_info: false },
          recommended_info: { show_recommended_info: false },
        },
        promotion_type_detail: 11,
        search_scenario: 1,
      };
      const j = await postJson(`${APIV2}/promotion/search_products?${qs(seller)}`, body);
      if (!j) break;
      const ps = (j.data && j.data.products) || [];
      total = Number((j.data && j.data.total_count) || ps.length);
      for (const p of ps) {
        const id = String(p.product_id || '');
        if (id && !seen.has(id)) {
          seen.add(id);
          out.push(p);
        }
      }
      if (!ps.length || out.length >= total) break;
      offset += ps.length;
    }
    return out;
  }

  async function loadPromotions(seller, status = 1) {
    const all = [];
    const seen = new Set();
    for (let page = 0; page < 10; page++) {
      const j = await postJson(`${API}/promotion/list?${qs(seller)}`, { index: page, size: 100, status, promotion_type: 1 });
      if (!j) break;
      const ps = (j.data && j.data.promotions) || [];
      const total = Number((j.data && j.data.total_count) || 0);
      for (const p of ps) {
        const id = String(p.id || '');
        if (id && !seen.has(id)) {
          seen.add(id);
          all.push(p);
        }
      }
      if (!ps.length || all.length >= total) break;
    }
    return all;
  }

  async function promoProductIds(seller, promotionId) {
    const j = await postJson(`${API}/promotion/list_products?${qs(seller)}`, { promotion_id: promotionId });
    const items = (j && j.data && j.data.item_products) || [];
    return items.map((x) => String(x.product_id || '')).filter(Boolean);
  }

  async function buildCandidates(seller, win) {
    // 1) 先取「进行中」的商品折扣活动（promotion_type_detail=11 + status=2）及活动 ID
    const promos = await loadPromotions(seller, 2);
    const ongoing = promos.filter((p) => Number(p.promotion_type_detail) === 11);
    const ongoingIds = new Set(ongoing.map((p) => String(p.id || '')));

    // 2) 这些活动里的商品（精确兜底；接口有 effective_promotions 时也会用）
    const used = new Set();
    for (let i = 0; i < ongoing.length; i += 8) {
      const chunk = ongoing.slice(i, i + 8);
      const lists = await Promise.all(chunk.map((p) => promoProductIds(seller, p.id)));
      lists.forEach((ids) => ids.forEach((id) => used.add(id)));
    }

    // 3) 再取商品列表
    const products = await searchProducts(seller, win);
    if (!products.length) throw new Error('读取商品失败');

    return products
      .filter((p) => Number(p.product_status) === 4)
      .filter((p) => {
        const pid = String(p.product_id || '');
        if (!pid || used.has(pid)) return false;
        // 商品参加的活动中，只要命中「进行中的商品折扣活动」就算已参加
        const eff = p.effective_promotions || p.effectivePromotions || p.effective_promotion_list;
        if (Array.isArray(eff)) {
          for (const e of eff) {
            const id = String((e && (e.promotion_id || e.id || e.promotionId)) || e || '');
            if (id && ongoingIds.has(id)) return false;
          }
        }
        return true;
      })
      .map((p) => {
        const img = (p.image && ((p.image.thumb_url_list || [])[0] || (p.image.url_list || [])[0])) || '';
        return {
          id: String(p.product_id || ''),
          name: String(p.product_name || ''),
          price: String((p.sale_price_range && p.sale_price_range.lowest_price) || ''),
          stock: Number(p.inventory_quantity || 0),
          img,
        };
      });
  }

  // 创建 → 等平台记账 → 终止（终止后任务计数不会回退）
  async function oneRound(sellerId, productId, period) {
    const q = qs(sellerId);
    const body = {
      period: { start_time: String(period.start), end_time: String(period.end) },
      promotion_name: newName(),
      promotion_limit_dimension: 4,
      products_single_discount: [{ product_id: String(productId), discount_percentage: '1' }],
      check_overlap: true,
      check_strikethrough_price: false,
    };

    let id = '';
    try {
      const r = await fetch(`${API}/promotion/discount/create?${q}`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
      });
      const j = await r.json();
      id = String((j && j.data && j.data.promotion_id) || '');
      if (!id) return { ok: false, error: `创建失败 code=${(j && j.code) || 'ERR'}` };
    } catch (e) {
      return { ok: false, error: '创建请求失败' };
    }

    await sleep(1800);
    for (let i = 0; i < 4; i++) {
      try {
        const r = await fetch(`${API}/promotion/destroy?${q}`, {
          method: 'POST',
          credentials: 'include',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ promotion_id: id }),
        });
        const j = await r.json();
        if (j && j.code === 0) return { ok: true, id };
      } catch (e) {
        /* retry */
      }
      await sleep(1000);
    }
    // 终止失败也不影响计数（活动会在窗口结束后自动失效）
    return { ok: true, id, warn: '终止失败，活动结束时间会自动失效' };
  }

  async function run(payload) {
    const { sellerId, period, productId } = payload;
    const times = Math.max(0, Number(payload.target) || 0);
    for (let i = 0; i < times; i++) {
      if (!state.running) break;

      state.current = String(productId);
      post();

      const r = await oneRound(sellerId, productId, period);
      if (r.ok) {
        state.done = Number(state.done || 0) + 1;
        state.failed = 0;
        state.lastError = r.warn || '';
        state.doneIds.push(String(productId));
        state.log.push(`${new Date().toLocaleTimeString('zh-CN', { hour12: false })} 成功 ${productId}`);
      } else {
        state.failed = Number(state.failed || 0) + 1;
        state.lastError = r.error || '未知错误';
        state.log.push(`${new Date().toLocaleTimeString('zh-CN', { hour12: false })} 失败 ${productId} · ${state.lastError}`);
      }
      if (state.log.length > 80) state.log = state.log.slice(-60);

      if (state.failed >= 3) {
        state.running = false;
        state.lastError = '连续失败 3 次，任务已停止：' + state.lastError;
      }
      post();
      if (!state.running) break;
      await sleep(600);
    }

    if (state.done >= state.target) state.running = false;
    else if (state.running) {
      // 商品用完了但还没到目标数量
      state.lastError = `符合条件的商品不足（已创建 ${state.done}/${state.target}）`;
    }
    state.running = false;
    state.finishedAt = Date.now();
    state.current = '';
    post();
  }

  function start(payload) {
    if (state.running) return;
    Object.assign(state, {
      running: true,
      done: 0,
      failed: 0,
      target: Number(payload.target) || 0,
      total: Number(payload.target) || 0,
      current: '',
      lastError: '',
      startedAt: Date.now(),
      finishedAt: 0,
      doneIds: [],
      log: [],
    });
    post();
    run(payload);
  }

  window.addEventListener('message', (ev) => {
    if (ev.source !== window) return;
    const d = ev.data;
    if (!d || d.__tts !== 'tts-discount-cmd') return;
    if (d.cmd === 'start') start(d);
    else if (d.cmd === 'stop') {
      state.running = false;
      state.finishedAt = Date.now();
      state.current = '';
      post();
    } else if (d.cmd === 'status') post();
    else if (d.cmd === 'candidates') {
      buildCandidates(d.sellerId, d.win)
        .then((products) => {
          window.postMessage({ __tts: 'tts-discount-candidates', reqId: d.reqId, ok: true, products }, '*');
        })
        .catch((e) => {
          window.postMessage(
            { __tts: 'tts-discount-candidates', reqId: d.reqId, ok: false, error: String((e && e.message) || e) },
            '*'
          );
        });
    }
  });

  post();
})();
