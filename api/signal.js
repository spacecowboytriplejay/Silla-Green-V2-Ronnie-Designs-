// Fleet Transition Planner demand signal.
// Records what operators enter in the planner (fleet mix, distances, prices,
// coarse country and region) with no name, contact details or IP address.
// One row per planner session, upserted by the Apps Script into the Signals tab.
//
// Off until SIGNALS_ON=1 is set on Vercel. Set it only after the Apps Script
// version that understands kind:'signal' is deployed, so signals never land
// in the Leads tab.

const CUR = new Set(['ZAR', 'USD', 'BWP', 'NAD', 'KES', 'NGN', 'XXX']);
const CLASSES = ['bus', 'taxi', 'lcv', 'rig', 'hvy', 'car'];
const num = (v, min, max) => { const x = Number(v); return Number.isFinite(x) ? Math.min(max, Math.max(min, x)) : 0; };
const txt = (v, n) => (typeof v === 'string' ? v.replace(/[^\w .:/@-]/g, '').slice(0, n) : '');
const dec = v => { try { return decodeURIComponent(v || ''); } catch { return ''; } };

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') { res.setHeader('Allow', 'POST'); return res.status(405).end(); }
  if (process.env.SIGNALS_ON !== '1') return res.status(204).end();
  const url = process.env.SHEET_WEBHOOK_URL, secret = process.env.SHEET_SECRET;
  if (!url || !secret) return res.status(204).end();

  let b = req.body;
  if (typeof b === 'string') { try { b = JSON.parse(b); } catch { b = {}; } }
  b = b || {};
  const session = String(b.session || '').replace(/[^a-z0-9]/gi, '').slice(0, 32);
  if (!session) return res.status(400).end();

  const fleet = {};
  for (const k of CLASSES) {
    const f = (b.fleet && b.fleet[k]) || {};
    fleet[k] = { n: Math.round(num(f.n, 0, 100000)), km: Math.round(num(f.km, 0, 2000)) };
  }
  const h = req.headers;
  const d = {
    kind: 'signal', secret, session,
    country: txt(h['x-vercel-ip-country'] || '', 2),
    region: txt(dec(h['x-vercel-ip-country-region']), 8),
    cur: CUR.has(b.cur) ? b.cur : 'XXX',
    days: num(b.days, 0, 366), dp: num(b.dp, 0, 1e6), gp: num(b.gp, 0, 1e6), sp: num(b.sp, 0, 1e6),
    s: num(b.s, 0, 1), bill: num(b.bill, 0, 1e12), fleet,
    save: num(b.save, -1e13, 1e13), pct: num(b.pct, -1000, 100), ready: num(b.ready, 0, 1),
    daily: num(b.daily, 0, 1e9), depotKw: num(b.depotKw, 0, 1e9), kwp: num(b.kwp, 0, 1e9),
    stor: num(b.stor, 0, 1e9), co2: num(b.co2, -1e9, 1e9),
    page: txt(b.page, 60), utm_source: txt(b.utm_source, 80), utm_medium: txt(b.utm_medium, 80),
    utm_campaign: txt(b.utm_campaign, 80), ref: txt(b.ref, 120)
  };
  if (!CLASSES.some(k => fleet[k].n > 0)) return res.status(204).end();

  try {
    await fetch(url, {
      method: 'POST', redirect: 'follow',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(d), signal: AbortSignal.timeout(9000)
    });
  } catch { /* a lost signal is acceptable; it never blocks the visitor */ }
  return res.status(204).end();
};
