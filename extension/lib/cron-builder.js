// 可视化 Cron 构造器（分钟/小时/日/月/周）
// 交互参考 cron.ciding.cc：每个字段可选 每 / 范围 / 周期 / 指定
export const FIELDS = [
  { key: 'minute', label: '分钟', min: 0, max: 59, pad: 2 },
  { key: 'hour', label: '小时', min: 0, max: 23, pad: 2 },
  { key: 'day', label: '日', min: 1, max: 31, pad: 2 },
  { key: 'month', label: '月', min: 1, max: 12, pad: 2 },
  { key: 'week', label: '周', min: 0, max: 6, pad: 0, names: ['日', '一', '二', '三', '四', '五', '六'] },
];

const ORDER = ['minute', 'hour', 'day', 'month', 'week'];

function emptyState() {
  return {
    minute: { type: 'every' },
    hour: { type: 'every' },
    day: { type: 'every' },
    month: { type: 'every' },
    week: { type: 'every' },
  };
}

function fieldExpr(st, f) {
  if (!st) return '*';
  if (st.type === 'range') {
    const a = Number(st.from);
    const b = Number(st.to);
    if (Number.isFinite(a) && Number.isFinite(b) && a <= b) return `${a}-${b}`;
    return '*';
  }
  if (st.type === 'step') {
    const n = Number(st.step);
    if (!Number.isFinite(n) || n <= 0) return '*';
    return `*/${n}`;
  }
  if (st.type === 'list') {
    const vals = [...(st.values || [])].sort((a, b) => a - b);
    return vals.length ? vals.join(',') : '*';
  }
  return '*';
}

export function buildExpr(state) {
  return ORDER.map((k) => fieldExpr(state[k], k)).join(' ');
}

// 从现有表达式反推状态（只处理常见写法）
export function parseExpr(expr) {
  const st = emptyState();
  const parts = String(expr || '').trim().split(/\s+/);
  if (parts.length !== 5) return st;
  ORDER.forEach((k, i) => {
    const f = FIELDS.find((x) => x.key === k);
    const p = parts[i];
    if (!p || p === '*') return;
    if (/^\*\/\d+$/.test(p)) {
      st[k] = { type: 'step', step: Number(p.slice(2)) };
    } else if (/^\d+-\d+$/.test(p)) {
      const [a, b] = p.split('-').map(Number);
      st[k] = { type: 'range', from: a, to: b };
    } else if (/^\d+(,\d+)*$/.test(p)) {
      st[k] = { type: 'list', values: new Set(p.split(',').map(Number)) };
    } else {
      st[k] = { type: 'list', values: new Set([Number(p)].filter(Number.isFinite)) };
    }
  });
  return st;
}

export function mountCronBuilder(root, initialExpr, onChange) {
  let state = parseExpr(initialExpr);
  let active = 'minute';

  root.innerHTML = `
    <div class="cb-tabs"></div>
    <div class="cb-panel"></div>
    <div class="cb-out">
      <code id="cb-expr"></code>
      <span id="cb-desc" class="cb-desc"></span>
    </div>
  `;

  const tabsEl = root.querySelector('.cb-tabs');
  const panelEl = root.querySelector('.cb-panel');

  function emit() {
    const expr = buildExpr(state);
    root.querySelector('#cb-expr').textContent = expr;
    if (onChange) onChange(expr);
  }

  function renderTabs() {
    tabsEl.innerHTML = '';
    for (const f of FIELDS) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'cb-tab' + (f.key === active ? ' active' : '');
      b.textContent = f.label;
      b.addEventListener('click', () => {
        active = f.key;
        renderTabs();
        renderPanel();
      });
      tabsEl.appendChild(b);
    }
  }

  function renderPanel() {
    const f = FIELDS.find((x) => x.key === active);
    const st = state[f.key];
    panelEl.innerHTML = '';

    const mkRadio = (type, label) => {
      const row = document.createElement('label');
      row.className = 'cb-row';
      const r = document.createElement('input');
      r.type = 'radio';
      r.name = 'cb-' + f.key;
      r.checked = st.type === type;
      r.addEventListener('change', () => {
        state[f.key] = { type };
        if (type === 'range') Object.assign(state[f.key], { from: f.min, to: Math.min(f.min + 1, f.max) });
        if (type === 'step') Object.assign(state[f.key], { step: 1 });
        if (type === 'list') Object.assign(state[f.key], { values: new Set() });
        renderPanel();
        emit();
      });
      const span = document.createElement('span');
      span.textContent = label;
      row.append(r, span);
      return row;
    };

    const every = mkRadio('every', `每${f.label}（*）`);
    panelEl.appendChild(every);

    // 范围
    const rangeRow = mkRadio('range', '范围');
    if (st.type === 'range') {
      const wrap = document.createElement('span');
      wrap.className = 'cb-inline';
      const from = document.createElement('input');
      from.type = 'number';
      from.min = f.min;
      from.max = f.max;
      from.value = st.from ?? f.min;
      const to = document.createElement('input');
      to.type = 'number';
      to.min = f.min;
      to.max = f.max;
      to.value = st.to ?? f.min;
      from.addEventListener('input', () => {
        state[f.key].from = Number(from.value);
        emit();
      });
      to.addEventListener('input', () => {
        state[f.key].to = Number(to.value);
        emit();
      });
      wrap.append(document.createTextNode('从'), from, document.createTextNode('到'), to);
      rangeRow.appendChild(wrap);
    }
    panelEl.appendChild(rangeRow);

    // 周期
    const stepRow = mkRadio('step', '周期');
    if (st.type === 'step') {
      const wrap = document.createElement('span');
      wrap.className = 'cb-inline';
      const n = document.createElement('input');
      n.type = 'number';
      n.min = 1;
      n.max = f.max;
      n.value = st.step ?? 1;
      n.addEventListener('input', () => {
        state[f.key].step = Number(n.value);
        emit();
      });
      wrap.append(document.createTextNode('每'), n, document.createTextNode(`${f.label}执行一次`));
      stepRow.appendChild(wrap);
    }
    panelEl.appendChild(stepRow);

    // 指定
    const listRow = mkRadio('list', '指定');
    panelEl.appendChild(listRow);

    if (st.type === 'list') {
      const grid = document.createElement('div');
      grid.className = 'cb-grid';
      for (let v = f.min; v <= f.max; v++) {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'cb-cell' + (st.values.has(v) ? ' on' : '');
        b.textContent = f.names ? f.names[v] : String(v).padStart(f.pad, '0');
        b.title = f.names ? `${f.label}${f.names[v]}（${v}）` : String(v);
        b.addEventListener('click', () => {
          if (st.values.has(v)) st.values.delete(v);
          else st.values.add(v);
          b.classList.toggle('on', st.values.has(v));
          emit();
        });
        grid.appendChild(b);
      }
      panelEl.appendChild(grid);

      const tools = document.createElement('div');
      tools.className = 'cb-tools';
      const all = document.createElement('button');
      all.type = 'button';
      all.textContent = '全选';
      all.addEventListener('click', () => {
        for (let v = f.min; v <= f.max; v++) st.values.add(v);
        renderPanel();
        emit();
      });
      const none = document.createElement('button');
      none.type = 'button';
      none.textContent = '清空';
      none.addEventListener('click', () => {
        st.values.clear();
        renderPanel();
        emit();
      });
      tools.append(all, none);
      panelEl.appendChild(tools);
    }
  }

  renderTabs();
  renderPanel();
  emit();

  return {
    getExpr: () => buildExpr(state),
  };
}
