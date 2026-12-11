// 店铺任务（challenges/missions）：
//   - 未完成、可去完成的任务（task_status 1/3）
//   - 已完成、待领取奖励的任务（/incentives/unclaimed/get）
import { getShopProfile } from './shop.js';

const API = 'https://api16-normal-sg.tiktokshopglobalselling.com/api/v1/cb/seller/incentives';
const MISSIONS_PAGE = 'https://seller.tiktokshopglobalselling.com/challenges/missions?shop_region=TH';

function query(seller) {
  return `locale=zh-CN&language=zh-CN&oec_seller_id=${seller}&aid=6556&app_name=i18n_ecom_shop`;
}

function fmtLeft(sec) {
  const s = Math.max(0, Number(sec) || 0);
  if (!s) return '已结束';
  const d = Math.floor(s / 86400);
  const h = Math.floor((s % 86400) / 3600);
  const m = Math.floor((s % 3600) / 60);
  if (d > 0) return `还剩 ${d} 天 ${h} 小时`;
  if (h > 0) return `还剩 ${h} 小时 ${m} 分`;
  return `还剩 ${m} 分`;
}

function shapeTasks(j) {
  const data = (j && j.tasks) || {};
  const now = Number(data.current_time) || Math.floor(Date.now() / 1000);
  const list = (data.tasks || [])
    .filter((t) => !t.is_expired)
    // 1=未开始可去完成，3=进行中；4=已完成、5=其他（待领取走 unclaimed 接口）
    .filter((t) => [1, 3].includes(Number(t.task_status)))
    .map((t) => {
      const cond = (t.conds || [])[0] || {};
      const pr = cond.cond_progress || {};
      const rw = (t.rewards || [])[0] || {};
      const avail = String(rw.available_count ?? rw.count ?? '');
      const money = String(rw.available_money_local || '');
      return {
        id: String(t.track_id || t.task_id || ''),
        title: String(t.name || ''),
        reward: String(rw.name || ''),
        rewardLeft: avail ? `${avail} 张${money && money !== '0' ? `（${money}）` : ''}` : '',
        cur: Number(pr.cur || 0),
        total: Number(pr.total || 0),
        start: Number((t.display_time_range || {}).start || 0),
        end: Number((t.display_time_range || {}).end || t.expiration_time || 0),
        leftMs: Math.max(0, Number(t.expiration_time || 0) - now) * 1000,
        link: String(cond.button_link || ''),
      };
    })
    .sort((a, b) => a.leftMs - b.leftMs);

  return { count: list.length, items: list };
}

function shapeClaims(j) {
  const list = (j && j.unclaimed_incentives) || [];
  return list.map((x) => ({
    id: String(x.track_id || ''),
    title: String(x.task_name || ''),
    amount: String(x.display_reward_amount || x.reward_amount || ''),
    currency: String(x.local_currency || ''),
  }));
}

async function getJson(url) {
  try {
    const r = await fetch(url, { credentials: 'include', headers: { accept: 'application/json' } });
    const j = await r.json();
    return j && j.code === 0 ? j : null;
  } catch (e) {
    return null;
  }
}

// 后台拿不到 Cookie 时，借已打开的卖家页面查同一批 URL
async function viaSellerTab(urls) {
  try {
    if (!chrome.scripting || !chrome.scripting.executeScript) return null;
    const tabs = await chrome.tabs.query({
      url: ['https://seller.tiktokshopglobalselling.com/*', 'https://*.tiktokshopglobalselling.com/*'],
    });
    if (!tabs.length || !tabs[0].id) return null;
    const [res] = await chrome.scripting.executeScript({
      target: { tabId: tabs[0].id },
      func: async (list) => {
        const out = [];
        for (const u of list) {
          try {
            const r = await fetch(u, { credentials: 'include', headers: { accept: 'application/json' } });
            const j = await r.json();
            out.push(j && j.code === 0 ? j : null);
          } catch (e) {
            out.push(null);
          }
        }
        return out;
      },
      args: [urls],
    });
    return (res && res.result) || null;
  } catch (e) {
    return null;
  }
}

export async function fetchMissions() {
  const p = await getShopProfile();
  const seller = p && p.sellerId;
  if (!seller) return { ok: false, error: 'NO_SHOP' };

  const qs = query(seller);
  const poolUrl = `${API}/tasks/get?${qs}&reward_kind=0&mission_pool_status=1`;
  const claimUrl = `${API}/unclaimed/get?${qs}`;

  let pool = await getJson(poolUrl);
  let claim = await getJson(claimUrl);

  if (!pool || !claim) {
    const tab = await viaSellerTab([poolUrl, claimUrl]);
    if (tab) {
      pool = pool || tab[0];
      claim = claim || tab[1];
    }
  }

  if (!pool) return { ok: false, error: 'FAILED' };

  const tasks = shapeTasks(pool);
  const claims = shapeClaims(claim);
  return {
    ok: true,
    count: tasks.count,
    items: tasks.items,
    claims,
    claimTotal: (claim && claim.total_incentive_amount) || '',
    missionsUrl: MISSIONS_PAGE,
    at: new Date().toISOString(),
  };
}
