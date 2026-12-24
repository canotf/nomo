// 样品页「达人数据」：在达人所在行后面展开一行，展示销量/合作指标/视频/直播/粉丝和 3 个电商视频
// 只在「待审核」列表生效：其他 Tab 不放「详情」按钮、不展开面板，原生「全部展开/收起」保持可用
(() => {
  if (window.__ttsSampleDetail) return;
  window.__ttsSampleDetail = true;

  const API = 'https://api16-normal-sg.tiktokshopglobalselling.com/api/v1';
  const ui = {
    map: new Map(),
    mapPromise: null,
    open: new Map(),
    cache: new Map(),
    seq: 0,
    pending: new Map(),
    quickData: true,
    pendingTab: false,
    sorting: false,
  };

  try {
    chrome.storage.local.get('sampleQuickData', (v) => {
      ui.quickData = !v || v.sampleQuickData !== false;
    });
    chrome.storage.onChanged.addListener((changes, area) => {
      if (area !== 'local' || !changes.sampleQuickData) return;
      ui.quickData = changes.sampleQuickData.newValue !== false;
      if (!ui.quickData) closeAllDetails();
      decorateSort();
      decorateExpandTip();
    });
  } catch (e) {
    /* ignore */
  }

  function shop() {
    const u = new URL(location.href);
    return {
      seller: u.searchParams.get('shop_id') || '',
      region: u.searchParams.get('shop_region') || 'TH',
    };
  }

  function postApi(path, body) {
    const { seller, region } = shop();
    const qs = `locale=zh-CN&language=zh-CN&oec_seller_id=${seller}&user_language=zh-CN&shop_region=${region}&aid=6556&app_name=i18n_ecom_shop`;
    const url = `${API}${path}?${qs}`;
    return new Promise((resolve) => {
      const reqId = `r${++ui.seq}${Math.random().toString(36).slice(2, 5)}`;
      const timer = setTimeout(() => {
        ui.pending.delete(reqId);
        resolve(null);
      }, 20000);
      ui.pending.set(reqId, (d) => {
        clearTimeout(timer);
        resolve(d && d.ok && d.json && d.json.code === 0 ? d.json : null);
      });
      window.postMessage({ __tts: 'tts-sample-api', reqId, url, body }, '*');
    });
  }

  window.addEventListener('message', (ev) => {
    if (ev.source !== window) return;
    const d = ev.data;
    if (!d || d.__tts !== 'tts-sample-api-result') return;
    const p = ui.pending.get(d.reqId);
    if (p) {
      ui.pending.delete(d.reqId);
      p(d);
    }
  });

  async function buildMap() {
    for (let page = 1; page <= 4; page++) {
      const j = await postApi('/affiliate/sample/group/list', {
        tab: 10,
        cur_page: page,
        page_size: 100,
        search_params: [{ search_key: 1, search_type: 2, value: '' }],
        order_params: [{ order_key: 7, order_type: 2 }],
      });
      if (!j) continue;
      for (const g of j.agg_info || []) {
        const ci = g && g.apply_group && g.apply_group.creator_info;
        if (ci && ci.name && ci.creator_id) ui.map.set(String(ci.name), String(ci.creator_id));
      }
      if (!j.has_more) break;
    }
  }

  function ensureMap() {
    if (!ui.mapPromise) ui.mapPromise = buildMap();
    return ui.mapPromise;
  }

  const el = (tag, cls, text) => {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = String(text);
    return e;
  };

  const v = (x) => (x && typeof x === 'object' && 'value' in x ? x.value : x);
  const metric = (x) => {
    if (x == null) return '';
    if (typeof x === 'string' || typeof x === 'number') return String(x);
    if (x.format) return String(x.format);
    if (x.minimal_format) return String(x.minimal_format);
    if ('value' in x) return String(x.value);
    return '';
  };
  const pct = (x, digits = 2) => {
    const n = Number(x);
    return Number.isFinite(n) ? `${(n * 100).toFixed(digits)}%` : '—';
  };
  const num = (x) => {
    const n = Number(x);
    return Number.isFinite(n) ? n.toLocaleString('zh-CN') : '—';
  };

  // 排序色阶：绿 → 青 → 橙 → 红，超出 4 个后阶梯式降饱和（同一套给渠道和类目用）
  const RANK_BASE = ['#12a150', '#0e9aa7', '#e8890c', '#e03131'];
  function mixHex(hex, target, t) {
    const h = String(hex).replace('#', '');
    const g = String(target).replace('#', '');
    const a = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16));
    const b = [0, 2, 4].map((i) => parseInt(g.slice(i, i + 2), 16));
    const m = a.map((v, i) => Math.round(v + (b[i] - v) * t));
    return '#' + m.map((v) => v.toString(16).padStart(2, '0')).join('');
  }
  function rankColor(i) {
    const base = RANK_BASE[i % RANK_BASE.length];
    const level = Math.floor(i / RANK_BASE.length);
    if (!level) return base;
    // 越靠后越灰、越淡：降低饱和度与视觉权重
    return mixHex(base, '#9aa1ab', Math.min(0.72, 0.34 * level));
  }
  // 预计发布率：≥90 绿 / 80-90 橙 / 70-80 黄 / <70 红
  function fulfillmentColor(text) {
    const n = parseFloat(String(text == null ? '' : text).replace('%', ''));
    if (!Number.isFinite(n)) return '';
    if (n >= 90) return '#12a150';
    if (n >= 80) return '#e8890c';
    if (n >= 70) return '#d9a406';
    return '#e03131';
  }

  function kpi(label, value, opts) {
    const o = opts || {};
    const d = el('div', 'tts-kpi');
    const val = el('div', 'tts-kpi-v', value || '—');
    if (o.big) val.classList.add('is-big');
    if (o.color) val.style.color = o.color;
    d.append(val, el('div', 'tts-kpi-l', label));
    return d;
  }
  function kpis(items) {
    const g = el('div', 'tts-kpis');
    for (const [l, val, opts] of items) g.append(kpi(l, val, opts));
    return g;
  }
  function list(items) {
    const box = el('div', 'tts-list');
    for (const [l, val, color] of items) {
      const r = el('div', 'tts-li');
      const left = el('span', 'tts-li-l');
      if (color) {
        const dot = el('span', 'tts-dot');
        dot.style.background = color;
        left.append(dot);
      }
      left.append(document.createTextNode(l));
      const v = el('span', 'tts-li-v', val);
      if (color) {
        v.style.color = color;
        v.classList.add('is-strong');
      }
      r.append(left, v);
      box.append(r);
    }
    return box;
  }
  function card(title, content) {
    const c = el('div', 'tts-sd-card');
    c.append(el('div', 'tts-sd-title', title), content);
    return c;
  }

  function playVideo(src, cover, fallback) {
    const old = document.querySelector('.tts-video-mask');
    if (old) old.remove();
    if (!src) {
      window.open(fallback, '_blank', 'noopener');
      return;
    }
    const mask = document.createElement('div');
    mask.className = 'tts-video-mask';
    const box = document.createElement('div');
    box.className = 'tts-video-box';
    const close = document.createElement('button');
    close.type = 'button';
    close.className = 'tts-video-close';
    close.textContent = '×';
    const video = document.createElement('video');
    video.controls = true;
    video.autoplay = true;
    video.playsInline = true;
    video.preload = 'metadata';
    video.poster = cover || '';
    video.src = src;
    const tip = document.createElement('div');
    tip.className = 'tts-video-tip';
    tip.textContent = '如果一直转圈，可能是视频地址过期，请点下面链接在 TikTok 打开';
    tip.style.display = 'none';
    video.addEventListener('error', () => {
      tip.style.display = '';
    });
    const link = document.createElement('a');
    link.className = 'tts-video-tiktok';
    link.href = fallback;
    link.target = '_blank';
    link.rel = 'noopener';
    link.textContent = '在 TikTok 打开';
    box.append(close, video, tip, link);
    mask.append(box);
    document.body.append(mask);
    try {
      video.play().catch(() => {});
    } catch (e) {
      /* ignore */
    }
    const done = () => mask.remove();
    close.onclick = done;
    mask.addEventListener('click', (e) => {
      if (e.target === mask) done();
    });
    const esc = (e) => {
      if (e.key === 'Escape') {
        done();
        document.removeEventListener('keydown', esc);
      }
    };
    document.addEventListener('keydown', esc);
  }

  function render(data, handle, row) {
    const p1 = (data[1] && data[1].creator_profile) || {};
    const p2 = (data[2] && data[2].creator_profile) || {};
    const p3 = (data[3] && data[3].creator_profile) || {};
    const p5 = (data[5] && data[5].creator_profile) || {};

    // 预计发布率：列表行的「履约」列（整格只有一个百分比），没有再退回详情接口
    let fulfillment = '';
    for (const cell of row.querySelectorAll('td')) {
      const t = String(cell.innerText || '').trim();
      if (/^\d+(?:\.\d+)?%$/.test(t)) {
        fulfillment = t;
        break;
      }
    }
    if (!fulfillment) fulfillment = metric(v(p1.sample_fulfillment_rate));

    const sales = card(
      '销量',
      kpis([
        ['GMV', metric(v(p2.med_gmv_revenue)), { big: true }],
        ['成交件数', num(v(p2.units_sold)), { big: true }],
        ['千次曝光成交金额', metric(v(p2.gpm)) || metric(v(p2.ec_video_gpm))],
        ['客单价', metric(v(p2.avg_revenue_per_buyer))],
      ])
    );
    const coop = card(
      '合作指标',
      kpis([
        ['预计发布率', fulfillment || '—', { big: true, color: fulfillmentColor(fulfillment) }],
        ['平均佣金率', Number(v(p2.med_commission_rate)) ? `${(Number(v(p2.med_commission_rate)) / 100).toFixed(1)}%` : '—'],
        ['商品', num(v(p2.promoted_product_num) || v(p2.product_cnt))],
        ['品牌合作', num(v(p2.collaborated_brands_num))],
      ])
    );
    const videoStats = card(
      '视频数据',
      kpis([
        ['视频GPM', metric(v(p2.ec_video_gpm)) || metric(v(p2.gpm))],
        ['视频数', num(v(p2.video_publish_cnt_30d))],
        ['平均视频播放量', num(v(p2.video_med_view_cnt)), { big: true }],
        ['视频平均互动率', Number(v(p2.video_engagement)) ? `${(Number(v(p2.video_engagement)) / 100).toFixed(2)}%` : '—'],
      ])
    );
    const liveStats = card(
      '直播数据',
      kpis([
        ['直播GPM', metric(v(p2.ec_live_gpm)) || '—'],
        ['直播数', num(v(p2.ec_live_streaming_cnt_30d) || v(p2.live_streaming_cnt_30d))],
        ['平均直播播放量', num(v(p2.ec_live_med_view_cnt) || v(p2.live_med_view_cnt))],
        ['直播平均互动率', `${Number(v(p2.ec_live_engagement) || v(p2.live_engagement) || 0)}%`],
      ])
    );

    // 3 个视频：封面 + 标题/发布时间/播放/点赞/时长，点击用页面内播放器播放
    const vids = v(p5.ec_top_video_data) || v(p5.top_video_data) || [];
    const vbox = el('div', 'tts-video-list');
    for (const item of vids.slice(0, 3)) {
      const infos = (item.video && item.video.video_infos) || [];
      const vi = infos.find((x) => x && (x.main_url || x.backup_url)) || infos[0] || {};
      const src = vi.main_url || vi.backup_url || '';
      const cover = (item.video && item.video.post_url) || '';
      const fallback = `https://www.tiktok.com/@${encodeURIComponent(handle)}/video/${encodeURIComponent(item.item_id || '')}`;
      const btn = el('button', 'tts-video-item');
      btn.type = 'button';
      btn.title = item.name || '播放视频';
      const wrap = el('span', 'tts-video-thumb-wrap');
      const img = el('img', 'tts-video-thumb');
      img.src = cover;
      img.alt = '';
      img.loading = 'lazy';
      wrap.append(img);
      const info = el('div', 'tts-video-info');
      info.append(el('div', 'tts-video-title', item.name || ''));
      const d = Number(item.release_date) || 0;
      info.append(el('div', 'tts-video-meta', d ? new Date(d * 1000).toLocaleDateString('zh-CN') : ''));
      const secs = Number(item.video && item.video.duration) || 0;
      const dur = secs ? `${Math.floor(secs / 60)}:${String(Math.floor(secs % 60)).padStart(2, '0')}` : '';
      info.append(el('div', 'tts-video-meta', `▶ ${num(item.play_cnt)}　♥ ${num(item.like_cnt)}${dur ? `　${dur}` : ''}`));
      btn.append(wrap, info);
      btn.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        playVideo(src, cover, fallback);
      });
      vbox.append(btn);
    }
    const videoCard = card('电商视频（最近 3 条）', vbox);

    // 渠道 / 类目 / 粉丝
    // 渠道与类目共用同一套色阶：占比最高的绿 → 青 → 橙 → 红，之后阶梯式降饱和
    const rankItems = (arr, labelOf) =>
      (arr || [])
        .map((x) => ({ label: labelOf(x), n: Number(x.value) || 0 }))
        .sort((a, b) => b.n - a.n)
        .map((x, i) => [x.label, pct(x.n), rankColor(i)]);
    const channelLabel = { video_gmv: '视频数据', showcase_gmv: '商品卡', live_gmv: '直播' };
    const channelItems = rankItems(v(p2.content_groups), (x) => channelLabel[x.key] || x.key);
    const catItems = rankItems(v(p2.industry_groups), (x) => x.name || (String(x.key) === '-1' ? '其他' : x.key));
    const genders = v(p3.follower_genders_v2) || [];
    const gTotal = genders.reduce((a, x) => a + (Number(x.value) || 0), 0);
    const male = genders.find((x) => x.key === 'male');
    const female = genders.find((x) => x.key === 'female');
    const ages = v(p3.follower_ages_v2) || [];
    const locs = v(p3.follower_state_location) || [];
    const mPct = male && gTotal ? pct((Number(male.value) || 0) / gTotal) : '—';
    const fPct = female && gTotal ? pct((Number(female.value) || 0) / gTotal) : '—';
    const sexLine = el('div', 'tts-c-line');
    sexLine.append(
      document.createTextNode('性别：男 '),
      el('span', 'tts-sex tts-sex-m', mPct),
      document.createTextNode(' / 女 '),
      el('span', 'tts-sex tts-sex-f', fPct)
    );
    const fans = el('div', 'tts-fans-compact');
    fans.append(
      sexLine,
      el('div', 'tts-c-line', `年龄：${ages.map((x) => `${x.key} ${pct(x.value, 1)}`).join(' · ')}`),
      el('div', 'tts-c-line', `地区：${locs.slice(0, 5).map((x) => `${x.key} ${num(x.value)}`).join(' · ')}`)
    );
    const fanCard = card('粉丝数', fans);

    // 达人二维码：由 qr_code_schema（aweme:// 深链）本地生成，点击/扫码关注达人
    const qrValue = v(p1.qr_code_schema) || '';
    let qrCard = null;
    if (qrValue && typeof qrcode === 'function') {
      try {
        const qr = qrcode(0, 'M');
        qr.addData(qrValue);
        qr.make();
        const box = el('div', 'tts-qr-box');
        const img = el('img', 'tts-qr');
        img.src = qr.createDataURL(4, 2);
        img.alt = '达人二维码';
        box.append(img, el('div', 'tts-qr-hint', 'TikTok扫码进入达人主页'));
        qrCard = card('达人二维码', box);
      } catch (e) {
        /* ignore */
      }
    }

    const flow = el('div', 'tts-sd-flow');
    flow.append(
      ...[
        sales,
        coop,
        videoStats,
        liveStats,
        fanCard,
        card('每个销售渠道的 GMV', list(channelItems)),
        card('按商品类目查看 GMV', list(catItems)),
        qrCard,
        videoCard,
      ].filter(Boolean)
    );

    const root = el('div', 'tts-sd');
    root.append(flow);
    return root;
  }

  function syncDetailButtons() {
    for (const btn of document.querySelectorAll('.tts-data-btn')) {
      const open = ui.open.has(btn.dataset.handle || '');
      btn.classList.toggle('is-open', open);
      btn.title = open ? '收起达人详情' : '展开达人详情';
    }
  }

  function closeAllDetails() {
    for (const [, st] of ui.open) {
      if (st && st.detail) st.detail.remove();
    }
    ui.open.clear();
    syncDetailButtons();
  }

  function findRow(handle) {
    const names = [...document.querySelectorAll('div.text-body-m-medium.text-neutral-text1.text-overflow-single, div[data-e2e="afc4471a-9b2c-8882"]')];
    for (const n of names) {
      if ((n.textContent || '').trim() === handle) {
        const r = n.closest('tr, [role="row"]');
        if (r) return r;
      }
    }
    return null;
  }

  function colspan() {
    const ths = document.querySelectorAll('table thead th');
    return ths.length || 9;
  }

  // 骨架屏：结构跟真实面板一致，数据回来时布局不跳
  function sk(w, h = 12) {
    const d = el('span', 'tts-sk');
    d.style.width = typeof w === 'number' ? `${w}px` : w;
    d.style.height = `${h}px`;
    return d;
  }

  function skKpis(n) {
    const g = el('div', 'tts-kpis');
    for (let i = 0; i < n; i++) {
      const k = el('div', 'tts-kpi');
      k.append(sk('70%', 16), sk('52%', 11));
      g.append(k);
    }
    return g;
  }

  function skList(n) {
    const box = el('div', 'tts-list');
    for (let i = 0; i < n; i++) {
      const r = el('div', 'tts-li');
      const l = sk(i % 2 ? '42%' : '56%');
      const v = sk('18%');
      r.append(l, v);
      box.append(r);
    }
    return box;
  }

  function skeletonFlow() {
    const lines = el('div', 'tts-fans-compact');
    lines.append(sk('100%'), sk('92%'), sk('86%'));

    const qrBox = el('div', 'tts-qr-box');
    qrBox.append(sk(140, 140), sk(58, 12));

    const vbox = el('div', 'tts-video-list');
    for (let i = 0; i < 3; i++) {
      const row = el('div', 'tts-video-item');
      const thumb = sk(58, 78);
      thumb.style.borderRadius = '5px';
      const info = el('div', 'tts-video-info');
      const l1 = sk('100%');
      const l2 = sk('76%');
      l2.style.marginTop = '6px';
      const l3 = sk('46%');
      l3.style.marginTop = '8px';
      info.append(l1, l2, l3);
      row.append(thumb, info);
      vbox.append(row);
    }

    const flow = el('div', 'tts-sd-flow');
    flow.append(
      card('销量', skKpis(4)),
      card('合作指标', skKpis(4)),
      card('视频数据', skKpis(4)),
      card('直播数据', skKpis(4)),
      card('粉丝数', lines),
      card('每个销售渠道的 GMV', skList(2)),
      card('按商品类目查看 GMV', skList(4)),
      card('达人二维码', qrBox),
      card('电商视频（最近 3 条）', vbox)
    );
    return flow;
  }

  function loadingEl() {
    const d = el('div', 'tts-sd');
    d.append(skeletonFlow());
    return d;
  }

  function makeDetail(handle) {
    const tr = el('tr', 'tts-sample-detail');
    tr.dataset.handle = handle;
    const td = document.createElement('td');
    td.colSpan = colspan();
    td.append(loadingEl());
    tr.append(td);
    return tr;
  }

  async function toggle(row, handle) {
    if (!ui.quickData) return;
    if (ui.open.has(handle)) {
      const st = ui.open.get(handle);
      if (st.detail) st.detail.remove();
      ui.open.delete(handle);
      syncDetailButtons();
      return;
    }
    const detail = makeDetail(handle);
    row.after(detail);
    const st = { detail, html: null };
    ui.open.set(handle, st);
    syncDetailButtons();
    const body = detail.querySelector('td');

    await ensureMap();
    let id = ui.map.get(handle);
    if (!id) {
      // 页面翻页/筛选后 map 可能缺，重新拉一次
      ui.mapPromise = buildMap();
      await ui.mapPromise;
      id = ui.map.get(handle);
    }
    if (!id) {
      body.textContent = '';
      body.append(el('div', 'tts-sd-loading', '没找到这个达人的 ID，请刷新页面后重试'));
      return;
    }

    const cached = ui.cache.get(id);
    if (cached && Date.now() - cached.at < 10 * 60 * 1000) {
      body.textContent = '';
      body.append(render(cached.data, handle, row));
      return;
    }

    body.textContent = '';
    body.append(loadingEl());
    const [j1, j2, j3, j5] = await Promise.all([
      postApi('/oec/affiliate/creator/marketplace/profile', { creator_oec_id: id, profile_types: [1] }),
      postApi('/oec/affiliate/creator/marketplace/profile', { creator_oec_id: id, profile_types: [2] }),
      postApi('/oec/affiliate/creator/marketplace/profile', { creator_oec_id: id, profile_types: [3] }),
      postApi('/oec/affiliate/creator/marketplace/profile', { creator_oec_id: id, profile_types: [5] }),
    ]);
    if (!j1 && !j2 && !j3 && !j5) {
      body.textContent = '';
      body.append(el('div', 'tts-sd-loading', '加载失败，请稍后重试'));
      return;
    }
    const data = { 1: j1, 2: j2, 3: j3, 5: j5 };
    ui.cache.set(id, { at: Date.now(), data });
    body.textContent = '';
    body.append(render(data, handle, row));
  }

  function findApplyTextNode(root) {
    try {
      const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
        acceptNode(node) {
          return /条申请/.test(node.nodeValue || '') ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_SKIP;
        },
      });
      return walker.nextNode();
    } catch (e) {
      return null;
    }
  }

  function placeDetailButton(btn, trigger) {
    // 直接插到「N 条申请」文字节点前面，保证和文字在同一行、同一父容器里
    const textNode = findApplyTextNode(trigger);
    if (textNode && textNode.parentNode && btn.nextSibling !== textNode) {
      textNode.parentNode.insertBefore(btn, textNode);
      return;
    }
    if (!textNode && btn.parentNode !== trigger) {
      trigger.insertBefore(btn, trigger.firstChild);
    }
  }

  // 行是否处于「待审核」语境：状态标签为「待审核」或格里有「N 条申请」
  function isPendingRow(row) {
    return /待审核|条申请/.test(String((row && row.innerText) || ''));
  }

  function decorate() {
    if (!/\/affiliate\/sample\/sample-request/.test(location.pathname)) return;
    const names = [...document.querySelectorAll('div.text-body-m-medium.text-neutral-text1.text-overflow-single, div[data-e2e="afc4471a-9b2c-8882"]')];
    const rows = [];
    for (const n of names) {
      const row = n.closest('tr, [role="row"]');
      if (row && !rows.includes(row)) rows.push(row);
    }
    // 只有整张列表都处于待审核语境（即「待审核」Tab）才启用达人详情；
    // 全部/待发货/已发货 等 Tab 一概不放按钮，已展开的面板也收起。
    // 行还没渲染出来时保持上一次判定，避免加载中误判把装饰全拆掉
    if (rows.length) ui.pendingTab = rows.every(isPendingRow);
    if (!ui.pendingTab) {
      for (const row of rows) {
        const old = row.querySelector('.tts-data-btn');
        if (old) old.remove();
      }
      closeAllDetails();
      decorateSort();
      decorateExpandTip();
      return;
    }
    for (const n of names) {
      const handle = (n.textContent || '').trim();
      if (!handle || handle.length > 60) continue;
      const row = n.closest('tr, [role="row"]');
      if (!row) continue;
      row.dataset.handle = handle;
      const cells = [...row.querySelectorAll('td')];
      const trigger = cells.find((td) => /条申请/.test(td.innerText || '')) || cells[cells.length - 2] || null;
      if (!trigger) continue;

      if (!ui.quickData) {
        const old = row.querySelector('.tts-data-btn');
        if (old) old.remove();
        continue;
      }

      // 在「N 条申请」前面放独立的「详情」按钮；点它才展开达人详情，不再劫持页面下拉
      let btn = row.querySelector('.tts-data-btn');
      if (!btn) {
        btn = el('button', 'tts-data-btn', '详情');
        btn.type = 'button';
        btn.addEventListener('mousedown', (e) => e.stopPropagation());
        btn.addEventListener('mouseup', (e) => e.stopPropagation());
        btn.addEventListener('pointerdown', (e) => e.stopPropagation());
        btn.addEventListener('click', (e) => {
          e.preventDefault();
          e.stopPropagation();
          const currentRow = btn.closest('tr, [role="row"]');
          const currentHandle = btn.dataset.handle || '';
          if (!currentRow || !currentHandle) return;
          toggle(currentRow, currentHandle).catch(() => {});
        });
      }
      btn.dataset.handle = handle;
      placeDetailButton(btn, trigger);
      trigger.style.cursor = '';
    }

    // 页面重渲染后把已展开的行重新挂回去；行上没有「详情」按钮（离开待审核/被筛选掉）就收起
    for (const [handle, st] of ui.open) {
      const row = findRow(handle);
      if (!row || !row.querySelector('.tts-data-btn')) {
        if (st.detail) st.detail.remove();
        ui.open.delete(handle);
        continue;
      }
      if (!st.detail.isConnected) {
        row.after(st.detail);
      } else if (st.detail.previousElementSibling !== row) {
        row.after(st.detail);
      }
    }
    syncDetailButtons();

    decorateSort();
    decorateExpandTip();
  }

  /* ---------- 排序选项平铺（替代原生下拉） ---------- */
  const SORTS = ['相关性', 'GMV', '每个视频的平均播放量', '履约率', '申请日期'];

  function fire(el, type) {
    el.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, view: window }));
  }

  function currentSort() {
    const v = document.querySelector('[class*="sort__StyledContainer"] .core-select-view-value');
    // 原生下拉可能被 display:none 隐藏，innerText 会返回空，用 textContent
    return v ? String(v.textContent || '').trim() : '';
  }

  function findSortOption(label) {
    for (const p of document.querySelectorAll('[id^="core-select-popup"]')) {
      const li = [...p.querySelectorAll('li[role="option"]')].find((x) => String(x.innerText || '').trim() === label);
      if (li) return li;
    }
    return null;
  }

  async function applySort(label) {
    if (ui.sorting) return;
    ui.sorting = true;
    try {
      let li = findSortOption(label);
      if (!li) {
        const cb = document.querySelector('[class*="sort__StyledContainer"] [role="combobox"]');
        if (!cb) return;
        fire(cb, 'mousedown');
        fire(cb, 'mouseup');
        fire(cb, 'click');
        for (let i = 0; i < 30; i++) {
          await new Promise((r) => setTimeout(r, 60));
          li = findSortOption(label);
          if (li) break;
        }
      }
      if (!li) return;
      fire(li, 'mousedown');
      fire(li, 'mouseup');
      fire(li, 'click');
    } finally {
      ui.sorting = false;
    }
  }

  function syncSortTabs(bar) {
    const root = bar || document.querySelector('.tts-sort-bar');
    if (!root) return;
    const cur = currentSort();
    for (const t of root.querySelectorAll('.tts-sort-tab')) {
      t.classList.toggle('is-on', t.dataset.label === cur);
    }
  }

  function sortHead() {
    const head = document.querySelector('div[data-e2e="sample-request-table-header-left"]');
    if (head && head.isConnected) return head;
    // 兜底：按原生「排序依据」标签定位所在行（排除我们自己加的平铺条）
    const label = [...document.querySelectorAll('div,span')]
      .filter((d) => !d.closest('.tts-sort-bar'))
      .find((d) => /^排序依据/.test(String(d.textContent || '').trim()) && String(d.textContent || '').trim().length < 12);
    return label ? label.closest('div.flex.items-center.whitespace-nowrap') || label.parentElement : null;
  }

  function decorateSort() {
    const head = sortHead();
    if (!head) return;
    // 隐藏原生「排序依据：<下拉>」
    let nativeBox = head.querySelector('div[data-e2e="b64c6215-6a0c-34c1"]');
    if (!nativeBox) {
      const label = [...head.querySelectorAll('div')]
        .filter((d) => !d.closest('.tts-sort-bar'))
        .find((d) => /^排序依据/.test(String(d.textContent || '').trim()) && String(d.textContent || '').trim().length < 12);
      nativeBox = label ? label.closest('div.flex.items-center.whitespace-nowrap') || label.parentElement : null;
    }
    if (nativeBox && nativeBox.style.display !== 'none') nativeBox.style.display = 'none';

    let bar = head.querySelector('.tts-sort-bar');
    if (!bar) {
      bar = el('div', 'tts-sort-bar');
      bar.append(el('span', 'tts-sort-label', '排序依据：'));
      for (const label of SORTS) {
        const b = el('button', 'tts-sort-tab', label);
        b.type = 'button';
        b.dataset.label = label;
        b.addEventListener('click', (e) => {
          e.preventDefault();
          e.stopPropagation();
          if (b.classList.contains('is-on')) return;
          applySort(label)
            .then(() => syncSortTabs(bar))
            .catch(() => {});
        });
        bar.append(b);
      }
      head.append(bar);
    }
    syncSortTabs(bar);
  }

  /* ---------- 右侧「全部展开」→ 快显达人数据提示 ---------- */
  function decorateExpandTip() {
    // 优先按「全部展开/收起」按钮文案定位（官方 e2e 哈希会随版本变；按钮被隐藏后仍在 DOM 里）
    let btn = [...document.querySelectorAll('button')].find((b) => /^全部(展开|收起)$/.test(String(b.textContent || '').trim()));
    let row = btn ? btn.parentElement : null;
    if (!row) row = document.querySelector('div[data-e2e="cce5d42a-f79f-4ed8"]') || null;
    if (!row) return;
    if (!btn) btn = [...row.querySelectorAll('button')].find((b) => /^全部(展开|收起)$/.test(String(b.textContent || '').trim()));
    let tip = row.querySelector('.tts-quick-tip');
    // 只有快显开关开着且处于「待审核」Tab 才替换原生按钮；其他 Tab 还原原生「全部展开/收起」
    if (ui.quickData && ui.pendingTab) {
      if (btn) btn.style.display = 'none';
      if (!tip) {
        tip = el('div', 'tts-quick-tip', '您已开启快显达人数据');
        row.append(tip);
      }
    } else {
      if (tip) tip.remove();
      if (btn) btn.style.display = '';
    }
  }

  // 样式
  const style = document.createElement('style');
  style.textContent = `
.tts-data-btn{display:inline-flex;align-items:center;justify-content:center;margin-right:6px;padding:0 6px;height:20px;border-radius:4px;border:1px solid #ddd6fe;background:#f5f3ff;color:#7c3aed;font-size:12px;line-height:18px;cursor:pointer;font-family:inherit;flex:none;vertical-align:middle;}
.tts-data-btn:hover{filter:brightness(1.03);}
.tts-data-btn.is-open{background:#7c3aed;border-color:#7c3aed;color:#fff;}
.tts-sort-bar{display:flex;align-items:center;gap:6px;flex-wrap:wrap;}
.tts-sort-label{font-size:12px;color:#8b93a7;}
.tts-sort-tab{font-size:12px;line-height:1;font-family:inherit;padding:5px 9px;border-radius:6px;border:1px solid transparent;background:transparent;color:#4b5563;cursor:pointer;}
.tts-sort-tab:hover{background:#f2f4f7;}
.tts-sort-tab.is-on{background:#f5f3ff;border-color:#ddd6fe;color:#7c3aed;font-weight:600;}
.tts-quick-tip{display:flex;align-items:center;gap:4px;font-size:12px;color:#7c3aed;}
.tts-quick-tip::before{content:'✓';font-weight:700;}
.tts-sk{display:block;border-radius:4px;background:linear-gradient(90deg,#e7ebf0 25%,#f5f7fa 37%,#e7ebf0 63%);background-size:400% 100%;animation:tts-sk 1.3s ease-in-out infinite;}
@keyframes tts-sk{0%{background-position:100% 50%}100%{background-position:0 50%}}
.tts-sample-detail>td{padding:0!important;background:#fafafa;}
.tts-sd{padding:8px 12px 10px;margin:0;background:#fff;border-top:1px solid #eef0f3;font:12px/1.5 -apple-system,"Segoe UI","Microsoft YaHei",sans-serif;color:#1f2328;}
.tts-sd-flow{column-width:260px;column-gap:10px;}
.tts-sd-card{break-inside:avoid;border:1px solid #eef0f3;border-radius:8px;padding:8px 10px;background:#fff;margin:0 0 8px;min-width:0;}
.tts-sd-title{font-size:12px;font-weight:600;color:#4b5563;margin-bottom:6px;}
.tts-kpis{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:6px 10px;}
.tts-kpi-v{font-size:15px;font-weight:700;line-height:1.25;}
.tts-kpi-v.is-big{font-size:19px;font-weight:800;letter-spacing:-.2px;}
.tts-kpi-l{font-size:12px;color:#8b93a7;margin-top:1px;}
.tts-list{display:flex;flex-direction:column;gap:1px;}
.tts-li{display:flex;justify-content:space-between;gap:8px;padding:0;}
.tts-li-l{color:#4b5563;}
.tts-li-v{color:#8b93a7;text-align:right;}
.tts-li-v.is-strong{font-size:14px;font-weight:700;}
.tts-dot{display:inline-block;width:7px;height:7px;border-radius:50%;margin-right:5px;vertical-align:1px;}
.tts-sex{font-size:14px;font-weight:800;}
.tts-sex-m{color:#2f7cf6;}
.tts-sex-f{color:#7c3aed;}
.tts-fans-compact{display:flex;flex-direction:column;gap:3px;}
.tts-c-line{font-size:12px;line-height:1.6;color:#4b5563;white-space:normal;word-break:break-word;}
.tts-video-list{display:flex;flex-direction:column;gap:4px;}
.tts-video-item{display:flex;gap:8px;width:100%;border:0;background:transparent;padding:4px;border-radius:6px;text-align:left;cursor:pointer;font-family:inherit;}
.tts-video-item:hover{background:#fafbfc;}
.tts-video-thumb-wrap{position:relative;width:58px;height:78px;flex:none;border-radius:5px;overflow:hidden;background:#f2f4f7;}
.tts-video-thumb-wrap img{width:100%;height:100%;object-fit:cover;display:block;}
.tts-video-thumb-wrap::after{content:'▶';position:absolute;inset:0;display:flex;align-items:center;justify-content:center;color:#fff;font-size:16px;text-shadow:0 1px 4px rgba(0,0,0,.55);pointer-events:none;}
.tts-video-info{min-width:0;flex:1;}
.tts-video-title{font-size:12px;line-height:1.35;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;color:#1f2328;}
.tts-video-meta{font-size:12px;color:#8b93a7;margin-top:2px;}
.tts-video-mask{position:fixed;inset:0;z-index:2147482600;background:rgba(0,0,0,.78);display:flex;align-items:center;justify-content:center;padding:24px;}
.tts-video-box{position:relative;display:flex;flex-direction:column;align-items:center;gap:8px;max-width:92vw;}
.tts-video-box video{max-width:92vw;max-height:78vh;background:#000;border-radius:8px;outline:none;}
.tts-video-close{position:absolute;right:-6px;top:-34px;border:0;background:transparent;color:#fff;font-size:26px;line-height:1;cursor:pointer;}
.tts-video-tip{color:#ffd666;font-size:12px;}
.tts-video-tiktok{color:#fff;font-size:12px;text-decoration:underline;}
.tts-qr-box{display:flex;flex-direction:column;align-items:center;gap:4px;}
.tts-qr{width:140px;height:140px;image-rendering:pixelated;background:#fff;}
.tts-qr-hint{font-size:12px;color:#8b93a7;}
/* 页面原本把主滚动容器（#scroll-container）的滚动条隐藏了，鼠标滚轮要一直滚才能到底，这里恢复常显滚动条 */
#scroll-container{scrollbar-width:auto !important;scrollbar-color:#aeb6c2 #f3f5f8 !important;}
#scroll-container::-webkit-scrollbar{width:12px !important;height:12px !important;background:#f3f5f8 !important;}
#scroll-container::-webkit-scrollbar-track{background:#f3f5f8 !important;}
#scroll-container::-webkit-scrollbar-thumb{background:#aeb6c2 !important;border-radius:6px !important;border:2px solid #f3f5f8 !important;background-clip:content-box !important;}
#scroll-container::-webkit-scrollbar-thumb:hover{background:#8b95a5 !important;background-clip:content-box !important;}
.tts-sd-loading{padding:16px;color:#8b93a7;text-align:center;}
`;
  document.documentElement.appendChild(style);

  decorate();
  setInterval(decorate, 1500);
  try {
    const mo = new MutationObserver(() => decorate());
    mo.observe(document.body, { childList: true, subtree: true });
  } catch (e) {
    /* ignore */
  }
})();
