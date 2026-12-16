// Procore pull for Resero Site (Channel Admin Building). Run in a signed-in Procore tab with Claude in Chrome.
// Read only. Builds window.__mirror in the resero-procore-mirror/1 format that Contract > Procore trail imports.
// Used by the "Channel Procore refresh" scheduled task (weekdays about 7am, noon and 4pm). Keep the two in step.
window.__pullDone = false; window.__pullErr = ''; (async () => {
  const CO = '598134325756429', P = '598134326311047';
  const H = { credentials: 'include', headers: { 'Procore-Company-Id': CO } };
  const get = async (path) => {
    for (let t = 0; t < 4; t++) {
      const r = await fetch(path, H);
      if (r.status === 429) { await new Promise(s => setTimeout(s, 4000 * (t + 1))); continue; }
      if (!r.ok) throw new Error(r.status + ' ' + path.split('?')[0]);
      return r.json();
    }
    throw new Error('429 ' + path.split('?')[0]);
  };
  const all = async (path) => { let out = [], pg = 1; for (;;) { const j = await get(path + (path.includes('?') ? '&' : '?') + 'per_page=300&page=' + pg); out = out.concat(j); if (j.length < 300) return out; pg++; } };
  const pool = async (xs, n, fn) => { const res = new Array(xs.length); let i = 0; await Promise.all(Array.from({ length: n }, async () => { while (i < xs.length) { const k = i++; try { res[k] = await fn(xs[k]); } catch (e) { res[k] = { __err: String(e) }; } } })); return res; };
  const d = s => (s ? String(s).slice(0, 10) : '');
  const nm = u => !u ? '' : typeof u === 'string' ? u : (u.name || [u.first_name, u.last_name].filter(Boolean).join(' ')) + (u.company && u.company.name ? ' (' + u.company.name + ')' : (u.vendor && u.vendor.name ? ' (' + u.vendor.name + ')' : ''));
  const nms = a => (a || []).map(nm).filter(Boolean);
  const txt = h => { if (!h) return ''; const e = document.createElement('div'); e.innerHTML = h; return (e.textContent || '').replace(/\u00a0/g, ' ').replace(/\s+/g, ' ').trim(); };
  const files = a => (a || []).map(f => f.name || f.filename || '').filter(Boolean);

  const toolsAll = await get('/rest/v1.0/companies/' + CO + '/generic_tools');
  const tools = toolsAll.map(t => ({ id: String(t.id), title: t.title, abbr: t.abbreviation || '' }));
  const items = [];
  for (const t of tools) {
    const list = await all('/rest/v1.0/projects/' + P + '/generic_tools/' + t.id + '/generic_tool_items');
    for (const x of list) {
      const pos = x.unformatted_position != null ? String(x.unformatted_position) : String(x.position || '');
      items.push({ id: String(x.id), src: 'generic', tool: t.id, kind: t.title, no: (t.abbr && !String(x.position || '').startsWith(t.abbr) ? t.abbr + '-' : '') + String(x.position || pos),
        title: x.title || '', status: (x.status && (x.status.name || x.status)) || '', created: d(x.created_at), issued: d(x.issued_at), due: d(x.due_date), closed: d(x.closed_at), updated: d(x.updated_at),
        by: nm(x.created_by), from: nm(x.received_from), to: nms(x.assignees), dist: nms(x.distribution_members), private: !!x.private,
        originRfi: x.origin_rfi_id ? String(x.origin_rfi_id) : '', text: txt(x.description), files: files(x.attachments) });
    }
  }
  const rl = await all('/rest/v1.0/projects/' + P + '/rfis');
  const rd = await pool(rl, 4, r => get('/rest/v1.0/projects/' + P + '/rfis/' + r.id));
  rd.forEach((x, k) => {
    if (!x || x.__err) x = rl[k];
    const qs = x.questions || [];
    const ans = []; qs.forEach(q => (q.answers || []).forEach(a => ans.push({ by: nm(a.created_by), at: d(a.answer_date || a.created_at), official: !!a.official, text: a.plain_text_body || txt(a.body || a.rich_text_body), files: files(a.attachments) })));
    const bic = x.ball_in_courts && x.ball_in_courts.length ? x.ball_in_courts : (x.ball_in_court ? [x.ball_in_court] : []);
    items.push({ id: String(x.id), src: 'rfi', kind: 'RFI', no: String(x.number || x.full_number || ''), rev: String(x.revision ?? '0'), current: x.current_revision !== false,
      title: x.subject || '', status: x.status || '', draft: x.status === 'draft', created: d(x.created_at), initiated: d(x.initiated_at), due: d(x.due_date), closed: d(x.time_resolved), updated: d(x.updated_at),
      by: nm(x.created_by), mgr: x.rfi_manager ? (x.rfi_manager.name || '') : '', from: nm(x.received_from), contractor: x.responsible_contractor ? (x.responsible_contractor.name || '') : '',
      to: nms(x.assignees), bic: nms(bic), dist: nms(x.distribution_list || x.distribution), private: !!x.private,
      text: qs.map(q => q.plain_text_body || txt(q.body || q.rich_text_body)).join(' '), files: [].concat(...qs.map(q => files(q.attachments))), answers: ans });
  });
  const sl = await all('/rest/v1.0/projects/' + P + '/submittals');
  const sd = await pool(sl, 4, s => get('/rest/v1.0/projects/' + P + '/submittals/' + s.id));
  const latest = {}; sl.forEach(s => { const k = s.number; if (!latest[k] || String(s.created_at) > String(latest[k].created_at)) latest[k] = s; });
  sd.forEach((x, k) => {
    if (!x || x.__err) x = sl[k];
    items.push({ id: String(x.id), src: 'submittal', kind: 'Submittal', no: String(x.number || ''), rev: String(x.revision ?? '0'), current: latest[x.number] && String(latest[x.number].id) === String(x.id),
      title: x.title || '', status: (x.status && (x.status.name || x.status)) || '', type: (x.type && (x.type.name || x.type)) || '', created: d(x.created_at), issued: d(x.issue_date), due: d(x.due_date), closed: d(x.closed_date || x.closed_at), updated: d(x.updated_at),
      received: d(x.received_date), onSite: d(x.required_on_site_date), by: x.created_by ? (x.created_by.name || '') : '', mgr: x.submittal_manager ? (x.submittal_manager.name || '') : '', from: x.received_from ? (x.received_from.name || '') : '',
      contractor: x.responsible_contractor ? (x.responsible_contractor.name || '') : '', bic: (x.ball_in_court || []).map(u => u.name || ''), dist: (x.distribution_members || []).map(u => u.name || ''), private: !!x.private, text: txt(x.description),
      approvers: (x.approvers || []).map(a => ({ by: a.user ? a.user.name : '', type: a.approver_type || '', response: a.response ? a.response.name : '', sent: d(a.sent_date), due: d(a.due_date), returned: d(a.returned_date), required: a.response_required !== false, step: a.workflow_group_number || 0, comment: a.comment || '', files: files(a.attachments) })) });
  });
  const holders = items.map(i => ({ id: i.id, type: i.src === 'rfi' ? 'Rfi::Header' : i.src === 'submittal' ? 'SubmittalLog' : 'GenericToolItem' }));
  const rel = await pool(holders, 4, h => get('/rest/v1.0/projects/' + P + '/related_items/items?holder_type=' + encodeURIComponent(h.type) + '&holder_id=' + h.id));
  const links = [];
  rel.forEach((j, k) => { ((j && j.items) || []).forEach(x => { const n = (x.type && x.type.name) || ''; links.push({ a: holders[k].id, b: String(x.item_id), bKind: /^RFI/i.test(n) ? 'RFI' : n, bName: x.name || '', note: x.notes || '' }); }); });
  let people = [];
  try { people = (await all('/rest/v1.0/projects/' + P + '/users')).map(u => ({ name: u.name, company: u.vendor ? u.vendor.name : '', email: u.email_address || '', title: u.job_title || '', active: u.is_active !== false })); } catch (e) {}
  const errs = rd.concat(sd, rel).filter(x => x && x.__err).length;
  window.__mirror = { schema: 'resero-procore-mirror/1', pulled: new Date().toISOString(), company: CO, project: P, projectName: 'Channel Admin Building', host: 'https://us02.procore.com', tools, items, links, people };
  return JSON.stringify({ items: items.length, links: links.length, people: people.length, errs, kinds: items.reduce((o, i) => (o[i.kind] = (o[i.kind] || 0) + 1, o), {}) });
})().then(r => { window.__pullResult = r; window.__pullDone = true; }).catch(e => { window.__pullErr = String(e); window.__pullDone = true; });
"started";
