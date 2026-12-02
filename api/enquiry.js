// Silla Green enquiry intake.
// Validates the website form, drops spam, and forwards the enquiry to the
// Google Apps Script that writes the lead sheet. Optionally copies it to the
// Silla CRM. Env vars (Vercel, Production):
//   SHEET_WEBHOOK_URL  the Apps Script web app /exec URL
//   SHEET_SECRET       the same value as SHARED_SECRET in the script
//   CRM_WEBHOOK_URL    optional; receives the same JSON (minus the secret), non-blocking

const TYPES = new Set([
  'EV bus programmes', 'Taxi rank electrification', 'Freight and logistics fleets', 'Yellow machines',
  'Depot, corridor and site hubs', 'Solar and storage', 'Partnership or project finance', 'Something else'
]);
const FLEET = new Set(['', '1-10', '11-50', '51-200', '200+']);
const CONSENT_VERSION = 'sg-2026-12-02';

const clip = (v, n) => (typeof v === 'string' ? v.trim().slice(0, n) : '');

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') { res.setHeader('Allow', 'POST'); return res.status(405).json({ ok: false }); }

  let b = req.body;
  if (typeof b === 'string') { try { b = JSON.parse(b); } catch { b = {}; } }
  b = b || {};

  // Spam: honeypot filled, or submitted faster than a person can type.
  const elapsed = Date.now() - Number(b.t0 || 0);
  if (clip(b.website, 200) || !(elapsed > 2500)) return res.status(200).json({ ok: true, ref: 'SG-RECEIVED' });

  const d = {
    brand: 'Silla Green',
    name: clip(b.name, 120),
    org: clip(b.org, 160),
    email: clip(b.email, 160).toLowerCase(),
    phone: clip(b.phone, 40).replace(/[^\d+()\s-]/g, ''),
    type: TYPES.has(b.type) ? b.type : 'Something else',
    fleet: FLEET.has(b.fleet) ? b.fleet : '',
    msg: clip(b.msg, 4000),
    consent: b.consent === true,
    consentVersion: CONSENT_VERSION,
    page: clip(b.page, 300),
    session: String(b.session || '').replace(/[^a-z0-9]/gi, '').slice(0, 32),
    referrer: clip(b.referrer, 300),
    utm_source: clip(b.utm_source, 120), utm_medium: clip(b.utm_medium, 120),
    utm_campaign: clip(b.utm_campaign, 120), utm_content: clip(b.utm_content, 120), utm_term: clip(b.utm_term, 120)
  };
  if (!d.name || !/^\S+@\S+\.\S+$/.test(d.email) || !d.msg) return res.status(400).json({ ok: false, error: 'missing_fields' });
  if (!d.consent) return res.status(400).json({ ok: false, error: 'consent_required' });

  const url = process.env.SHEET_WEBHOOK_URL, secret = process.env.SHEET_SECRET;
  if (!url || !secret) return res.status(503).json({ ok: false, error: 'not_configured', fallback: true });

  const crm = process.env.CRM_WEBHOOK_URL;
  const crmSend = crm ? fetch(crm, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(d), signal: AbortSignal.timeout(4000) }).catch(() => null) : null;

  try {
    const r = await fetch(url, {
      method: 'POST', redirect: 'follow',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ ...d, secret }),
      signal: AbortSignal.timeout(15000)
    });
    const out = await r.json().catch(() => null);
    if (crmSend) await crmSend;
    if (!out || !out.ok) return res.status(502).json({ ok: false, error: 'sheet_error', fallback: true });
    return res.status(200).json({ ok: true, ref: out.ref });
  } catch (err) {
    if (crmSend) await crmSend;
    return res.status(502).json({ ok: false, error: 'sheet_unreachable', fallback: true });
  }
};
