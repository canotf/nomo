// 版本检查：读取仓库里的 docs/update.json，和当前扩展版本比较
// 纯客户端轮询，不依赖任何服务端

export const UPDATE_URL = 'https://gitee.com/gdpyy/nomo/raw/main/docs/update.json';
export const RELEASE_PAGE = 'https://gitee.com/gdpyy/nomo/releases';

const FETCH_TIMEOUT = 15000;

export function normalizeVersion(v) {
  return String(v == null ? '' : v)
    .trim()
    .replace(/^v/i, '');
}

export function parseVersion(v) {
  const core = normalizeVersion(v).split('-')[0].split('+')[0];
  return core.split('.').slice(0, 3).map((n) => {
    const x = parseInt(n, 10);
    return Number.isFinite(x) ? x : 0;
  });
}

/** 1 = a 更新，-1 = b 更新，0 = 相同 */
export function compareVersions(a, b) {
  const pa = parseVersion(a);
  const pb = parseVersion(b);
  for (let i = 0; i < 3; i++) {
    const d = (pa[i] || 0) - (pb[i] || 0);
    if (d) return d > 0 ? 1 : -1;
  }
  return 0;
}

export function isNewer(latest, current) {
  return compareVersions(latest, current) > 0;
}

/** 拉取更新清单；失败时抛错，由调用方决定是否静默 */
export async function fetchUpdateManifest(url = UPDATE_URL) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), FETCH_TIMEOUT);
  try {
    const u = url + (url.includes('?') ? '&' : '?') + 't=' + Date.now();
    const r = await fetch(u, {
      cache: 'no-store',
      credentials: 'omit',
      signal: ctrl.signal,
      headers: { accept: 'application/json' },
    });
    if (!r.ok) throw new Error('HTTP_' + r.status);
    const j = await r.json();
    if (!j || !j.version) throw new Error('BAD_MANIFEST');
    return j;
  } finally {
    clearTimeout(timer);
  }
}
