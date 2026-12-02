// Resero Site - AI and email helper (Google Apps Script). The AI keys live in Script properties, never in the app or on GitHub.
// UPDATING TO VERSION 5 (Dec 2026: no shared key; each request is checked against the person's sign-in and project role):
//   1. Update the app first (v3.22.3 or later sends the sign-in with every request). Then paste this whole file over the old one.
//      Your old KEY line is no longer needed and can be deleted.
//   2. Run authoriseHelper once and allow everything it asks for.
//   3. Deploy > Manage deployments > edit > Version: New version > Deploy (the web address stays the same).
//   4. In the app: menu > AI > Test. When it works, empty the Helper key and Admin key boxes and Save.
//   5. Project Settings > Script properties: delete ADMIN_KEY (no longer used).
// NEW SET-UP: script.google.com > New project (in the organisation's helper account, not a personal one) > paste this >
// Project Settings > Script properties > add GEMINI_KEY (aistudio.google.com) and optionally CLAUDE_KEY (platform.claude.com) >
// tick "Show appsscript.json" and paste helper/appsscript.json over it > run authoriseHelper >
// Deploy > New deployment > Web app > Execute as: Me, Who has access: Anyone > copy the /exec address into the app (menu > AI > Helper web address).
// "Anyone" only makes the address reachable: every request except ping must carry a valid sign-in for a member of the project.
// Version 5 has no KEY. If an older copy of this file had a KEY line, it can be deleted.
function doPost(e) {
  const out = o => ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
  let b; try { b = JSON.parse(e.postData.contents); } catch (x) { return out({ error: 'bad request' }); }
  const props = PropertiesService.getScriptProperties();
  // Version 5: no shared key. The app sends the signed-in person's Firebase ID token and the project id; the token is checked
  // with Google, then the person's role is read from the project. The old KEY and ADMIN_KEY are no longer accepted for anything.
  if (b.action === 'ping') return out({ ok: true, version: HELPER_VERSION, auth: 'token', hasKey: !!(props.getProperty('CLAUDE_KEY') || props.getProperty('GEMINI_KEY')), claude: !!props.getProperty('CLAUDE_KEY') });
  let who; try { who = caller_(b); } catch (x) { return out({ error: 'not allowed: ' + x.message }); }
  const ADMIN_ACTIONS = ['inboxGet', 'inboxFile', 'inboxDone', 'sheetLink', 'summaryGet', 'summarySet', 'summaryTest', 'digestGet', 'digestSet', 'digestTest', 'mail'];
  if (ADMIN_ACTIONS.indexOf(b.action) >= 0 && !who.admin) return out({ error: 'not allowed: only a project admin can do this' });
  if (!who.admin && WRITE_ROLES.indexOf(who.role) < 0) return out({ error: 'not allowed: your role on this project cannot use the helper' });
  if (b.action === 'ai' && !rateOk_(who.uid)) return out({ error: 'Too many AI requests in the last hour. Try again later.' });
  if (b.action === 'digestSet' || b.action === 'digestGet' || b.action === 'digestTest') b.pid = who.pid;   // a person can only manage their own project's digest
  // ---- forwarded emails for the Contract section (admins only): read-only search of the script owner's Gmail for one project's tag ----
  if (b.action === 'inboxGet') { try { return out(Object.assign({ ok: true }, inboxGet_(b.tag))); } catch (x) { return out({ error: 'Could not read the mailbox: ' + x.message + '. After updating the helper, run authoriseHelper once.' }); } }
  if (b.action === 'inboxFile') { try { return out(Object.assign({ ok: true }, inboxFile_(b.id, b.n))); } catch (x) { return out({ error: 'Could not fetch the attachment: ' + x.message }); } }
  if (b.action === 'inboxDone') { try { return out({ ok: true, filed: inboxDone_(b.tag, b.id, b.undo) }); } catch (x) { return out({ error: 'Could not mark it as filed: ' + x.message }); } }
  // ---- digest emails built from the project's own data (see the Digest section below) ----
  if (b.action === 'digestGet') { try { return out({ ok: true, cfg: digestConfig_(b.pid) }); } catch (x) { return out({ error: 'Digest settings could not be read: ' + x.message }); } }
  if (b.action === 'digestSet') { try { return out({ ok: true, cfg: digestSet_(b) }); } catch (x) { return out({ error: 'Could not save the digest settings: ' + x.message }); } }
  if (b.action === 'digestTest') { try { return out({ ok: true, sent: digestTest_(b) }); } catch (x) { return out({ error: 'Could not send the test: ' + x.message }); } }
  // ---- an email from the app, for example an invitation (admins only, at most 5 recipients) ----
  if (b.action === 'mail') { try { const to = (b.to || []).map(x => String(x).trim()).filter(x => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(x)).slice(0, 5); if (!to.length) return out({ error: 'No valid address' });
      MailApp.sendEmail({ to: to.join(','), subject: String(b.subject || 'Resero Site').slice(0, 200), htmlBody: String(b.html || ''), name: 'Resero Site', replyTo: String(b.replyTo || '') || undefined }); return out({ ok: true, sent: to.length }); } catch (x) { return out({ error: 'Could not send: ' + x.message }); } }
  // ---- contractor's register kept as a Google Sheet (columns Unit | Description | Contractor | Interior/Exterior? | Completed) ----
  // The sheet is fixed by the first link (Script property REGISTER_SHEET); to point at another sheet, change that property here.
  if (b.action === 'sheetLink') {
    const m = /\/d\/([a-zA-Z0-9_-]{20,})/.exec(String(b.url || '')), id = m ? m[1] : String(b.url || '').trim(), cur = props.getProperty('REGISTER_SHEET');
    if (cur && cur !== id) return out({ error: 'This helper is already linked to another sheet. Change REGISTER_SHEET in the script properties to move it.' });
    try { const ss = SpreadsheetApp.openById(id); props.setProperty('REGISTER_SHEET', id); return out({ ok: true, name: ss.getName(), rows: ss.getSheets()[0].getLastRow(), url: ss.getUrl() }); }
    catch (x) { return out({ error: 'Cannot open that sheet: ' + x.message }); }
  }
  if (b.action === 'sheetRead' || b.action === 'sheetWrite') {
    const id = props.getProperty('REGISTER_SHEET'); if (!id) return out({ error: 'nosheet' });
    let sh; try { sh = SpreadsheetApp.openById(id).getSheets()[0]; } catch (x) { return out({ error: 'Cannot open the register sheet: ' + x.message }); }
    if (b.action === 'sheetRead') { const n = sh.getLastRow(); return out({ ok: true, name: sh.getParent().getName(), rows: n ? sh.getRange(1, 1, n, 5).getDisplayValues() : [] }); }
    const norm = s => String(s || '').toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();
    const lock = LockService.getScriptLock(); lock.waitLock(20000); let set = 0, skipped = 0, added = 0;
    try {
      (b.set || []).forEach(c => { if (norm(sh.getRange(c.row, 2).getDisplayValue()) !== norm(c.desc)) { skipped++; return; } sh.getRange(c.row, 5).setValue(c.value); set++; });   // only if the row is still the same item
      const rows = (b.append || []).map(r => r.slice(0, 5));
      if (rows.length) { const start = sh.getLastRow() + 1; sh.getRange(start, 1, rows.length, 5).setValues(rows); try { sh.getRange(b.styleRow || start - 1, 1, 1, 5).copyTo(sh.getRange(start, 1, rows.length, 5), { formatOnly: true }); } catch (x) {} added = rows.length; }
    } finally { lock.releaseLock(); }
    return out({ ok: true, set, skipped, added });
  }
  // ---- daily summary email: who gets it and when is set from the app ----
  if (b.action === 'summaryGet') { try { return out({ ok: true, cfg: summaryConfig_() }); } catch (x) { return out({ error: 'Summary needs authorising: run authoriseHelper in the script editor (' + x.message + ')' }); } }
  if (b.action === 'summarySet') { try { return out({ ok: true, cfg: summarySet_(b) }); } catch (x) { return out({ error: 'Could not save the summary settings: ' + x.message }); } }
  if (b.action === 'summaryTest') { try { const to = (b.to || []).map(x => String(x).trim()).filter(x => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(x)).slice(0, 5); return out({ ok: true, stats: summaryRun_(to, true), to: to }); } catch (x) { return out({ error: 'Could not send the test: ' + x.message }); } }
  // Claude first when a CLAUDE_KEY is set (Script property; optional CLAUDE_MODEL). If Claude fails (credit used up, outage), Gemini answers instead.
  const ck = props.getProperty('CLAUDE_KEY'), gk = props.getProperty('GEMINI_KEY'); if (!ck && !gk) return out({ error: 'nokey' });
  let claudeErr = '';
  // The admin can pick the model and effort in the app (b.model, b.effort); only known values are accepted.
  const MODELS = ['claude-opus-5-5', 'claude-sonnet-5-5', 'claude-haiku-5-5'], pickM = MODELS.indexOf(b.model) >= 0 ? b.model : null, geminiOnly = b.model === 'gemini';
  if (ck && !geminiOnly) { const c = claudeCall_(ck, pickM || props.getProperty('CLAUDE_MODEL') || 'claude-opus-5-5', b); if (c.ok) return out(c); claudeErr = c.error; if (!gk) return out({ error: 'Claude: ' + claudeErr }); }
  if (!gk) return out({ error: 'Gemini was chosen but the helper has no GEMINI_KEY.' });
  const parts = [{ text: String(b.prompt || '').slice(0, 60000) }];
  if (b.file && b.file.data) parts.push({ inline_data: { mime_type: b.file.mime || 'image/jpeg', data: b.file.data } });
  const call = model => UrlFetchApp.fetch('https://generativelanguage.googleapis.com/v1beta/models/' + model + ':generateContent', { method: 'post', contentType: 'application/json', headers: { 'x-goog-api-key': gk }, muteHttpExceptions: true,
    payload: JSON.stringify({ contents: [{ role: 'user', parts }], generationConfig: { responseMimeType: 'application/json', temperature: 0.2 } }) });
  let model = props.getProperty('GEMINI_MODEL') || 'gemini-3.6-flash', r = call(model);
  if (r.getResponseCode() === 404) {   // model retired: pick the newest Flash model this key can use
    const list = JSON.parse(UrlFetchApp.fetch('https://generativelanguage.googleapis.com/v1beta/models?pageSize=200', { headers: { 'x-goog-api-key': gk }, muteHttpExceptions: true }).getContentText()).models || [];
    const ok = list.filter(m => (m.supportedGenerationMethods || []).indexOf('generateContent') >= 0 && /gemini-[\d.]+-flash$/.test(m.name)).map(m => m.name.replace('models/', '')).sort((a, b) => parseFloat(b.split('-')[1]) - parseFloat(a.split('-')[1]));
    if (ok.length) { model = ok[0]; props.setProperty('GEMINI_MODEL', model); r = call(model); }
  }
  const j = JSON.parse(r.getContentText() || '{}');
  if (r.getResponseCode() !== 200) return out({ error: (claudeErr ? 'Claude: ' + claudeErr + ' | ' : '') + ((j.error && j.error.message) || ('Gemini ' + r.getResponseCode())) });
  const t = (((j.candidates || [])[0] || {}).content || {}).parts || [];
  return out({ ok: true, model, via: 'gemini', fallback: claudeErr || undefined, text: t.map(p => p.text || '').join('') });
}

// One request to Claude (the Messages API). The app's prompts ask for JSON, so Claude is told to reply with JSON only,
// and anything around the JSON (a code fence, a stray sentence) is trimmed off before it goes back to the app.
function claudeCall_(key, model, b) {
  const content = [];
  if (b.file && b.file.data) content.push({ type: 'image', source: { type: 'base64', media_type: b.file.mime || 'image/jpeg', data: b.file.data } });
  content.push({ type: 'text', text: String(b.prompt || '').slice(0, 60000) });
  try {
    const r = UrlFetchApp.fetch('https://api.anthropic.com/v1/messages', { method: 'post', contentType: 'application/json', muteHttpExceptions: true,
      headers: { 'x-api-key': key, 'anthropic-version': '2023-06-01' },
      payload: JSON.stringify(Object.assign({ model: model, max_tokens: 16000 }, ['low', 'medium', 'high', 'xhigh', 'max'].indexOf(b.effort) >= 0 ? { output_config: { effort: b.effort } } : {}, {
        system: 'You are the assistant inside a construction defects app used on New Zealand building sites. Use New Zealand English. Reply with one valid JSON value only: no code fences, no text before or after it.',
        messages: [{ role: 'user', content: content }] })) });
    const code = r.getResponseCode(), j = JSON.parse(r.getContentText() || '{}');
    if (code !== 200) return { ok: false, error: ((j.error && j.error.message) || ('HTTP ' + code)).slice(0, 200) };
    let t = (j.content || []).filter(p => p.type === 'text').map(p => p.text).join('').trim();
    t = t.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '');
    const a = t.search(/[\[{]/), z = Math.max(t.lastIndexOf('}'), t.lastIndexOf(']')); if (a > 0 || (z >= 0 && z < t.length - 1)) { if (a >= 0 && z > a) t = t.slice(a, z + 1); }
    return { ok: true, model: j.model || model, effort: ['low', 'medium', 'high', 'xhigh', 'max'].indexOf(b.effort) >= 0 ? b.effort : 'default', via: 'claude', text: t };
  } catch (x) { return { ok: false, error: String(x.message || x).slice(0, 200) }; }
}

// ================= Daily register summary (email) =================
// Reads the register Google Sheet each afternoon, compares it with the previous day's snapshot and emails a summary:
// what was added, what was completed, what each subcontractor still has open, and a suggested way to tackle it.
// Run sendSummaryTest once (goes to SUMMARY_TEST_TO only), then setupDailySummary to switch on the daily email.
const SUMMARY_TZ = 'Pacific/Auckland';
const APP_URL = 'https://tony-aria-reyna.github.io/defect-tool/';
const ALL_SCOPES = ['https://www.googleapis.com/auth/spreadsheets', 'https://www.googleapis.com/auth/script.send_mail', 'https://www.googleapis.com/auth/script.scriptapp', 'https://www.googleapis.com/auth/script.external_request', 'https://www.googleapis.com/auth/datastore', 'https://www.googleapis.com/auth/gmail.readonly', 'https://www.googleapis.com/auth/userinfo.email'];
const HELPER_VERSION = 5;
// Who gets the summary and when is set from the app (menu > Update the contractor's spreadsheet > Daily summary email) and kept in Script properties.
function summaryConfig_() { const p = PropertiesService.getScriptProperties(); let to = []; try { to = JSON.parse(p.getProperty('SUMMARY_TO') || '[]'); } catch (e) {} return { to: to, hour: parseInt(p.getProperty('SUMMARY_HOUR') || '16', 10), days: summaryDays_(), on: ScriptApp.getProjectTriggers().some(t => t.getHandlerFunction() === 'dailySummary') }; }
function summarySet_(b) { const p = PropertiesService.getScriptProperties(); const to = (b.to || []).map(x => String(x).trim().toLowerCase()).filter(x => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(x)).slice(0, 20); const hour = Math.max(0, Math.min(23, parseInt(b.hour == null ? 16 : b.hour, 10) || 0)); p.setProperty('SUMMARY_TO', JSON.stringify(to)); p.setProperty('SUMMARY_HOUR', String(hour)); if (b.days) { const dd = b.days.map(Number).filter(x => x >= 1 && x <= 7); p.setProperty('SUMMARY_DAYS', JSON.stringify(dd.length ? dd : [1, 2, 3, 4, 5])); } ScriptApp.getProjectTriggers().filter(t => t.getHandlerFunction() === 'dailySummary').forEach(t => ScriptApp.deleteTrigger(t)); if (b.on && to.length) ScriptApp.newTrigger('dailySummary').timeBased().everyDays(1).atHour(hour).nearMinute(0).inTimezone(SUMMARY_TZ).create(); return summaryConfig_(); }

function registerRows_(values) {
  const rows = [];
  for (let i = 0; i < values.length; i++) {
    const a = String(values[i][0] || '').trim(), b = String(values[i][1] || '').trim();
    if (!a || !b || /^(unit|project:?|job no\.?|access:?|date:?)$/i.test(a) || /pre-settlement inspection/i.test(b)) continue;
    const e = String(values[i][4] || '').trim();
    rows.push({ row: i + 1, unit: a, desc: b, sub: String(values[i][2] || '').trim(), ie: String(values[i][3] || '').trim(), done: /^(y|yes|completed?|done|x)$/i.test(e) });
  }
  return rows;
}
function rowKey_(r) { const s = (r.unit + '|' + r.desc).toLowerCase().replace(/[^a-z0-9|]+/g, ' ').replace(/\s+/g, ' ').trim(); let h = 5381; for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) >>> 0; return h.toString(36); }
// prev = { key: 1 (done) | 0 (open) } from the last summary, or null the first time. Returns { subject, html, snapshot, stats }.
function buildSummary_(rows, prev, opt) { const sp = (opt && opt.span) || 'today';
  const esc = s => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const unitLabel = u => /^\d+$/.test(u) ? 'Unit ' + u : u, natural = (a, b) => String(a).localeCompare(String(b), undefined, { numeric: true });
  const snapshot = {}, seen = {}; rows.forEach(r => { let k = rowKey_(r); seen[k] = (seen[k] || 0) + 1; if (seen[k] > 1) k += '~' + seen[k]; r.key = k; snapshot[k] = r.done ? 1 : 0; });
  const open = rows.filter(r => !r.done), done = rows.filter(r => r.done);
  const added = prev ? rows.filter(r => !(r.key in prev)) : [], closed = prev ? rows.filter(r => r.done && prev[r.key] === 0) : [], reopened = prev ? rows.filter(r => !r.done && prev[r.key] === 1) : [];
  // subcontractors: merge spelling by lower case, split "A / B" so each firm sees its share
  const subs = {}; const subName = {};
  open.forEach(r => { const parts = (r.sub || 'Not assigned').split('/').map(x => x.trim()).filter(Boolean); (parts.length ? parts : ['Not assigned']).forEach(n => { const k = n.toLowerCase(), caps = x => (x.match(/[A-Z]/g) || []).length; if (!subName[k] || caps(n) > caps(subName[k])) subName[k] = n; const o = subs[k] = subs[k] || { n: 0, units: {}, int: 0, ext: 0 }; o.n++; o.units[r.unit] = (o.units[r.unit] || 0) + 1; if (/^ext/i.test(r.ie)) o.ext++; else o.int++; }); });
  const subList = Object.keys(subs).map(k => ({ name: subName[k], n: subs[k].n, units: Object.keys(subs[k].units).sort(natural), unitCount: subs[k].units, int: subs[k].int, ext: subs[k].ext })).sort((a, b) => b.n - a.n);
  const byUnit = {}; rows.forEach(r => { const o = byUnit[r.unit] = byUnit[r.unit] || { open: 0, total: 0 }; o.total++; if (!r.done) o.open++; });
  const units = Object.keys(byUnit).filter(u => /^\d+$/.test(u)), unitsDone = units.filter(u => byUnit[u].open === 0), nearly = units.filter(u => byUnit[u].open > 0 && byUnit[u].open <= 2).sort(natural), heavy = units.filter(u => byUnit[u].open > 0).sort((a, b) => byUnit[b].open - byUnit[a].open).slice(0, 6);
  const whereText = U => { const nums = U.filter(u => /^\d+$/.test(u)), other = U.filter(u => !/^\d+$/.test(u)); return [nums.length ? (nums.length === 1 ? 'Unit ' : 'Units ') + nums.slice(0, 24).join(', ') + (nums.length > 24 ? ' +' + (nums.length - 24) + ' more' : '') : '', other.join(', ')].filter(Boolean).join('; '); };
  const pct = rows.length ? Math.round(100 * done.length / rows.length) : 0;
  const link = (href, text) => '<a href="' + esc(href) + '" style="color:#0b63c5;text-decoration:none">' + text + '</a>';
  const appSub = n => (opt.app || '') + '#sub=' + encodeURIComponent(n), appUnit = u => (opt.app || '') + '#unit=' + encodeURIComponent(u), rowLink = r => (opt.url || '').replace(/[#?].*$/, '') + '#gid=' + (opt.gid || 0) + '&range=A' + r.row + ':E' + r.row;
  // three short pointers, from the numbers only
  const plan = [], named = subList.filter(s => s.name !== 'Not assigned'), top = named[0], quick = named.filter(s => s.n <= 3);
  if (top) plan.push('<b>' + esc(top.name) + '</b> holds ' + top.n + ' of ' + open.length + ' open (' + Math.round(100 * top.n / Math.max(1, open.length)) + '%). Start there.');
  if (quick.length) plan.push(quick.length + ' subcontractor' + (quick.length === 1 ? '' : 's') + ' with 3 or fewer: ' + quick.reduce((a, s) => a + s.n, 0) + ' items, one visit each.');
  if (nearly.length) plan.push(nearly.length + ' unit' + (nearly.length === 1 ? '' : 's') + ' within 2 items of finished: ' + nearly.slice(0, 10).map(u => link(appUnit(u), u)).join(', ') + (nearly.length > 10 ? ' +' + (nearly.length - 10) : '') + '.');
  if (subs['not assigned']) plan.push(subs['not assigned'].n + ' open with no subcontractor assigned.');
  if (reopened.length) plan.push(reopened.length + ' reopened after being marked complete.');
  const th = 'style="text-align:left;padding:6px 10px;background:#0b1f33;color:#fff;font-size:12px"', thr = 'style="text-align:right;padding:6px 10px;background:#0b1f33;color:#fff;font-size:12px"', td = 'style="padding:6px 10px;border-bottom:1px solid #e3e7ec;font-size:14px"', tdr = 'style="padding:6px 10px;border-bottom:1px solid #e3e7ec;font-size:14px;text-align:right"';
  const bar = n => '<div style="background:#e9eef4;border-radius:4px;height:8px;width:120px"><div style="background:#d64545;border-radius:4px;height:8px;width:' + Math.max(3, Math.round(120 * n / Math.max(1, subList[0] ? subList[0].n : 1))) + 'px"></div></div>';
  const list = (L, max) => L.length ? '<table cellspacing="0" cellpadding="0" style="border-collapse:collapse;width:100%">' + L.slice(0, max).map(r => '<tr><td ' + td + ' nowrap>' + esc(unitLabel(r.unit)) + '</td><td ' + td + '>' + link(rowLink(r), esc(r.desc.length > 70 ? r.desc.slice(0, 67) + '…' : r.desc)) + '</td><td ' + td + ' nowrap>' + esc(r.sub || '-') + '</td></tr>').join('') + '</table>' + (L.length > max ? '<p style="font-size:12px;color:#667;margin:4px 0 0">+ ' + (L.length - max) + ' more in the ' + link(opt.url || '#', 'register') + '</p>' : '') : '';
  const box = (n, label, col) => '<td style="padding:12px 8px;background:' + col + ';border-radius:10px;text-align:center;width:25%"><div style="font-size:26px;font-weight:700;color:#0b1f33">' + n + '</div><div style="font-size:12px;color:#445">' + label + '</div></td>';
  const h2 = t => '<h2 style="font-size:15px;color:#0b1f33;margin:20px 0 8px">' + t + '</h2>';
  const html = '<div style="font-family:Arial,Helvetica,sans-serif;color:#1c2733;max-width:640px">'
    + '<h1 style="font-size:19px;color:#0b1f33;margin:0 0 2px">' + esc(opt.title || 'Register summary') + '</h1><p style="margin:0 0 12px;color:#667;font-size:13px">' + esc(opt.dateText || '') + (opt.test ? ' · TEST' : '') + '</p>'
    + '<table cellspacing="6" cellpadding="0" style="width:100%"><tr>' + box(open.length, 'open', '#fde8e8') + box(prev ? closed.length : '–', 'completed ' + sp, '#e6f6ec') + box(prev ? added.length : '–', 'added ' + sp, '#fff3c4') + box(pct + '%', 'complete', '#e8f1fb') + '</tr></table>'
    + '<p style="margin:10px 0 0;font-size:13px;color:#445">' + unitsDone.length + ' of ' + units.length + ' units complete' + (heavy.length ? ' · most left: ' + heavy.slice(0, 5).map(u => link(appUnit(u), 'Unit ' + u) + ' (' + byUnit[u].open + ')').join(', ') : '') + '</p>'
    + (plan.length ? h2('Where to start') + '<ul style="margin:0;padding-left:18px;line-height:1.5;font-size:14px">' + plan.slice(0, 4).map(p => '<li>' + p + '</li>').join('') + '</ul>' : '')
    + h2('Open by subcontractor') + '<table cellspacing="0" cellpadding="0" style="border-collapse:collapse;width:100%"><tr><th ' + th + '>Subcontractor</th><th ' + thr + '>Open</th><th ' + th + '></th><th ' + thr + '>Inside</th><th ' + thr + '>Outside</th><th ' + thr + '>Units</th></tr>' + subList.map(s => '<tr><td ' + td + '>' + (s.name === 'Not assigned' ? '<i>Not assigned</i>' : link(appSub(s.name), '<b>' + esc(s.name) + '</b>')) + '</td><td ' + tdr + '><b>' + s.n + '</b></td><td ' + td + '>' + bar(s.n) + '</td><td ' + tdr + '>' + s.int + '</td><td ' + tdr + '>' + s.ext + '</td><td ' + tdr + '>' + s.units.length + '</td></tr>').join('') + '</table>'
    + (prev && closed.length ? h2('Completed ' + sp + ' · ' + closed.length) + list(closed, 8) : '') + (prev && added.length ? h2('Added ' + sp + ' · ' + added.length) + list(added, 8) : '') + (prev && reopened.length ? h2('Reopened · ' + reopened.length) + list(reopened, 8) : '')
    + '<p style="margin-top:20px;font-size:13px">' + link(opt.app || '#', 'Open Resero Site') + ' &nbsp;·&nbsp; ' + link(opt.url || '#', 'Open the register') + '</p>'
    + '<p style="font-size:11px;color:#889;margin:6px 0 0">A subcontractor name opens their open items in the app. An item opens its row in the register. Shared items (for example "MCL / TGW") count under both firms.' + (prev ? '' : ' Today counts start from the next summary.') + '</p></div>';
  return { subject: (opt.test ? 'TEST: ' : '') + (opt.title || 'Register summary') + ': ' + open.length + ' open' + (prev ? ', ' + closed.length + ' completed ' + sp + ', ' + added.length + ' added' : ''), html: html, snapshot: snapshot, stats: { open: open.length, done: done.length, added: added.length, closed: closed.length, reopened: reopened.length, subs: subList.length } };
}
function summaryRun_(to, test) {
  const props = PropertiesService.getScriptProperties(), id = props.getProperty('REGISTER_SHEET'); if (!id) throw new Error('No register sheet is linked yet. Link it from the app first.');
  const ss = SpreadsheetApp.openById(id), sh = ss.getSheets()[0], n = sh.getLastRow(), rows = registerRows_(n ? sh.getRange(1, 1, n, 5).getDisplayValues() : []);
  let prev = null; try { const parts = []; for (let i = 0; i < 20; i++) { const p = props.getProperty('SNAP_' + i); if (p == null) break; parts.push(p); } if (parts.length) prev = JSON.parse(parts.join('')); } catch (e) { prev = null; }
  const out = buildSummary_(rows, prev, { title: (props.getProperty('SUMMARY_TITLE') || 'Miles register') + ': daily summary', dateText: Utilities.formatDate(new Date(), SUMMARY_TZ, 'EEEE d MMMM yyyy'), span: summarySpan_(props.getProperty('SUMMARY_LAST')), url: ss.getUrl(), gid: sh.getSheetId(), name: ss.getName(), app: APP_URL, test: test });
  if (!to || !to.length) throw new Error('No one is set to receive the summary yet.');
  MailApp.sendEmail({ to: to.join(','), subject: out.subject, htmlBody: out.html, name: 'Resero Site' });
  if (!test) { props.setProperty('SUMMARY_LAST', String(Date.now())); const s = JSON.stringify(out.snapshot); for (let i = 0; i < 20; i++) props.deleteProperty('SNAP_' + i); for (let i = 0, k = 0; i < s.length; i += 8000, k++) props.setProperty('SNAP_' + k, s.slice(i, i + 8000)); }
  return out.stats;
}
// Days are 1 = Monday to 7 = Sunday. Weekdays only unless changed in the app. A skipped day is rolled into the next summary.
function summaryDays_() { try { const d = JSON.parse(PropertiesService.getScriptProperties().getProperty('SUMMARY_DAYS') || ''); if (d && d.length) return d; } catch (e) {} return [1, 2, 3, 4, 5]; }
function summarySpan_(last) { const t = parseInt(last || '0', 10); if (!t || Date.now() - t < 30 * 3600 * 1000) return 'today'; return 'since ' + Utilities.formatDate(new Date(t), SUMMARY_TZ, 'EEE d MMM'); }
function dailySummary() { const cfg = summaryConfig_(), day = parseInt(Utilities.formatDate(new Date(), SUMMARY_TZ, 'u'), 10); if (cfg.days.indexOf(day) < 0) return; summaryRun_(cfg.to, false); }
// Run this once from the editor after any update to this script, so Google asks for every permission the helper needs.
function authoriseHelper() { ScriptApp.requireScopes(ScriptApp.AuthMode.FULL, ALL_SCOPES); ensureDigestTrigger_(); Logger.log('All permissions are in place. Daily summary: ' + JSON.stringify(summaryConfig_()) + ' Digests: ' + JSON.stringify(digestAll_().map(c => ({ pid: c.pid, people: (c.recipients || []).length })))); }

// ================= Digest emails from the project's own data =================
// Each morning (7am New Zealand time) the helper reads the project from Firestore with the script owner's Google access and emails:
//  - inspectors (daily): items in their registers newly marked ready for review, each linked straight to the item;
//  - contractors (daily): items sent back, items added, items past their due date, open items by subcontractor;
//  - admins (weekly, Mondays): the week's movement, what is overdue, warranty submissions waiting, maintenance coming up;
//  - the client (monthly, first weekday): what is overdue, due this month and in the next three months.
// Who gets what is set in the app (menu > Email digests) and kept in Script properties (DIGEST_<project id>).
const FS_PROJECT = 'resero-site-tools';
function fsVal_(v) { if (!v) return null; if ('stringValue' in v) return v.stringValue; if ('integerValue' in v) return Number(v.integerValue); if ('doubleValue' in v) return v.doubleValue; if ('booleanValue' in v) return v.booleanValue; if ('nullValue' in v) return null; if ('timestampValue' in v) return v.timestampValue; if ('arrayValue' in v) return (v.arrayValue.values || []).map(fsVal_); if ('mapValue' in v) { const o = {}; Object.keys(v.mapValue.fields || {}).forEach(k => { o[k] = fsVal_(v.mapValue.fields[k]); }); return o; } return null; }
function fsFetch_(url) { const r = UrlFetchApp.fetch(url, { headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() }, muteHttpExceptions: true }); if (r.getResponseCode() !== 200) throw new Error('Reading the project failed (' + r.getResponseCode() + '): ' + r.getContentText().slice(0, 160)); return JSON.parse(r.getContentText()); }
const FS_BASE = () => 'https://firestore.googleapis.com/v1/projects/' + FS_PROJECT + '/databases/(default)/documents/';
function fsGet_(path) { const d = fsFetch_(FS_BASE() + path); return Object.assign(fsVal_({ mapValue: { fields: d.fields || {} } }), { id: d.name.split('/').pop() }); }
function fsList_(path) { const out = []; let tok = ''; do { const j = fsFetch_(FS_BASE() + path + '?pageSize=300' + (tok ? '&pageToken=' + encodeURIComponent(tok) : '')); (j.documents || []).forEach(d => out.push(Object.assign(fsVal_({ mapValue: { fields: d.fields || {} } }), { id: d.name.split('/').pop() }))); tok = j.nextPageToken || ''; } while (tok); return out; }
function digestAll_() { const p = PropertiesService.getScriptProperties().getProperties(); return Object.keys(p).filter(k => /^DIGEST_/.test(k)).map(k => { try { return JSON.parse(p[k]); } catch (e) { return null; } }).filter(Boolean); }
function digestConfig_(pid) { const v = PropertiesService.getScriptProperties().getProperty('DIGEST_' + pid); return v ? JSON.parse(v) : { pid: pid, recipients: [] }; }
function digestSet_(b) { if (!b.pid) throw new Error('No project'); const rec = (b.recipients || []).filter(r => r && /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(r.email || '')).slice(0, 40).map(r => ({ email: String(r.email).toLowerCase(), name: String(r.name || ''), kind: ['inspector', 'contractor', 'admin', 'client'].indexOf(r.kind) >= 0 ? r.kind : 'contractor', freq: ['daily', 'weekly', 'monthly', 'off'].indexOf(r.freq) >= 0 ? r.freq : 'daily', registers: (r.registers || []).map(String).slice(0, 20) }));
  const cfg = { pid: String(b.pid), name: String(b.name || ''), app: String(b.app || APP_URL), recipients: rec }; PropertiesService.getScriptProperties().setProperty('DIGEST_' + cfg.pid, JSON.stringify(cfg)); ensureDigestTrigger_(); return cfg; }
function ensureDigestTrigger_() { if (!ScriptApp.getProjectTriggers().some(t => t.getHandlerFunction() === 'digestDaily')) ScriptApp.newTrigger('digestDaily').timeBased().everyDays(1).atHour(7).inTimezone(SUMMARY_TZ).create(); }
function digestTest_(b) { const cfg = digestConfig_(b.pid), r = (cfg.recipients || []).find(x => x.email === String(b.email || '').toLowerCase()); if (!r) throw new Error('That person is not on the digest list yet. Save the list first.');
  const to = String(b.to || '').trim(); if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(to)) throw new Error('No address to send the test to'); const data = digestData_(cfg.pid), m = digestBuild_(cfg, r, data, true); MailApp.sendEmail({ to: to, subject: 'TEST: ' + m.subject, htmlBody: m.html, name: 'Resero Site' }); return to; }
function digestDaily() { const now = new Date(), dow = parseInt(Utilities.formatDate(now, SUMMARY_TZ, 'u'), 10), dom = parseInt(Utilities.formatDate(now, SUMMARY_TZ, 'd'), 10); if (dow > 5) return;
  const firstWeekday = dom <= 3 && (dom === 1 || dow === 1);
  digestAll_().forEach(cfg => { let data = null; (cfg.recipients || []).forEach(r => { const due = r.freq === 'daily' || (r.freq === 'weekly' && dow === 1) || (r.freq === 'monthly' && firstWeekday); if (!due) return;
    try { data = data || digestData_(cfg.pid); const m = digestBuild_(cfg, r, data, false); if (m.skip) return; MailApp.sendEmail({ to: r.email, subject: m.subject, htmlBody: m.html, name: 'Resero Site' }); PropertiesService.getScriptProperties().setProperty('DLAST_' + cfg.pid + '_' + r.email, String(Date.now())); } catch (e) { console.warn('digest ' + r.email + ': ' + e.message); } }); }); }
function digestData_(pid) { const p = fsGet_('projects/' + pid); return { p: p, D: fsList_('projects/' + pid + '/defects'), docs: (() => { try { return fsList_('projects/' + pid + '/docs'); } catch (e) { return []; } })(), T: (() => { try { return fsList_('projects/' + pid + '/tasks'); } catch (e) { return []; } })(), A: (() => { try { return fsList_('projects/' + pid + '/assets'); } catch (e) { return []; } })() }; }
const dIso_ = d => Utilities.formatDate(d, SUMMARY_TZ, 'yyyy-MM-dd');
const dNz_ = iso => { if (!iso) return ''; const d = new Date(String(iso).slice(0, 10) + 'T00:00:00'); return Utilities.formatDate(d, SUMMARY_TZ, 'd MMM yyyy'); };
const addM_ = (iso, n) => { const d = new Date(String(iso).slice(0, 10) + 'T00:00:00'); d.setMonth(d.getMonth() + n); return dIso_(d); };
const esc_ = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
function digestBuild_(cfg, r, data, test) {
  const props = PropertiesService.getScriptProperties(), last = parseInt(props.getProperty('DLAST_' + cfg.pid + '_' + r.email) || '0', 10);
  const span = r.freq === 'weekly' ? 7 : r.freq === 'monthly' ? 31 : 1, since = new Date(last && !test ? last : Date.now() - span * 864e5).toISOString(), today = dIso_(new Date());
  const app = cfg.app || APP_URL, link = (id, t) => '<a href="' + app + '#id=' + encodeURIComponent(id) + '" style="color:#1f5fa8">' + esc_(t || id) + '</a>';
  const D = data.D, inReg = d => !(r.registers || []).length || (r.registers || []).indexOf(d.source || '') >= 0, open = d => d.status !== 'Closed';
  const moved = (d, rx) => (d.history || []).some(h => String(h.t || '') > since && (rx.test(String(h.txt || '')) || (h.st && rx.test(String(h.st[1] || '')))));
  const H = (t, n) => '<h3 style="font:600 15px Arial;margin:18px 0 6px;color:#011c35">' + esc_(t) + (n != null ? ' <span style="color:#556">(' + n + ')</span>' : '') + '</h3>';
  const ul = (L, max) => '<ul style="margin:0;padding-left:18px;font:14px Arial">' + L.slice(0, max || 25).map(x => '<li style="margin:2px 0">' + x + '</li>').join('') + (L.length > (max || 25) ? '<li>and ' + (L.length - (max || 25)) + ' more in the app</li>' : '') + '</ul>';
  const box = (n, l, c) => '<td style="padding:10px 14px;border:1px solid #dde3ea;border-radius:8px;text-align:center"><div style="font:700 22px Arial;color:' + (c || '#011c35') + '">' + n + '</div><div style="font:12px Arial;color:#556">' + esc_(l) + '</div></td>';
  const tiles = L => '<table cellspacing="6" style="margin:8px 0"><tr>' + L.map(x => box(x[0], x[1], x[2])).join('') + '</tr></table>';
  const item = d => link(d.id, d.id) + ' ' + esc_((d.title || d.desc || '').slice(0, 80)) + (d.unit ? ' · Unit ' + esc_(d.unit) : '');
  let title = '', body = '', skip = false;
  if (r.kind === 'inspector') {
    const mine = D.filter(inReg), wait = mine.filter(d => d.status === 'Ready for review'), fresh = wait.filter(d => moved(d, /^Ready for (inspection|review)/i));
    title = fresh.length + ' new to inspect, ' + wait.length + ' waiting'; skip = !test && !wait.length;
    body = tiles([[fresh.length, 'newly ready for review', '#2f78c4'], [wait.length, 'waiting for you in total'], [mine.filter(d => d.status === 'Open').length, 'open with the contractor']])
      + (fresh.length ? H('Newly ready for review', fresh.length) + ul(fresh.map(item)) : '<p style="font:14px Arial">Nothing new since the last email.</p>')
      + '<p style="font:14px Arial;margin-top:14px"><a href="' + app + '#inspect=1" style="color:#1f5fa8;font-weight:600">Open everything waiting for you</a></p>';
  } else if (r.kind === 'contractor') {
    const mine = D.filter(inReg), back = mine.filter(d => open(d) && moved(d, /^Reopened|sent back/i)), added = mine.filter(d => String(d.created || '') > since), over = mine.filter(d => open(d) && d.status !== 'Ready for review' && d.targetDate && d.targetDate < today);
    const subs = {}; mine.filter(d => d.status === 'Open' || d.status === 'In progress').forEach(d => { const k = d.subcontractor || 'No subcontractor named'; subs[k] = (subs[k] || 0) + 1; });
    title = back.length + ' sent back, ' + added.length + ' new, ' + over.length + ' overdue';
    body = tiles([[mine.filter(d => d.status === 'Open').length, 'open', '#d64545'], [mine.filter(d => d.status === 'In progress').length, 'in progress', '#e39b1b'], [mine.filter(d => d.status === 'Ready for review').length, 'waiting for inspection', '#2f78c4'], [over.length, 'past due date', over.length ? '#d64545' : '#2e9b5f']])
      + (back.length ? H('Sent back to you', back.length) + ul(back.map(item)) : '') + (added.length ? H('New items', added.length) + ul(added.map(item)) : '') + (over.length ? H('Past their due date', over.length) + ul(over.sort((a, b) => String(a.targetDate).localeCompare(String(b.targetDate))).map(d => item(d) + ' · due ' + dNz_(d.targetDate)), 15) : '')
      + H('Open items by subcontractor') + ul(Object.keys(subs).sort((a, b) => subs[b] - subs[a]).map(k => esc_(k) + ': ' + subs[k]), 12);
  } else if (r.kind === 'admin') {
    const wk = d => (d.history || []).filter(h => String(h.t || '') > since), raised = D.filter(d => String(d.created || '') > since), closed = D.filter(d => d.status === 'Closed' && moved(d, /Closed|Accepted and closed|Completed and closed/i)), rfr = D.filter(d => moved(d, /^Ready for (inspection|review)/i)), reo = D.filter(d => moved(d, /^Reopened/i));
    const over = D.filter(d => open(d) && d.targetDate && d.targetDate < today), byReg = {}; D.filter(open).forEach(d => { byReg[d.source || 'Other'] = (byReg[d.source || 'Other'] || 0) + 1; });
    const subs = data.docs.filter(x => x.sub && x.sub.status === 'Awaiting review').length, tDue = data.T.filter(t => t.nextDue && t.nextDue >= today && t.nextDue <= addM_(today, 1)).length, tOver = data.T.filter(t => t.nextDue && t.nextDue < today).length;
    title = 'Week: ' + raised.length + ' raised, ' + closed.length + ' closed, ' + D.filter(open).length + ' still open';
    body = tiles([[raised.length, 'raised'], [closed.length, 'closed', '#2e9b5f'], [rfr.length, 'marked ready for review', '#2f78c4'], [reo.length, 'sent back', '#d64545']])
      + H('Open by register') + ul(Object.keys(byReg).sort().map(k => esc_(k) + ': ' + byReg[k])) + (over.length ? H('Past their due date', over.length) + ul(over.map(item), 15) : '')
      + H('Handover and maintenance') + ul([subs + ' warranty submission' + (subs === 1 ? '' : 's') + ' waiting for your review', tOver + ' maintenance task' + (tOver === 1 ? '' : 's') + ' overdue, ' + tDue + ' due in the next month']);
  } else {
    const p = data.p, pc = p.pcDate || '', items = [];
    data.T.forEach(t => { if (t.nextDue) items.push({ d: t.nextDue, t: 'Maintenance: ' + (t.title || '') + (t.responsible ? ' (' + t.responsible + ')' : '') }); });
    if (pc) data.A.forEach(a => (a.warranties || []).forEach(w => { if (w && w.months) items.push({ d: addM_(w.start || pc, +w.months), t: 'Warranty ends: ' + (a.element || '') + (w.party ? ' (' + w.party + ')' : '') }); }));
    if (p.bwofDue) items.push({ d: p.bwofDue, t: 'Building warrant of fitness due, with the IQP Form 12A certificates' });
    if (pc) { const end = addM_(pc, +(p.dnpMonths || 12)); items.push({ d: end, t: 'Defects notification period ends: defects must be notified before this date' }); items.push({ d: addM_(end, -1), t: 'Final defects walk-through, before the period ends' }); }
    D.filter(d => open(d) && inReg(d) && d.targetDate).forEach(d => items.push({ d: d.targetDate, t: 'Defect ' + d.id + ': ' + (d.title || '').slice(0, 60) }));
    const due3 = addM_(today, 3), monthEnd = addM_(today, 1), over = items.filter(x => x.d < today), now = items.filter(x => x.d >= today && x.d <= monthEnd), soon = items.filter(x => x.d > monthEnd && x.d <= due3);
    const row = x => esc_(dNz_(x.d)) + ': ' + esc_(x.t), srt = L => L.sort((a, b) => a.d.localeCompare(b.d));
    title = over.length + ' overdue, ' + now.length + ' due this month';
    body = tiles([[over.length, 'overdue', over.length ? '#d64545' : '#2e9b5f'], [now.length, 'due this month', '#e39b1b'], [soon.length, 'in the next three months']])
      + (over.length ? H('Overdue', over.length) + ul(srt(over).map(row)) : '') + H('Due this month', now.length) + (now.length ? ul(srt(now).map(row)) : '<p style="font:14px Arial">Nothing due.</p>') + H('Next three months', soon.length) + (soon.length ? ul(srt(soon).map(row)) : '<p style="font:14px Arial">Nothing due.</p>');
  }
  const html = '<div style="max-width:640px;font:14px Arial;color:#1d2733"><div style="background:#011c35;color:#fff;padding:14px 18px;border-radius:8px 8px 0 0;font:600 16px Arial">' + esc_(cfg.name || data.p.name || 'Resero Site') + '</div><div style="padding:6px 18px 18px;border:1px solid #dde3ea;border-top:0;border-radius:0 0 8px 8px">'
    + '<p style="font:14px Arial;color:#556">' + esc_(r.name ? 'Kia ora ' + r.name.split(' ')[0] + ',' : 'Kia ora,') + ' here is your ' + esc_(r.freq) + ' update.</p>' + body
    + '<p style="margin-top:18px;font:13px Arial"><a href="' + app + '" style="color:#1f5fa8">Open Resero Site</a></p><p style="font:11px Arial;color:#889">Sent by Resero Site for ' + esc_(cfg.name || '') + '. Ask the project admin to change how often you get this.</p></div></div>';
  return { subject: (cfg.name || 'Resero Site') + ': ' + title, html: html, skip: skip };
}

// ================= Forwarded emails for the Contract section =================
// Forward an email to your own Gmail address with +tag added (e.g. you+channel@gmail.com), or put [channel] in the subject.
// The app lists what is waiting; you read each one into Intake and mark it as filed. Mail is never changed or deleted here:
// the filed list is kept in Script properties (FILED_<tag>). Search covers the last 180 days.
function inboxTag_(t) { const tag = String(t || '').toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 30); if (!tag) throw new Error('No email tag is set for this project (Contract > Set-up)'); return tag; }
function inboxAddr_(tag) { const e = Session.getEffectiveUser().getEmail() || ''; const i = e.indexOf('@'); return i > 0 ? e.slice(0, i) + '+' + tag + e.slice(i) : ''; }
function inboxFiled_(tag) { try { return JSON.parse(PropertiesService.getScriptProperties().getProperty('FILED_' + tag) || '[]'); } catch (e) { return []; } }
function inboxGet_(t) {
  const tag = inboxTag_(t), addr = inboxAddr_(tag), filed = inboxFiled_(tag), items = [];
  const q = '(' + (addr ? 'deliveredto:' + addr + ' OR ' : '') + 'subject:"[' + tag + ']") newer_than:180d -in:trash';
  GmailApp.search(q, 0, 30).forEach(th => th.getMessages().forEach(m => {
    if (m.isInTrash() || filed.indexOf(m.getId()) >= 0) return;
    const to = (m.getTo() + ',' + m.getCc()).toLowerCase(), subj = m.getSubject() || '';
    if (!(addr && to.indexOf(addr.toLowerCase()) >= 0) && subj.toLowerCase().indexOf('[' + tag + ']') < 0) return;   // other messages in the same thread
    items.push({ id: m.getId(), from: m.getFrom(), to: m.getTo(), date: m.getDate().toISOString(), subject: subj, text: String(m.getPlainBody() || '').slice(0, 30000),
      files: m.getAttachments({ includeInlineImages: false }).map((a, i) => ({ n: i, name: a.getName(), size: a.getSize() })).slice(0, 20) });
  }));
  items.sort((a, b) => a.date < b.date ? -1 : 1);
  return { addr: addr, tag: tag, items: items.slice(0, 40), version: HELPER_VERSION };
}
function inboxFile_(id, n) { const m = GmailApp.getMessageById(String(id)); if (!m) throw new Error('message not found'); const a = m.getAttachments({ includeInlineImages: false })[+n || 0]; if (!a) throw new Error('no such attachment'); if (a.getSize() > 15 * 1024 * 1024) throw new Error('larger than 15 MB: save it from the email and drop it in instead'); return { name: a.getName(), mime: a.getContentType(), data: Utilities.base64Encode(a.getBytes()) }; }
function inboxDone_(t, id, undo) { const tag = inboxTag_(t), p = PropertiesService.getScriptProperties(); let f = inboxFiled_(tag).filter(x => x !== String(id)); if (!undo) f.push(String(id)); f = f.slice(-400); p.setProperty('FILED_' + tag, JSON.stringify(f)); return f.length; }


// ---- who is calling (version 5) ----
// The web API key is the app's public Firebase key (js/config.js); it identifies the project to Google and is not a secret.
const FIREBASE_WEB_KEY = 'AIzaSyC90m5Wetwm6o9YfYuR6An7Sx-yDmatRoQ';
const WRITE_ROLES = ['admin', 'editor', 'contractor', 'client', 'inspector'];
function caller_(b) {
  const tok = String(b.idToken || ''), pid = String(b.pid || '');
  if (!tok) throw new Error('sign in to the app again, then retry (the app needs updating if this keeps happening)');
  if (!/^[A-Za-z0-9_-]{6,64}$/.test(pid)) throw new Error('no project');
  const cache = CacheService.getScriptCache(), ck = 'who_' + Utilities.base64EncodeWebSafe(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, tok + '|' + pid)).slice(0, 40);
  const hit = cache.get(ck); if (hit) return JSON.parse(hit);
  // Google checks the token's signature and expiry and returns the account it belongs to
  const r = UrlFetchApp.fetch('https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=' + FIREBASE_WEB_KEY, { method: 'post', contentType: 'application/json', payload: JSON.stringify({ idToken: tok }), muteHttpExceptions: true });
  if (r.getResponseCode() !== 200) throw new Error('your sign-in has expired, sign in again');
  const u = (JSON.parse(r.getContentText()).users || [])[0]; if (!u || !u.localId) throw new Error('unknown account');
  const uid = u.localId;
  let sup = false; try { sup = (fsGet_('system/admins').uids || []).indexOf(uid) >= 0; } catch (x) {}
  let role = ''; try { const p = fsGet_('projects/' + pid); role = (p.members || {})[uid] || ''; } catch (x) {}
  if (!role && !sup) throw new Error('you are not a member of this project');
  const who = { uid: uid, email: String(u.email || '').toLowerCase(), verified: !!u.emailVerified, pid: pid, role: role, admin: sup || role === 'admin' };
  cache.put(ck, JSON.stringify(who), 300);
  return who;
}
// At most 120 AI requests per person per hour, so a leaked sign-in cannot run up the AI bill.
function rateOk_(uid) { const c = CacheService.getScriptCache(), k = 'rate_' + uid + '_' + Math.floor(Date.now() / 3600000), n = Number(c.get(k) || 0); if (n >= 120) return false; c.put(k, String(n + 1), 3700); return true; }
