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
    alert_(props, rec, routing);
    return json_({ ok: true, ref: ref });
  } finally {
    lock.releaseLock();
  }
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
