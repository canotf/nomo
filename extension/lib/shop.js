// 通用店铺识别：不写死店铺
// 登录了哪个店铺，就从卖家后台的 Cookie / 接口读出 seller_id 和店铺名
const SELLER_URL = 'https://seller.tiktokshopglobalselling.com/';
const SELLER_INFO_API =
  'https://seller.tiktokshopglobalselling.com/api/v3/seller/common/get?need_verify_account=true&default_region=TH&version=3';
const SELLER_ADS_INFO = 'https://seller.tiktokshopglobalselling.com/oec_ads/shopping/v1/oec/get_onboard_info';

// 旧店铺的广告账号兜底配置（公开版留空）。如需兜底，按 sellerId 填 { adsAccountId, bcId, gmvMode }
const LEGACY_ADS = {};

const PROFILE_VERSION = 2;

function pickLogo(seller) {
  const list = (seller && seller.logo && seller.logo.url_list) || [];
  const hit = list.find((u) => typeof u === 'string' && /^https?:\/\//i.test(u));
  return hit ? String(hit) : '';
}

function pickSeller(data) {
  const s = data && data.seller ? data.seller : data;
  if (!s) return null;
  const tz = s.timezone && typeof s.timezone === 'object' ? s.timezone.name : s.timezone;
  const gs = (data && data.global_seller) || {};
  const sellerMap = Array.isArray(gs.seller_map)
    ? gs.seller_map.map((x) => ({
        seller_id: String(x.seller_id || ''),
        region: String(x.region || ''),
        region_name: String(x.region_name || ''),
        is_new: !!x.is_new,
        shop_status: String(x.shop_status == null ? '' : x.shop_status),
      }))
    : [];
  const cur = sellerMap.find((x) => x.seller_id === String(s.seller_id || '')) || sellerMap[0] || {};
  return {
    sellerId: String(s.seller_id || ''),
    shopName: String(s.shop_name || '').trim(),
    globalShopName: String(s.global_shop_name || '').trim(),
    // shop_region 是店铺所在市场（TH），region_code 是卖家主体所在地（CN）——别用后者当店铺区域
    region: String(s.shop_region || s.region_code || ''),
    sellerRegion: String(s.region_code || ''),
    regionName: String(cur.region_name || ''),
    timezone: String(tz || ''),
    shopCode: String(s.shop_code || ''),
    avatar: pickLogo(s),
    accountId: String((data && data.account_id) || ''),
    sellerType: s.seller_type == null ? '' : String(s.seller_type),
    businessType: s.business_type == null ? '' : String(s.business_type),
    status: s.status == null ? '' : String(s.status),
    shopStatus: s.shop_status == null ? '' : String(s.shop_status),
    sellerCondition: s.seller_condition == null ? '' : String(s.seller_condition),
    verifiedDocuments: data && data.verified_documents != null ? String(data.verified_documents) : '',
    isSubAccount: !!(data && data.is_sub_account),
    phoneVerified: !!(data && data.phone_verified),
    emailVerified: !!(data && data.email_verified),
    conflict: !!(data && data.conflict),
    testFlag: s.test_flag == null ? '' : String(s.test_flag),
    globalSellerId: String(gs.global_seller_id || ''),
    sellerMap,
  };
}

// 卖家后台登录后会把当前店铺写进 Cookie，这是最省事的来源
async function cookieSellerId() {
  try {
    for (const name of ['oec_seller_id_unified_seller_env', 'global_seller_id_unified_seller_env']) {
      const c = await chrome.cookies.get({ url: SELLER_URL, name });
      if (c && /^\d{8,}$/.test(String(c.value || ''))) return String(c.value);
    }
  } catch (e) {
    /* 没权限或没登录 */
  }
  return null;
}

async function infoViaBackground() {
  const r = await fetch(SELLER_INFO_API, { credentials: 'include', headers: { accept: 'application/json' } });
  const j = await r.json();
  const s = pickSeller(j && j.code === 0 && j.data);
  if (!s || !s.shopName) throw new Error('CODE_' + ((j && j.code) || 'ERR'));
  return s;
}

// 后台请求带不上 Cookie（第三方限制）时，借已打开的卖家页面再取一次
async function infoViaTab() {
  if (!chrome.scripting || !chrome.scripting.executeScript) throw new Error('NO_SCRIPTING');
  const tabs = await chrome.tabs.query({
    url: ['https://seller.tiktokshopglobalselling.com/*', 'https://*.tiktokshopglobalselling.com/*'],
  });
  if (!tabs.length || !tabs[0].id) throw new Error('NO_SELLER_TAB');

  const [res] = await chrome.scripting.executeScript({
    target: { tabId: tabs[0].id },
    func: async (api) => {
      try {
        const r = await fetch(api, { credentials: 'include', headers: { accept: 'application/json' } });
        const j = await r.json();
        return j && j.code === 0 ? j.data : null;
      } catch (e) {
        return null;
      }
    },
    args: [SELLER_INFO_API],
  });
  const s = pickSeller(res && res.result);
  if (!s || !s.shopName) throw new Error('NO_INFO_IN_TAB');
  return s;
}

async function adsInfoFor(sellerId) {
  // 1) 卖家后台的广告账号（不需要登录 ADS）：primary_adv_id + bind_bc_info
  const seller = await sellerAdsInfo(sellerId).catch(() => null);
  if (seller && seller.adsAccountId) return { ...seller, adsAt: Date.now() };

  // 2) 广告后台 localStorage 抓到的
  const st = await chrome.storage.local.get('adsProfile');
  const a = st.adsProfile || {};
  if (a.advId && (!a.sellerId || !sellerId || String(a.sellerId) === String(sellerId))) {
    return { adsAccountId: String(a.advId), bcId: String(a.bcId || ''), adsSource: 'ads-page', adsAt: Number(a.at || 0) };
  }

  // 3) 老用户的两个店
  const legacy = LEGACY_ADS[sellerId];
  if (legacy) return { ...legacy, adsSource: 'legacy', adsAt: 0 };
  return { adsAccountId: '', bcId: '', adsSource: '', adsAt: 0 };
}

// 卖家后台「广告」页的账号信息：primary_adv_id / bind_bc_info / primary_managed
async function sellerAdsInfo(sellerId) {
  const url = `${SELLER_ADS_INFO}?language=zh&locale=zh&oec_seller_id=${sellerId}`;
  const pick = (d) => {
    if (!d) return null;
    const advs = d.adv_info_in_bc || [];
    const primary = d.primary_adv_id || (advs.find((x) => x.status === 4) || advs[0] || {}).id;
    if (!primary) return null;
    return {
      adsAccountId: String(primary),
      bcId: String((d.bind_bc_info && d.bind_bc_info.id) || ''),
      timeZone: String((d.bind_bc_info && d.bind_bc_info.time_zone) || ''),
      managed: !!d.primary_managed,
      adsSource: 'seller-ads',
    };
  };

  try {
    const r = await fetch(url, { credentials: 'include', headers: { accept: 'application/json' } });
    const j = await r.json();
    if (j && j.code === 0) {
      const p = pick(j.data);
      if (p) return p;
    }
  } catch (e) {
    /* 试页面 */
  }

  try {
    if (chrome.scripting && chrome.scripting.executeScript) {
      const tabs = await chrome.tabs.query({
        url: ['https://seller.tiktokshopglobalselling.com/*', 'https://*.tiktokshopglobalselling.com/*'],
      });
      if (tabs.length && tabs[0].id) {
        const [res] = await chrome.scripting.executeScript({
          target: { tabId: tabs[0].id },
          func: async (u) => {
            try {
              const r = await fetch(u, { credentials: 'include', headers: { accept: 'application/json' } });
              const j = await r.json();
              return j && j.code === 0 ? j.data : null;
            } catch (e) {
              return null;
            }
          },
          args: [url],
        });
        const p = pick(res && res.result);
        if (p) return p;
      }
    }
  } catch (e) {
    /* ignore */
  }
  return null;
}

/**
 * 识别当前登录的店铺 + 广告账号
 * @returns {{profile: object|null, attempts: object[]}}
 */
export async function detectProfileDetailed() {
  const attempts = [];
  let base = null;

  try {
    base = await infoViaBackground();
    attempts.push({ where: 'background', ok: true, shopName: base.shopName });
  } catch (e) {
    attempts.push({ where: 'background', error: String(e.message || e) });
  }

  if (!base) {
    try {
      base = await infoViaTab();
      attempts.push({ where: 'seller-tab', ok: true, shopName: base.shopName });
    } catch (e) {
      attempts.push({ where: 'seller-tab', error: String(e.message || e) });
    }
  }

  if (!base) {
    const id = await cookieSellerId();
    if (id) {
      base = { sellerId: id, shopName: '', region: '', shopCode: '' };
      attempts.push({ where: 'cookie', sellerId: id });
    }
  }

  if (!base || !base.sellerId) return { profile: null, attempts };

  const ads = await adsInfoFor(base.sellerId);
  return { profile: { ...base, ...ads, profileVersion: PROFILE_VERSION, at: Date.now() }, attempts };
}

export async function detectProfile() {
  const { profile } = await detectProfileDetailed();
  if (profile) {
    await chrome.storage.local.set({
      shopProfile: profile,
      shopName: profile.shopName || profile.sellerId,
      shopDetectedAt: profile.at,
    });
  }
  return profile;
}

// 带缓存的店铺信息（默认 30 分钟；检测失败时沿用上一次）
export async function getShopProfile(maxAgeMs = 30 * 60 * 1000) {
  const st = await chrome.storage.local.get(['shopProfile', 'adsProfile']);
  const p = st.shopProfile;
  const a = st.adsProfile || {};
  // 缓存还没过期、资料版本匹配，且广告账号没变化 → 直接用
  const freshEnough = p && p.sellerId && p.profileVersion === PROFILE_VERSION && Date.now() - Number(p.at || 0) < maxAgeMs;
  const adsOutdated = a.advId && (!p || p.adsAccountId !== a.advId || p.adsSource !== 'ads-page');
  if (freshEnough && !adsOutdated) return p;

  const fresh = await detectProfile();
  return fresh || p || null;
}

export async function getShop() {
  const p = await getShopProfile();
  if (!p) return null;
  return p.shopName || p.sellerId;
}
