// Email a defect from the person's own mailbox, with no server: the app writes the email and the person's own
// email program sends it, so it comes from them and sits in their Sent items.
//   Computer: an Outlook draft (.eml marked unsent) with the PDF attached and the link in the message. Opening the
//             downloaded file pops it up in Outlook, addressed and ready to send.
//   Phone:    the email app opens addressed, with the subject, message and link (phones cannot attach a file this way);
//             "Share the PDF" sends the PDF through the share sheet when it is wanted as well.
// The To and CC used for each responsible party are remembered for next time (on the device, and on the project
// when an admin sends, so the rest of the team gets them too).
import { S, can, isMajor } from './state.js';
import { $, esc, toast, modal, closeModal, busy, nzDate, isMobile, safeName, download } from './util.js';
import { APP } from './config.js';

const KEY = 'mailTo';
const who = d => d.responsible || d.subcontractor || '';
function remembered(d) {
  const r = who(d), pid = S.project.id; let loc = {};
  try { loc = ((JSON.parse(localStorage.getItem(KEY) || '{}'))[pid] || {})[r] || {}; } catch (e) {}
  const proj = ((S.project.mailTo || {})[r]) || {};
  const all = ((S.project.mailTo || {})['*']) || {};
  return { to: loc.to || proj.to || '', cc: loc.cc || proj.cc || all.cc || '' };
}
async function remember(d, to, cc) {
  const r = who(d), pid = S.project.id; if (!r) return;
  try { const all = JSON.parse(localStorage.getItem(KEY) || '{}'); all[pid] = { ...(all[pid] || {}), [r]: { to, cc } }; localStorage.setItem(KEY, JSON.stringify(all)); } catch (e) {}
  if (can.admin && can.admin() && S.store.updateProject) {
    const m = { ...(S.project.mailTo || {}), [r]: { to, cc } };
    try { await S.store.updateProject(pid, { mailTo: m }); S.project.mailTo = m; } catch (e) { /* kept on this device anyway */ }
  }
}
const addrs = s => String(s || '').split(/[;,\s]+/).map(x => x.trim()).filter(x => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(x));
const bad = s => String(s || '').split(/[;,\s]+/).map(x => x.trim()).filter(x => x && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(x));

// First name for an address: from the project's people, else from the address itself (nicholas.french@ -> Nicholas)
const cap = w => w ? w[0].toUpperCase() + w.slice(1) : '';
export function firstName(email) {
  const e = String(email || '').toLowerCase(), info = Object.values(S.project.memberInfo || {}).find(i => (i.email || '').toLowerCase() === e);
  const n = info && info.name && !/@/.test(info.name) ? info.name : e.split('@')[0].split(/[._-]/)[0];
  return cap(String(n || '').trim().split(/\s+/)[0]);
}
export function greeting(to) { const n = to.map(firstName).filter(Boolean); return !n.length ? 'Hi,' : n.length === 1 ? `Hi ${n[0]},` : n.length === 2 ? `Hi ${n[0]} and ${n[1]},` : 'Hi all,'; }
const myName = () => String((S.user && S.user.name) || '').split(/\s+/).map(cap).join(' ');
export function subjectOf(d, isNew) {
  const p = S.project;
  return `${isMajor(d) ? 'URGENT: ' : ''}${p.name} - ${d.id}${d.unit ? ' - Unit ' + d.unit : ''} - ${d.title || 'Defect'}${isNew ? '' : ' (' + (d.status || 'update') + ')'}`;
}
// the message, as plain lines; the same words go into the HTML version with the link made clickable
export function messageOf(d, isNew, link, attached, to) {
  const p = S.project, where = [d.block && 'Block ' + d.block, d.level && 'Level ' + d.level, d.unit && 'Unit ' + d.unit, d.room].filter(Boolean).join(', ');
  const L = [greeting(to || []), '', isNew ? `A new defect has been raised on ${p.name}:` : `An update on ${d.id} on ${p.name}:`, '', `${d.id}: ${d.title || ''}`.trim()];
  if (where) L.push('Where: ' + where);
  if (d.severity) L.push('Category: ' + d.severity);
  if (!isNew && d.status) L.push('Status: ' + d.status);
  if (d.targetDate) L.push('Due: ' + nzDate(d.targetDate));
  if (who(d)) L.push('Responsible: ' + who(d));
  if (d.desc) L.push('', d.desc);
  if (d.action) L.push('', 'Action required: ' + d.action);
  L.push('', `Open ${d.id} in ${APP.name}`);
  if (attached) L.push('The PDF with the photos and where it is on the plan is attached.');
  L.push('', `Please mark it Ready for review in ${APP.name} once it is fixed.`, '', 'Thanks', myName());
  return L.join('\n');
}
// the "Open D-140 in Resero Site" line becomes a link showing just those words; the web address stays hidden behind it
const htmlOf = (text, link, d) => { const line = `Open ${d.id} in ${APP.name}`; return '<div style="font-family:Calibri,Arial,sans-serif;font-size:11pt">' + text.split('\n').map(l => l === line ? `<a href="${esc(link)}">${esc(line)}</a>` : l ? esc(l) : '&nbsp;').map(l => `<div>${l}</div>`).join('') + '</div>'; };

// An email file Outlook opens as a new draft: "X-Unsent: 1" and no From line, so it is sent from the person's own account.
const b64 = bytes => { let s = ''; const u = new Uint8Array(bytes); for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000)); return btoa(s).replace(/.{76}/g, '$&\r\n'); };
const b64t = t => b64(new TextEncoder().encode(t));
const hdr = t => /^[\x20-\x7e]*$/.test(t) ? t : '=?UTF-8?B?' + btoa(unescape(encodeURIComponent(t))) + '?=';
export function buildEml({ to, cc, subject, text, html, files = [] }) {
  const B = 'rs' + Math.random().toString(36).slice(2), A = 'ra' + Math.random().toString(36).slice(2), lines = [];
  lines.push('X-Unsent: 1', 'To: ' + to.join(', '));
  if (cc.length) lines.push('Cc: ' + cc.join(', '));
  lines.push('Subject: ' + hdr(subject), 'MIME-Version: 1.0', `Content-Type: multipart/mixed; boundary="${B}"`, '', `--${B}`,
    `Content-Type: multipart/alternative; boundary="${A}"`, '',
    `--${A}`, 'Content-Type: text/plain; charset="utf-8"', 'Content-Transfer-Encoding: base64', '', b64t(text),
    `--${A}`, 'Content-Type: text/html; charset="utf-8"', 'Content-Transfer-Encoding: base64', '', b64t(html), `--${A}--`);
  files.forEach(f => lines.push(`--${B}`, `Content-Type: ${f.type}; name="${f.name.replace(/"/g, '')}"`, 'Content-Transfer-Encoding: base64', `Content-Disposition: attachment; filename="${f.name.replace(/"/g, '')}"`, '', b64(f.bytes)));
  lines.push(`--${B}--`, '');
  return new Blob([lines.join('\r\n')], { type: 'message/rfc822' });
}
function mailtoUrl(to, cc, subject, text) {
  // mail apps cut long links: keep the message within about 1,800 characters
  const body = text.length > 1800 ? text.slice(0, 1700) + '\n…' : text;
  return 'mailto:' + to.map(encodeURIComponent).join(',') + '?' + [cc.length ? 'cc=' + cc.map(encodeURIComponent).join(',') : '', 'subject=' + encodeURIComponent(subject), 'body=' + encodeURIComponent(body)].filter(Boolean).join('&');
}

// The quiet offer after a new item is saved: a bar, gone in 15 seconds if not wanted.
export function offerEmail(id, ctx) {
  if (localStorage.getItem('mailOffer') === 'off') return;
  const box = $('done'); if (!box) return; clearTimeout(offerEmail.t);
  box.innerHTML = `<div class="m"><b>✉ Email ${esc(id)}?</b> Open a ready-made email from your own mailbox, with the PDF and link.</div>`;
  const btn = (l, c, fn) => { const b = document.createElement('button'); b.textContent = l; if (c) b.className = c; b.onclick = () => { box.classList.remove('show'); fn(); }; box.appendChild(b); };
  btn('Not now', '', () => {}); btn('Never ask', '', () => { localStorage.setItem('mailOffer', 'off'); toast('It will not ask again on this device. ✉ Email is always in the item window.', 5000); });
  btn('✉ Email it', 'go', () => { const d = S.defects.find(x => x.id === id); if (d) emailItem(d, { ...ctx, isNew: true }); else toast(id + ' is still saving. Open it and tap ✉ Email.'); });
  box.classList.add('show'); offerEmail.t = setTimeout(() => box.classList.remove('show'), 15000);
}

// ctx: { isNew, link (the item's web address), makePdf: async () => Blob, pdfName }
export function emailItem(d, ctx) {
  const R = remembered(d), phone = isMobile(), canFiles = (() => { try { return !!(navigator.canShare && navigator.canShare({ files: [new File(['x'], 'x.pdf', { type: 'application/pdf' })] })); } catch (e) { return false; } })();
  const people = [...new Set(Object.values(S.project.memberInfo || {}).map(i => i.email).filter(Boolean))].sort();
  modal(`<h2>✉ Email ${esc(d.id)}</h2>
  <p class="note">${phone ? 'Opens your email app with this filled in. It is sent from your own email.' : 'Opens a draft in Outlook from your own email, with the PDF attached. Check it and press Send.'}</p>
  <label class="f">To${who(d) ? ` <span class="muted small">(${esc(who(d))}; remembered for next time)</span>` : ''}<input id="emTo" autocomplete="off" value="${esc(R.to)}" placeholder="name@company.co.nz; another@company.co.nz"></label>
  <label class="f">CC<input id="emCc" autocomplete="off" value="${esc(R.cc)}" placeholder="optional; as many as you like, separated by ;"></label>
  <div id="emSug" class="emsug" hidden></div>
  <label class="f">Subject<input id="emSub" value="${esc(subjectOf(d, ctx.isNew))}"></label>
  <label class="f">Message<textarea id="emMsg" rows="10">${esc(messageOf(d, ctx.isNew, ctx.link, true, addrs(R.to)))}</textarea></label>
  ${phone ? '' : '<label class="opt"><input type="checkbox" id="emPdf" checked> <span><b>Attach the PDF</b> <span class="muted small">photos, plan cut-out and latest update</span></span></label>'}
  <div class="act"><button id="emX">Cancel</button>${phone && canFiles ? '<button id="emShare">Share the PDF</button>' : ''}${phone ? '' : '<button id="emPlain" title="Opens straight away, with the link but no PDF">Without the PDF</button>'}<button class="go" id="emGo">${phone ? 'Open in email app' : 'Open in Outlook'}</button></div>`);
  const read = () => {
    const to = addrs($('emTo').value), cc = addrs($('emCc').value), wrong = [...bad($('emTo').value), ...bad($('emCc').value)];
    if (wrong.length) { toast('Check this address: ' + wrong[0], 5000); return null; }
    if (!to.length) { toast('Add who it goes to'); $('emTo').focus(); return null; }
    return { to, cc, subject: $('emSub').value.trim() || subjectOf(d, ctx.isNew), text: $('emMsg').value };
  };
  // a plain email cannot hide a web address behind words: the address goes under the line, and the PDF line comes out
  const line = `Open ${d.id} in ${APP.name}`, plainText = t => t.replace(/\nThe PDF with the photos and where it is on the plan is attached\./, '').replace(line, line + ':\n' + ctx.link);
  const keep = m => remember(d, m.to.join('; '), m.cc.join('; '));
  $('emX').onclick = closeModal;
  // Suggestions for the address being typed (after the last ;). Picking one adds it and leaves room for the next.
  const sug = $('emSug'); let field = null;
  const showSug = inp => { field = inp; const parts = inp.value.split(';'), q = parts[parts.length - 1].trim().toLowerCase(), have = new Set(addrs(inp.value));
    const hits = people.filter(e => !have.has(e) && (!q || e.toLowerCase().includes(q) || firstName(e).toLowerCase().startsWith(q))).slice(0, 6);
    if (!hits.length) { sug.hidden = true; return; }
    sug.innerHTML = hits.map(e => `<button type="button" data-e="${esc(e)}"><b>${esc(firstName(e))}</b> ${esc(e)}</button>`).join('');
    inp.parentNode.appendChild(sug); sug.hidden = false; };
  sug.addEventListener('mousedown', e => e.preventDefault());
  sug.onclick = e => { const b = e.target.closest('button'); if (!b || !field) return; const parts = field.value.split(';'); parts[parts.length - 1] = ' ' + b.dataset.e;
    field.value = parts.map(x => x.trim()).filter(Boolean).join('; ') + '; '; field.focus(); field.dispatchEvent(new Event('input')); };
  ['emTo', 'emCc'].forEach(id => { const i = $(id); i.onfocus = () => showSug(i); i.addEventListener('input', () => showSug(i)); i.onblur = () => setTimeout(() => { if (document.activeElement !== i) sug.hidden = true; }, 150); });
  // the greeting follows the To line, unless the first line was changed by hand
  let lastHi = greeting(addrs(R.to));
  $('emTo').addEventListener('input', () => { const t = $('emMsg'), first = t.value.split('\n')[0]; if (first !== lastHi) return; lastHi = greeting(addrs($('emTo').value)); t.value = lastHi + t.value.slice(first.length); });
  const plain = m => { keep(m); closeModal(); location.href = mailtoUrl(m.to, m.cc, m.subject, plainText(m.text)); };
  // on a computer, an Outlook draft can carry a real link; a plain mailto email cannot
  const draft = (m, pdf) => { const t = pdf ? m.text : m.text.replace(/\nThe PDF with the photos and where it is on the plan is attached\./, '');
    download(buildEml({ ...m, text: plainText(t), html: htmlOf(t, ctx.link, d), files: pdf ? [pdf] : [] }), safeName(d.id) + ' - email.eml'); };
  const ready = () => { modal(`<h2>✉ Email ready</h2><p>Open <b>${esc(safeName(d.id))} - email.eml</b> from your downloads. It opens in Outlook as a new email from your account. Check it and press Send.</p>
      <p class="muted small">Tip: in Chrome or Edge, click the arrow beside the download and choose "Always open files of this type", so next time it pops straight up in Outlook.</p>
      <div class="act"><button class="go" id="erOk">Done</button></div>`); $('erOk').onclick = closeModal; };
  if ($('emPlain')) $('emPlain').onclick = () => { const m = read(); if (!m) return; keep(m); closeModal(); draft(m, null); ready(); };
  if ($('emShare')) $('emShare').onclick = async () => { const m = read(); if (!m) return; keep(m); const bz = busy('Building the PDF…');
    try { const pdf = await ctx.makePdf(); bz.done(); const f = new File([pdf], ctx.pdfName, { type: 'application/pdf' });
      try { await navigator.clipboard.writeText(m.to.join('; ')); } catch (e) {}
      closeModal(); toast('Choose Outlook. The addresses are copied: paste them into To.', 6000);
      await navigator.share({ files: [f], title: m.subject, text: m.text }); } catch (e) { bz.done(); if (!e || e.name !== 'AbortError') toast('Could not share the PDF: ' + (e && e.message || e), 6000); } };
  $('emGo').onclick = async () => {
    const m = read(); if (!m) return;
    if (phone || !$('emPdf').checked) return plain(m);
    keep(m); const bz = busy('Building the email for ' + d.id + '…');
    try {
      const pdf = await ctx.makePdf(), bytes = await pdf.arrayBuffer();
      const eml = buildEml({ ...m, html: htmlOf(m.text, ctx.link, d), files: [{ name: ctx.pdfName, type: 'application/pdf', bytes }] });
      bz.done(); closeModal(); download(eml, safeName(d.id) + ' - email.eml');
      modal(`<h2>✉ Email ready</h2><p>Open <b>${esc(safeName(d.id))} - email.eml</b> from your downloads (the bar at the bottom or top of the browser, or your Downloads folder). It opens in Outlook as a new email from your account, with the PDF attached. Check it and press Send.</p>
      <p class="muted small">Tip: in Chrome or Edge, click the arrow beside the download and choose "Always open files of this type", so next time it pops straight up in Outlook. If it opens as a message you cannot edit (the new Outlook can do this), use Without the PDF instead and attach the PDF yourself.</p>
      <div class="act"><button id="erPlain">Without the PDF</button><button class="go" id="erOk">Done</button></div>`);
      $('erOk').onclick = closeModal; $('erPlain').onclick = () => { closeModal(); location.href = mailtoUrl(m.to, m.cc, m.subject, plainText(m.text)); };
    } catch (e) { console.error(e); bz.done(); toast(/fetch|CORS/i.test(e.message) ? 'Photos or plans could not be read. Check your connection, or use Without the PDF.' : 'Could not build the email: ' + e.message, 7000); }
  };
}
