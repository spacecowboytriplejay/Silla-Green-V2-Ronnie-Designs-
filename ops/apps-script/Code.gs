/**
 * Silla Green: website enquiries into the lead sheet.
 *
 * Same pattern as the FR Plus lead sheet: the website posts each enquiry
 * here, this script appends it by header to the Leads tab, and the team
 * works the lead in the management columns. The custom Silla CRM reads
 * from this sheet (or from CRM_WEBHOOK_URL on the website) until it takes over.
 *
 * Script properties (Project Settings > Script properties):
 *   SHARED_SECRET   long random string, the same value as the Vercel env var
 *   ALERT_TO        comma-separated emails for every new enquiry
 *   CONFIRM_LEADS   optional; set to yes to email Fleet Planner leads a copy
 *                   of their estimate (sent from the account that owns this script)
 *
 * Signals tab: anonymous Fleet Transition Planner sessions (fleet mix, prices,
 * country and region; no name or contact details). One row per session,
 * updated as the visitor changes inputs. When that visitor sends a plan
 * request, the Lead ref column links the session to the lead.
 *
 * Setup: paste this file, run setup() once, then Deploy > New deployment >
 * Web app, execute as Me, access Anyone. Copy the /exec URL.
 */

// Partnership and project finance enquiries alert only these people.
// Replace DR_K_EMAIL with Dr K's address (keep the comma).
const RESTRICTED_EMAILS = 'jay@sillaglobal.com, DR_K_EMAIL';

const TAB = 'Leads';
const LISTS = 'Lists';

const INTAKE = [
  'Received (SAST)', 'Ref', 'Brand', 'Name', 'Organisation', 'Email', 'Phone',
  'Enquiry type', 'Fleet size', 'Message', 'Consent', 'Consent version',
  'Page', 'Referrer', 'utm_source', 'utm_medium', 'utm_campaign', 'utm_content',
  'utm_term', 'Routing'
];
const MANAGE = ['Status', 'Owner', 'Next action', 'Next action date', 'Last contact', 'Notes', 'Drive folder'];
const HEADERS = INTAKE.concat(MANAGE);

const SIGNALS = 'Signals';
const SIGNAL_HEADERS = ['Updated (SAST)', 'Session', 'Country', 'Region', 'Currency', 'Days/yr',
  'Diesel price', 'Grid price', 'Solar price', 'Solar share', 'Monthly fuel bill', 'Vehicles',
  'Buses', 'Buses km/day', 'Taxis', 'Taxis km/day', 'Vans', 'Vans km/day', 'Rigid trucks', 'Rigid km/day',
  'Truck-tractors', 'Truck-tractors km/day', 'Cars', 'Cars km/day',
  'Annual saving', 'Saving %', 'Ready share', 'kWh/day', 'Depot kW', 'Solar kWp', 'Storage kWh', 'CO2 t/yr',
  'utm_source', 'utm_medium', 'utm_campaign', 'Referrer host', 'Lead ref'];

const STATUSES = ['New', 'Contacted', 'Qualified', 'Discovery', 'Site assessment', 'Proposal',
  'Negotiation', 'Won', 'Lost', 'Parked', 'Spam'];
const RESTRICTED_TYPES = ['Partnership or project finance'];

function setup() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  ss.setSpreadsheetTimeZone('Africa/Johannesburg');
  let sh = ss.getSheetByName(TAB) || ss.insertSheet(TAB, 0);
  sh.getRange(1, 1, 1, HEADERS.length).setValues([HEADERS])
    .setFontWeight('bold').setBackground('#0b0a09').setFontColor('#F4F2ED');
  sh.getRange(1, INTAKE.length + 1, 1, MANAGE.length).setBackground('#D6B261').setFontColor('#17120a');
  sh.setFrozenRows(1);
  sh.setFrozenColumns(4);
  sh.getRange('G:G').setNumberFormat('@');           // phone stays text (no +27 formula errors)
  sh.getRange('A:A').setNumberFormat('yyyy-mm-dd hh:mm');

  let li = ss.getSheetByName(LISTS) || ss.insertSheet(LISTS);
  li.getRange(1, 1, 1, 2).setValues([['Status', 'Owner']]).setFontWeight('bold');
  li.getRange(2, 1, STATUSES.length, 1).setValues(STATUSES.map(s => [s]));

  const col = h => HEADERS.indexOf(h) + 1;
  const statusRule = SpreadsheetApp.newDataValidation()
    .requireValueInRange(li.getRange(2, 1, STATUSES.length, 1), true).build();
  sh.getRange(2, col('Status'), 2000, 1).setDataValidation(statusRule);
  const ownerRule = SpreadsheetApp.newDataValidation()
    .requireValueInRange(li.getRange('B2:B30'), false).setAllowInvalid(true).build();
  sh.getRange(2, col('Owner'), 2000, 1).setDataValidation(ownerRule);
  const dateRule = SpreadsheetApp.newDataValidation().requireDate().setAllowInvalid(false).build();
  sh.getRange(2, col('Next action date'), 2000, 1).setDataValidation(dateRule).setNumberFormat('yyyy-mm-dd');
  sh.getRange(2, col('Last contact'), 2000, 1).setDataValidation(dateRule).setNumberFormat('yyyy-mm-dd');

  // Overdue follow-ups go red; restricted rows go gold.
  const nad = sh.getRange(2, col('Next action date'), 2000, 1);
  const L = c => columnLetter_(col(c));
  const overdue = SpreadsheetApp.newConditionalFormatRule()
    .whenFormulaSatisfied('=AND($' + L('Next action date') + '2<>"",$' + L('Next action date') + '2<TODAY(),NOT(REGEXMATCH($' + L('Status') + '2,"Won|Lost|Parked|Spam")))')
    .setBackground('#f4c7c3').setRanges([nad]).build();
  const restricted = SpreadsheetApp.newConditionalFormatRule()
    .whenFormulaSatisfied('=$' + L('Routing') + '2="Restricted"')
    .setBackground('#f3e6c4').setRanges([sh.getRange(2, 1, 2000, HEADERS.length)]).build();
  sh.setConditionalFormatRules([overdue, restricted]);
  SpreadsheetApp.flush();
}

function doGet() {
  return json_({ ok: true, service: 'silla-green-enquiries' });
}

function doPost(e) {
  let data;
  try { data = JSON.parse(e.postData.contents); } catch (err) { return json_({ ok: false, error: 'bad_json' }); }
  const props = PropertiesService.getScriptProperties();
  const secret = props.getProperty('SHARED_SECRET');
  if (!secret || data.secret !== secret) return json_({ ok: false, error: 'unauthorised' });

  if (data.kind === 'signal') return signal_(data);

  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const sh = ss.getSheetByName(TAB);
    const now = new Date();
    const ymd = Utilities.formatDate(now, 'Africa/Johannesburg', 'yyMMdd');
    const ref = 'SG-' + ymd + '-' + String(sh.getLastRow()).padStart(3, '0');
    const routing = RESTRICTED_TYPES.indexOf(data.type) >= 0 ? 'Restricted' : 'Sales';
    const rec = {
      'Received (SAST)': now, 'Ref': ref, 'Brand': data.brand || 'Silla Green',
      'Name': data.name, 'Organisation': data.org, 'Email': data.email, 'Phone': data.phone,
      'Enquiry type': data.type, 'Fleet size': data.fleet, 'Message': data.msg,
      'Consent': data.consent ? 'Yes' : 'No', 'Consent version': data.consentVersion,
      'Page': data.page, 'Referrer': data.referrer,
      'utm_source': data.utm_source, 'utm_medium': data.utm_medium, 'utm_campaign': data.utm_campaign,
      'utm_content': data.utm_content, 'utm_term': data.utm_term,
      'Routing': routing, 'Status': 'New'
    };
    const header = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0];
    const row = header.map(h => safe_(rec[h]));
    sh.appendRow(row);
    if (data.session) linkSignal_(ss, data.session, ref);
    alert_(props, rec, routing);
    if (data.page === '/fleet' && props.getProperty('CONFIRM_LEADS') === 'yes') confirm_(rec);
    return json_({ ok: true, ref: ref });
  } finally {
    lock.releaseLock();
  }
}

// One row per planner session; later updates overwrite the same row.
function signal_(d) {
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    let sh = ss.getSheetByName(SIGNALS);
    if (!sh) {
      sh = ss.insertSheet(SIGNALS);
      sh.getRange(1, 1, 1, SIGNAL_HEADERS.length).setValues([SIGNAL_HEADERS])
        .setFontWeight('bold').setBackground('#0b0a09').setFontColor('#F4F2ED');
      sh.setFrozenRows(1);
      sh.getRange('A:A').setNumberFormat('yyyy-mm-dd hh:mm');
    }
    const f = d.fleet || {}, g = k => f[k] || { n: 0, km: 0 };
    const total = ['bus', 'taxi', 'lcv', 'rig', 'hvy', 'car'].reduce((a, k) => a + (Number(g(k).n) || 0), 0);
    const vals = [new Date(), d.session, d.country, d.region, d.cur, d.days, d.dp, d.gp, d.sp, d.s, d.bill || '', total,
      g('bus').n, g('bus').km, g('taxi').n, g('taxi').km, g('lcv').n, g('lcv').km, g('rig').n, g('rig').km,
      g('hvy').n, g('hvy').km, g('car').n, g('car').km,
      d.save, d.pct, d.ready, d.daily, d.depotKw, d.kwp, d.stor, d.co2,
      d.utm_source, d.utm_medium, d.utm_campaign, d.ref].map(v => typeof v === 'number' ? v : safe_(v));
    const hit = sh.getRange('B:B').createTextFinder(String(d.session)).matchEntireCell(true).findNext();
    if (hit && hit.getRow() > 1) sh.getRange(hit.getRow(), 1, 1, vals.length).setValues([vals]);
    else sh.appendRow(vals.concat(['']));
    return json_({ ok: true });
  } finally {
    lock.releaseLock();
  }
}

function linkSignal_(ss, session, ref) {
  const sh = ss.getSheetByName(SIGNALS);
  if (!sh) return;
  const hit = sh.getRange('B:B').createTextFinder(String(session)).matchEntireCell(true).findNext();
  if (hit && hit.getRow() > 1) sh.getRange(hit.getRow(), SIGNAL_HEADERS.indexOf('Lead ref') + 1).setValue(ref);
}

// Optional: the operator gets their own estimate back straight away.
function confirm_(r) {
  if (!/^\S+@\S+\.\S+$/.test(r['Email'] || '')) return;
  const est = String(r['Message'] || '').split('\n').filter(l => /^(Fleet:|Estimate)/.test(l)).join('\n');
  const body = ['Hello ' + String(r['Name'] || '').split(' ')[0] + ',', '',
    'Thank you for using the Silla Green Fleet Transition Planner. Your blueprint reference is ' + r['Ref'] + '.', '',
    'Your estimate:', est, '',
    'An electrification engineer from our team will be in touch within one business day to build your fleet blueprint around your actual routes and duty cycles.', '',
    'Silla Green', 'A Silla Global company', 'www.sillagreen.com'].join('\n');
  try { MailApp.sendEmail({ to: r['Email'], subject: 'Your fleet estimate, ' + r['Ref'], body: body, name: 'Silla Green', replyTo: 'info@sillaglobal.com' }); }
  catch (err) { console.error('Confirmation email failed: ' + err); }
}

function alert_(props, r, routing) {
  const valid = list => (list || '').split(',').map(x => x.trim()).filter(x => /^\S+@\S+\.\S+$/.test(x)).join(',');
  const to = (routing === 'Restricted' && valid(RESTRICTED_EMAILS)) || valid(props.getProperty('ALERT_TO'));
  if (!to) return;
  const subject = (routing === 'Restricted' ? '[Restricted] ' : '') + 'Silla Green enquiry ' + r['Ref'] + ': ' + (r['Organisation'] || r['Name']);
  const body = [
    r['Enquiry type'] + (r['Fleet size'] ? ' · fleet ' + r['Fleet size'] : ''),
    '', r['Message'], '',
    r['Name'] + (r['Organisation'] ? ', ' + r['Organisation'] : ''),
    r['Email'] + (r['Phone'] ? ' · ' + r['Phone'] : ''),
    '', 'Source: ' + [r['utm_source'], r['utm_campaign'], r['utm_content']].filter(String).join(' / ') + ' · ' + (r['Referrer'] || 'direct'),
    'Sheet: ' + SpreadsheetApp.getActiveSpreadsheet().getUrl()
  ].join('\n');
  // An alert that fails to send must never lose the lead: the row is already written.
  try { MailApp.sendEmail({ to: to, subject: subject, body: body, replyTo: r['Email'] || undefined }); }
  catch (err) { console.error('Alert email failed: ' + err); }
}

// Text that starts with = + - @ is written as text, never run as a formula.
function safe_(v) {
  if (v === undefined || v === null) return '';
  if (v instanceof Date) return v;
  const s = String(v).slice(0, 5000);
  return /^[=+\-@]/.test(s) ? "'" + s : s;
}

function json_(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}

function columnLetter_(n) {
  let s = '';
  while (n > 0) { const m = (n - 1) % 26; s = String.fromCharCode(65 + m) + s; n = Math.floor((n - 1) / 26); }
  return s;
}
