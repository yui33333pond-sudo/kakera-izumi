// 画面が使う読み書き。本物（Supabase）とお試し（?demo：content/demo.json をメモリで）の2つ
import { q, enc } from './api.js?v=40';

const today = () => { const d = new Date(); return new Date(d.getTime() - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 10); };
const one = (x) => (Array.isArray(x) ? x[0] || null : x || null);
const like = (t) => `"*${String(t).replace(/["\\]/g, '')}*"`;

// ---------- 本物 ----------
export const live = {
  async home() {
    const [rulebooks, standards, prog, heat, scenes, sprog, qs, revs, checks, allq] = await Promise.all([
      q('rulebooks', 'select=key,name,color,kind&order=sort'),
      q('standards', 'select=id,rulebook,code,name,sort&is_current=eq.true&order=sort'),
      q('standard_progress', 'select=*'),
      q('standard_heat', 'select=*'),
      q('scenes', 'select=id,key,phase,name,sort&order=sort'),
      q('scene_progress', 'select=*'),
      q('questions', 'select=id,body,count,last_at,question_links(manual,standard_id,paragraphs(standard_id))&order=last_at.desc,created_at.desc&limit=6'),
      q('revisions', 'select=*&state=in.(new,taken)&order=detected_at.desc'),
      q('checks', 'select=at,ok&order=at.desc&limit=5'),
      q('questions', 'select=id,body,count,last_at,question_links(manual,standard_id,paragraphs(standard_id))&order=created_at'),
    ]);
    return { rulebooks, standards, prog, heat, scenes, sprog, qs: qs.map(flatQ), revs, checks, allq: allq.map(flatQ) };
  },
  async sceneStds(sid) {
    const r = await q('scene_paragraphs', `select=paragraphs(standard_id)&scene_id=eq.${sid}`);
    return new Set(r.map((x) => one(x.paragraphs)?.standard_id).filter(Boolean));
  },
  async scene(sid) {
    const [sc, rows, skel, qs] = await Promise.all([
      q('scenes', `select=*&id=eq.${sid}`),
      q('scene_paragraphs', `select=paragraphs(id,standard_id,seq,label,heading,kind,summaries(body,state,edited))&scene_id=eq.${sid}`),
      q('scene_standards', `select=note,standards(id,rulebook,code,name,pdf_url)&scene_id=eq.${sid}`),
      q('questions', `select=id,body,count,question_links(manual,standard_id,paragraphs(standard_id))&scene_id=eq.${sid}&order=count.desc`),
    ]);
    return { scene: sc[0], rows: rows.map((x) => rowOf(one(x.paragraphs))).filter(Boolean), skel: skel.map((x) => ({ note: x.note, std: one(x.standards) })), qs: qs.map(flatQ) };
  },
  async para(pid) {
    const [p, kids] = await Promise.all([q('paragraphs', `select=id,label,body,page&id=eq.${pid}`), q('paragraphs', `select=id,label,kind,body&parent_id=eq.${pid}&order=seq`)]);
    return { ...p[0], kids };
  },
  async confirm(pid, body, edited, had) {
    const f = { body, state: 'done', confirmed_at: new Date().toISOString(), edited, updated_at: new Date().toISOString() };
    if (had) await q('summaries', `paragraph_id=eq.${pid}`, { method: 'PATCH', body: f });
    else await q('summaries', '', { method: 'POST', body: { paragraph_id: pid, ...f } });
  },
  async unconfirm(pid) { await q('summaries', `paragraph_id=eq.${pid}`, { method: 'PATCH', body: { state: 'draft', confirmed_at: null } }); },
  // 仕事の記録（見た回数・確認した日）は kv 'work' に1行で
  async workLog() { return ((await q('kv', 'select=value&key=eq.work'))[0] || {}).value || {}; },
  async saveWorkLog(v) { await q('kv', 'on_conflict=user_id,key', { method: 'POST', body: { key: 'work', value: v, updated_at: new Date().toISOString() }, prefer: 'resolution=merge-duplicates,return=minimal' }); },
  // 作業を「確認した」→ 根拠の項にも色をつける（要約がなければ空のまま確定）
  async markDone(pids) {
    if (!pids.length) return;
    const now = new Date().toISOString();
    const have = new Set((await q('summaries', `select=paragraph_id&paragraph_id=in.(${pids.join(',')})`)).map((x) => x.paragraph_id));
    if (have.size) await q('summaries', `paragraph_id=in.(${[...have].join(',')})&state=neq.done`, { method: 'PATCH', body: { state: 'done', confirmed_at: now } });
    const add = pids.filter((p) => !have.has(p)).map((p) => ({ paragraph_id: p, body: '', state: 'done', confirmed_at: now }));
    if (add.length) await q('summaries', '', { method: 'POST', body: add });
  },
  // 自分のメモ（要約・気づき・Q&A）。作業や注記の論点ごとに kv 'notes' に
  async notes() { return ((await q('kv', 'select=value&key=eq.notes'))[0] || {}).value || {}; },
  async saveNotes(v) { await q('kv', 'on_conflict=user_id,key', { method: 'POST', body: { key: 'notes', value: v, updated_at: new Date().toISOString() }, prefer: 'resolution=merge-duplicates,return=minimal' }); },
  async paraState(pids) { return pids.length ? q('summaries', `select=paragraph_id,state&paragraph_id=in.(${pids.join(',')})`) : []; },
  async standard(id) {
    const [s, rows, sp, ql1, ql2] = await Promise.all([
      q('standards', `select=*&id=eq.${id}`),
      q('paragraphs', `select=id,standard_id,seq,label,heading,kind,summaries(body,state,edited)&standard_id=eq.${id}&kind=in.(intro,req)&order=seq`),
      q('scene_paragraphs', `select=scenes(id,name,phase,sort),paragraphs!inner(standard_id)&paragraphs.standard_id=eq.${id}`),
      q('question_links', `select=questions(id,body,count)&standard_id=eq.${id}`),
      q('question_links', `select=questions(id,body,count),paragraphs!inner(standard_id)&paragraphs.standard_id=eq.${id}`),
    ]);
    const scenes = uniq(sp.map((x) => one(x.scenes)).filter(Boolean)).sort((a, b) => a.sort - b.sort);
    const qs = uniq([...ql1, ...ql2].map((x) => one(x.questions)).filter(Boolean));
    return { std: s[0], rows: rows.map(rowOf), scenes, qs };
  },
  async question(id) {
    const [qq, links, enc0] = await Promise.all([
      q('questions', `select=*,scenes(id,name)&id=eq.${id}`),
      q('question_links', `select=id,what,manual,sort,standards(id,rulebook,code,name,version_label,pdf_url),paragraphs(id,label,standard_id,standards(id,rulebook,code,name,version_label,pdf_url))&question_id=eq.${id}&order=sort`),
      q('encounters', `select=at,memo&question_id=eq.${id}&order=at`),
    ]);
    return { q: qq[0], links: links.map((l) => { const p = one(l.paragraphs); return { id: l.id, what: l.what, manual: l.manual, para: p, std: one(l.standards) || (p && one(p.standards)) }; }), enc: enc0 };
  },
  async newQuestion(body, answer, scene_id) {
    const [r] = await q('questions', '', { method: 'POST', body: { body, answer: answer || null, scene_id: scene_id || null, count: 1, last_at: today() } });
    await q('encounters', '', { method: 'POST', body: { question_id: r.id, at: today() } });
    return r;
  },
  async again(qq, memo) {
    await q('encounters', '', { method: 'POST', body: { question_id: qq.id, at: today(), memo: memo || null } });
    await q('questions', `id=eq.${qq.id}`, { method: 'PATCH', body: { count: (qq.count || 0) + 1, last_at: today() } });
  },
  async saveQuestion(id, f) { await q('questions', `id=eq.${id}`, { method: 'PATCH', body: f }); },
  async addLink(qid, f) { await q('question_links', '', { method: 'POST', body: { question_id: qid, ...f } }); },
  async removeLink(id) { await q('question_links', `id=eq.${id}`, { method: 'DELETE' }); },
  async standardsAll() { return q('standards', 'select=id,rulebook,code,name&is_current=eq.true&order=rulebook,sort'); },
  async search(t) {
    const L = enc(like(t));
    const [qs, sc, st, sm, pr] = await Promise.all([
      q('questions', `select=id,body,count&or=(body.ilike.${L},answer.ilike.${L})&limit=20`),
      q('scenes', `select=id,name,phase&name=ilike.${L}`),
      q('standards', `select=id,rulebook,code,name&is_current=eq.true&or=(name.ilike.${L},code.ilike.${L})`),
      q('summaries', `select=body,state,paragraphs(id,label,standard_id)&body=ilike.${L}&limit=30`),
      q('paragraphs', `select=id,label,kind,standard_id,body&body=ilike.${L}&kind=in.(intro,req,app)&limit=40`),
    ]);
    return { qs, sc, st, sm: sm.map((x) => ({ ...x, para: one(x.paragraphs) })), pr };
  },
  async findPara(sid, label) { return one(await q('paragraphs', `select=id,label&standard_id=eq.${sid}&label=eq.${enc(label)}`)); },
  async versions(rulebook, code) { return q('standards', `select=id,version_label,version_date,is_current,effective_from&rulebook=eq.${rulebook}&code=eq.${enc(code)}&order=version_date.desc`); },
  async rowsOf(sid) { return (await q('paragraphs', `select=id,standard_id,seq,label,heading,kind,body,summaries(body,state,edited)&standard_id=eq.${sid}&kind=in.(intro,req)&order=seq`)).map((p) => ({ ...rowOf(p), body: p.body })); },
  async takeRevision(id) { await q('revisions', `id=eq.${id}`, { method: 'PATCH', body: { state: 'taken' } }); },
  async setColor(key, color) { await q('rulebooks', `key=eq.${key}`, { method: 'PATCH', body: { color } }); },
};
function rowOf(p) { if (!p) return null; const s = one(p.summaries); return { pid: p.id, std: p.standard_id, seq: p.seq, label: p.label, heading: p.heading, kind: p.kind, sum: s }; }
function flatQ(x) {
  const ls = x.question_links || [];
  return { id: x.id, body: x.body, count: x.count, last_at: x.last_at, manual: ls.some((l) => l.manual), stds: ls.map((l) => l.standard_id || one(l.paragraphs)?.standard_id).filter(Boolean) };
}
const uniq = (a) => [...new Map(a.map((x) => [x.id, x])).values()];

// ---------- お試し（?demo） ----------
export async function demoStore() {
  const D = await fetch('demo-yuri.json').then((r) => (r.ok ? r.json() : null)).catch(() => null) || {};
  const T = Object.assign({ rulebooks: [], standards: [], paragraphs: [], summaries: [], scenes: [], scene_paragraphs: [], scene_standards: [], questions: [], question_links: [], encounters: [], revisions: [], checks: [] }, D);
  const id = () => crypto.randomUUID();
  let WL = {}, NTd = { 'k:chg_pres': [{ id: 'n1', k: 'q', q: '表示方法の変更注記に当たるのはどんなとき？', b: '・表示区分を変えたとき（例：営業外費用→販売費及び一般管理費）\n・独立掲記していた科目をまとめた／分けたとき\n会計方針の変更（認識・測定の変更）とは別', at: '2026-12-19T00:00:00Z' }] };
  const P = new Map(T.paragraphs.map((p) => [p.id, p]));
  const S = () => new Map(T.summaries.map((s) => [s.paragraph_id, s]));
  const std = (x) => T.standards.find((s) => s.id === x);
  const row = (p, sm) => ({ pid: p.id, std: p.standard_id, seq: p.seq, label: p.label, heading: p.heading, kind: p.kind, sum: sm.get(p.id) || null });
  const fq = (x) => { const ls = T.question_links.filter((l) => l.question_id === x.id); return { ...x, manual: ls.some((l) => l.manual), stds: ls.map((l) => l.standard_id || P.get(l.paragraph_id)?.standard_id).filter(Boolean) }; };
  return {
    async home() {
      const sm = S();
      const prog = T.standards.map((s) => { const r = T.paragraphs.filter((p) => p.standard_id === s.id && p.kind === 'req'); return { standard_id: s.id, reqs: r.length, done: r.filter((p) => sm.get(p.id)?.state === 'done').length, drafts: r.filter((p) => sm.get(p.id)?.state === 'draft').length, cautions: r.filter((p) => sm.get(p.id)?.state === 'caution').length }; });
      const heat = new Map();
      for (const qq of T.questions) for (const s of new Set(fq(qq).stds)) heat.set(s, (heat.get(s) || 0) + qq.count);
      const sprog = T.scenes.map((sc) => { const r = T.scene_paragraphs.filter((x) => x.scene_id === sc.id).map((x) => P.get(x.paragraph_id)).filter((p) => p && p.kind === 'req'); return { scene_id: sc.id, reqs: r.length, done: r.filter((p) => sm.get(p.id)?.state === 'done').length }; });
      return { rulebooks: T.rulebooks, standards: T.standards.filter((s) => s.is_current), prog, heat: [...heat].map(([standard_id, h]) => ({ standard_id, heat: h })), scenes: T.scenes, sprog,
        qs: T.questions.slice().sort((a, b) => b.last_at.localeCompare(a.last_at)).slice(0, 6).map(fq), allq: T.questions.map(fq), revs: T.revisions.filter((r) => r.state !== 'done'), checks: T.checks.slice().sort((a, b) => b.at.localeCompare(a.at)) };
    },
    async sceneStds(sid) { return new Set(T.scene_paragraphs.filter((x) => x.scene_id === sid).map((x) => P.get(x.paragraph_id)?.standard_id).filter(Boolean)); },
    async scene(sid) {
      const sm = S();
      return { scene: T.scenes.find((s) => s.id === sid), rows: T.scene_paragraphs.filter((x) => x.scene_id === sid).map((x) => P.get(x.paragraph_id)).filter(Boolean).map((p) => row(p, sm)),
        skel: T.scene_standards.filter((x) => x.scene_id === sid).map((x) => ({ note: x.note, std: std(x.standard_id) })), qs: T.questions.filter((x) => x.scene_id === sid).map(fq) };
    },
    async para(pid) { const p = P.get(pid); return { ...p, kids: T.paragraphs.filter((x) => x.parent_id === pid) }; },
    async confirm(pid, body, edited) { const s = S().get(pid); const f = { body, state: 'done', confirmed_at: new Date().toISOString(), edited }; s ? Object.assign(s, f) : T.summaries.push({ paragraph_id: pid, ...f }); },
    async unconfirm(pid) { Object.assign(S().get(pid) || {}, { state: 'draft', confirmed_at: null }); },
    async workLog() { return WL; },
    async notes() { return NTd; },
    async saveNotes(v) { NTd = v; },
    async saveWorkLog(v) { WL = v; },
    async markDone(pids) { const sm = S(); for (const p of pids) { const x = sm.get(p); if (x) Object.assign(x, { state: 'done' }); else T.summaries.push({ paragraph_id: p, body: '', state: 'done' }); } },
    async paraState(pids) { const sm = S(); return pids.map((p) => sm.get(p) && { paragraph_id: p, state: sm.get(p).state }).filter(Boolean); },
    async standard(sid) {
      const sm = S(), rows = T.paragraphs.filter((p) => p.standard_id === sid && (p.kind === 'req' || p.kind === 'intro')).map((p) => row(p, sm));
      const pids = new Set(T.paragraphs.filter((p) => p.standard_id === sid).map((p) => p.id));
      const scenes = T.scenes.filter((sc) => T.scene_paragraphs.some((x) => x.scene_id === sc.id && pids.has(x.paragraph_id)));
      const qs = T.questions.filter((qq) => T.question_links.some((l) => l.question_id === qq.id && (l.standard_id === sid || pids.has(l.paragraph_id))));
      return { std: std(sid), rows, scenes, qs };
    },
    async question(qid) {
      const qq = T.questions.find((x) => x.id === qid);
      return { q: { ...qq, scenes: T.scenes.find((s) => s.id === qq.scene_id) || null }, links: T.question_links.filter((l) => l.question_id === qid).map((l) => { const p = P.get(l.paragraph_id); return { id: l.id, what: l.what, manual: l.manual, para: p, std: std(l.standard_id || p?.standard_id) }; }), enc: T.encounters.filter((e) => e.question_id === qid).sort((a, b) => a.at.localeCompare(b.at)) };
    },
    async newQuestion(body, answer, scene_id) { const r = { id: id(), body, answer, scene_id, count: 1, last_at: today(), created_at: new Date().toISOString() }; T.questions.push(r); T.encounters.push({ question_id: r.id, at: today() }); return r; },
    async again(qq, memo) { T.encounters.push({ question_id: qq.id, at: today(), memo }); const r = T.questions.find((x) => x.id === qq.id); r.count++; r.last_at = today(); },
    async saveQuestion(qid, f) { Object.assign(T.questions.find((x) => x.id === qid), f); },
    async addLink(qid, f) { T.question_links.push({ id: id(), question_id: qid, ...f }); },
    async removeLink(lid) { T.question_links = T.question_links.filter((l) => l.id !== lid); },
    async standardsAll() { return T.standards.filter((s) => s.is_current); },
    async search(t) {
      const has = (s) => String(s || '').toLowerCase().includes(t.toLowerCase()); const sm = S();
      return { qs: T.questions.filter((x) => has(x.body) || has(x.answer)), sc: T.scenes.filter((x) => has(x.name)), st: T.standards.filter((x) => has(x.name) || has(x.code)),
        sm: T.summaries.filter((x) => has(x.body)).map((x) => ({ ...x, para: P.get(x.paragraph_id) })), pr: T.paragraphs.filter((x) => has(x.body)).slice(0, 40), _sm: sm };
    },
    async findPara(sid, label) { return T.paragraphs.find((p) => p.standard_id === sid && p.label === label) || null; },
    async versions(rb, code) { return T.standards.filter((s) => s.rulebook === rb && s.code === code); },
    async rowsOf(sid) { const sm = S(); return T.paragraphs.filter((p) => p.standard_id === sid && (p.kind === 'req' || p.kind === 'intro')).map((p) => ({ ...row(p, sm), body: p.body })); },
    async takeRevision(rid) { T.revisions.find((r) => r.id === rid).state = 'taken'; },
    async setColor(key, color) { T.rulebooks.find((r) => r.key === key).color = color; },
  };
}
