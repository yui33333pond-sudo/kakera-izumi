// ほかの棚（日記・英語・読書）の読み書き。前のユリと同じ表（nodes / cards / kv / kakera）をそのまま使う
import { q, enc } from './api.js?v=44';

const today = () => { const d = new Date(); return new Date(d.getTime() - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 10); };
const atOf = (date) => { const t = new Date(); return new Date(`${date}T${String(t.getHours()).padStart(2, '0')}:${String(t.getMinutes()).padStart(2, '0')}:00`).toISOString(); };
export { today };

// 表ごとの最小の出し入れ（本物は Supabase、お試しはメモリ）
function liveDb() {
  return {
    sel: (t, query) => q(t, query),
    ins: async (t, row) => (await q(t, '', { method: 'POST', body: row }))[0],
    upd: (t, id, f) => q(t, `id=eq.${id}`, { method: 'PATCH', body: f }),
    del: (t, id) => q(t, `id=eq.${id}`, { method: 'DELETE' }),
    kvGet: async (k) => ((await q('kv', `select=value&key=eq.${enc(k)}`))[0] || {}).value ?? null,
    kvSet: (k, v) => q('kv', 'on_conflict=user_id,key', { method: 'POST', body: { key: k, value: v, updated_at: new Date().toISOString() }, prefer: 'resolution=merge-duplicates,return=representation' }),
  };
}

// 必要な形だけを取り出す（本物と同じ結果を返す）
function api(db, demoT) {
  const nodes = async (shelf) => (demoT ? demoT.nodes.filter((n) => n.shelf === shelf) : db.sel('nodes', `select=id,key,title,sort&shelf=eq.${shelf}&order=sort`));
  const cardsIn = async (ids, kind) => {
    if (!ids.length) return [];
    if (demoT) return demoT.cards.filter((c) => ids.includes(c.box_id) && c.kind === kind);
    return db.sel('cards', `select=id,box_id,kind,body,labels,ok_at,created_at,section_id&kind=eq.${kind}&box_id=in.(${ids.join(',')})&order=created_at.desc`);
  };
  const addNode = async (row) => (demoT ? (demoT.nodes.push({ id: crypto.randomUUID(), ...row }), demoT.nodes.at(-1)) : db.ins('nodes', row));
  const addCard = async (row) => {
    const r = { kind: 'note', seq: 0, labels: [], tags: [], ...row };
    if (demoT) { const c = { id: crypto.randomUUID(), created_at: new Date().toISOString(), ok_at: null, ...r }; demoT.cards.push(c); return c; }
    return db.ins('cards', r);
  };
  const patch = async (t, id, f) => { if (demoT) Object.assign(demoT[t].find((x) => x.id === id) || {}, f); else await db.upd(t, id, f); };
  const drop = async (t, id) => { if (demoT) demoT[t] = demoT[t].filter((x) => x.id !== id); else await db.del(t, id); };
  const kvGet = async (k) => (demoT ? demoT.kv[k] ?? null : db.kvGet(k));
  const kvSet = async (k, v) => { if (demoT) demoT.kv[k] = v; else await db.kvSet(k, v); };
  const byKey = async (shelf, key) => (await nodes(shelf)).find((n) => n.key === key);

  async function month(date) {
    const ym = date.slice(0, 7), key = `nichijo/${ym}`;
    return (await byKey('nichijo', key)) || addNode({ shelf: 'nichijo', key, parent_key: 'nichijo', title: `${ym.slice(0, 4)}年${+ym.slice(5)}月`, sort: `005.${ym}`, is_box: true });
  }
  const sortNew = (a) => a.sort((x, y) => y.created_at.localeCompare(x.created_at));

  return {
    // ---- 日記（前のユリの「日常」。月の箱に1日1枚） ----
    async diary() { const ms = await nodes('nichijo'); return sortNew(await cardsIn(ms.map((m) => m.id), 'note')); },
    async writeDiary(date, body) { const m = await month(date); return addCard({ box_id: m.id, kind: 'note', body, created_at: atOf(date) }); },
    async editDiary(id, date, body) { const m = await month(date); await patch('cards', id, { body, box_id: m.id, created_at: atOf(date), embedding: null, updated_at: new Date().toISOString() }); },
    async dropCard(id) { await drop('cards', id); },

    // ---- 読書（1冊＝1箱。題名は箱の名前、著者と日付は kv 'books'、中身は1枚） ----
    async books() {
      const [ns, meta] = await Promise.all([nodes('hon'), kvGet('books')]);
      return ns.map((n) => ({ id: n.id, title: n.title, ...((meta || {})[n.id] || {}) })).sort((a, b) => (b.start || '').localeCompare(a.start || '') || a.title.localeCompare(b.title));
    },
    async book(id) {
      const bs = await this.books(), b = bs.find((x) => x.id === id);
      if (!b) return null;
      const main = (await cardsIn([id], 'trans')).find((c) => !c.section_id);
      return { ...b, text: main ? main.body : '', mainId: main?.id };
    },
    async saveBook(id, title, m) {
      const meta = (await kvGet('books')) || {}, sort = `003.${m.start || '9999'}`;
      if (id) await patch('nodes', id, { title, sort });
      else id = (await addNode({ shelf: 'hon', key: `hon/${crypto.randomUUID().slice(0, 8)}`, parent_key: 'hon', title, sort, is_box: true })).id;
      meta[id] = { author: m.author || '', start: m.start || '', end: m.end || '', kind: m.kind || '' };
      await kvSet('books', meta);
      return id;
    },
    async saveBookText(b, body) {
      if (b.mainId) await patch('cards', b.mainId, { body, embedding: null, updated_at: new Date().toISOString() });
      else b.mainId = (await addCard({ box_id: b.id, kind: 'trans', body })).id;
    },
    async dropBook(id) {
      const meta = (await kvGet('books')) || {}; delete meta[id];
      await kvSet('books', meta);
      for (const c of await cardsIn([id], 'trans')) await drop('cards', c.id);
      await drop('nodes', id);
    },

    // ---- 学びの付箋（1箱に何枚でも）。labels に仕事とのつながり（a:科目 / w:作業 / warn） ----
    async stickyNotes(boxId) { return sortNew(await cardsIn([boxId], 'note')); },
    async addSticky(boxId, body, labels) { return addCard({ box_id: boxId, kind: 'note', body, labels }); },
    async editSticky(id, body, labels) { await patch('cards', id, { body, labels, embedding: null, updated_at: new Date().toISOString() }); },
    async linked() {   // 仕事につないだ付箋（箱の名前つき）
      const [ns, meta] = await Promise.all([nodes('hon'), kvGet('books')]);
      if (!ns.length) return [];
      const cs = await cardsIn(ns.map((n) => n.id), 'note');
      const bn = new Map(ns.map((n) => [n.id, { title: n.title, ...((meta || {})[n.id] || {}) }]));
      return cs.filter((c) => (c.labels || []).some((l) => /^(a|w):/.test(l))).map((c) => ({ ...c, box: bn.get(c.box_id) }));
    },
    async addWords(box, ws) {   // まとめて足す
      if (!ws.length) return;
      if (!box) box = (await byKey('eigo', 'eigo/単語帳')) || await addNode({ shelf: 'eigo', key: 'eigo/単語帳', parent_key: 'eigo', title: '単語帳', sort: '004.2', is_box: true });
      const rows = ws.map((w) => ({ box_id: box.id, kind: 'row', seq: 0, labels: ['word'], tags: [], body: [w.word, w.mean || '', w.sent || '', w.from || ''].join('\n') }));
      if (demoT) { for (const r of rows) demoT.cards.push({ id: crypto.randomUUID(), created_at: new Date().toISOString(), ok_at: null, ...r }); return; }
      for (let i = 0; i < rows.length; i += 200) await q('cards', '', { method: 'POST', body: rows.slice(i, i + 200), prefer: 'return=minimal' });
    },
    kvGet, kvSet,

    // ---- 雑メモ（前のユリの「付箋」） ----
    async memos() { return demoT ? sortNew(demoT.stickies || []) : db.sel('stickies', 'select=id,body,created_at&order=created_at.desc&limit=200'); },
    async addMemo(body) { if (demoT) (demoT.stickies ||= []).push({ id: crypto.randomUUID(), body, created_at: new Date().toISOString() }); else await db.ins('stickies', { body }); },
    async dropMemo(id) { await drop('stickies', id); },

    // ---- 英語（英字新聞＝届いたメルマガと、納めたもの。単語帳） ----
    async words() {
      const wb = await byKey('eigo', 'eigo/単語帳');
      if (!wb) return { box: null, list: [] };
      const cs = (await cardsIn([wb.id], 'row')).filter((c) => (c.labels || []).includes('word'));
      return { box: wb, list: sortNew(cs).map((c) => { const [word, mean, sent, from] = c.body.split('\n'); return { id: c.id, word, mean: mean || '', sent: sent || '', from: from || '', ok_at: c.ok_at, created_at: c.created_at }; }) };
    },
    async addWord(box, w) {
      if (!box) box = (await byKey('eigo', 'eigo/単語帳')) || await addNode({ shelf: 'eigo', key: 'eigo/単語帳', parent_key: 'eigo', title: '単語帳', sort: '004.2', is_box: true });
      return addCard({ box_id: box.id, kind: 'row', labels: ['word'], body: [w.word, w.mean || '', w.sent || '', w.from || ''].join('\n') });
    },
    async editWord(w) { await patch('cards', w.id, { body: [w.word, w.mean || '', w.sent || '', w.from || ''].join('\n'), updated_at: new Date().toISOString() }); },
    async okWord(id, on) { await patch('cards', id, { ok_at: on ? new Date().toISOString() : null }); },
    async letters() {
      const pb = await byKey('eigo', 'eigo/英字新聞');
      const [inbox, filed] = await Promise.all([
        demoT ? demoT.kakera.filter((k) => !k.seq && !k.filed_at) : db.sel('kakera', 'select=id,body,created_at,source,group_id&seq=eq.0&filed_at=is.null&source=in.(gmail,yahoo)&order=created_at.desc&limit=60'),
        pb ? cardsIn([pb.id], 'note') : [],
      ]);
      return sortNew([...inbox.filter((k) => isEnglish(k.body)), ...filed.map((c) => ({ id: 'c:' + c.id, body: c.body, created_at: c.created_at, source: 'filed' }))]);
    },
    async letter(id) {
      if (id.startsWith('c:')) {
        const c = demoT ? demoT.cards.find((x) => x.id === id.slice(2)) : (await db.sel('cards', `select=id,body,created_at&id=eq.${id.slice(2)}`))[0];
        if (!c) return null;
        const h = head({ ...c, source: 'filed' });
        return { ...h, at: c.created_at, parts: h.rest.split(/\n{2,}/) };
      }
      const k = demoT ? demoT.kakera.find((x) => x.id === id) : (await db.sel('kakera', `select=id,body,created_at,source,group_id&id=eq.${id}`))[0];
      if (!k) return null;
      const sib = !k.group_id ? [k] : demoT ? demoT.kakera.filter((x) => x.group_id === k.group_id).sort((a, b) => a.seq - b.seq) : await db.sel('kakera', `select=id,body,seq&group_id=eq.${k.group_id}&order=seq`);
      const h = head(k);
      return { ...h, at: k.created_at, parts: sib.map((x, i) => (i === 0 ? h.rest : x.body)) };
    },
  };
}

// 英字のメルマガかどうか：かなと漢字より英字がずっと多い
// 英字新聞のような日英対訳は見出しが日本語なので、題名に「英字・英語・English」があれば英語として扱う
export const isEnglish = (t) => { const s = String(t); if (/^【[^】]*(英字|英語|English)/i.test(s)) return true; const en = (s.match(/[A-Za-z]/g) || []).length, ja = (s.match(/[぀-ヿ一-鿿]/g) || []).length; return en > 40 && en > ja * 4; };
export const head = (k) => {
  const m = String(k.body).match(/^【([^】]*)】([^\n]*)\n*([\s\S]*)$/);
  return m ? { from: m[1], subject: m[2].trim() || '（件名なし）', rest: m[3] } : { from: k.source === 'filed' ? '' : k.source || '', subject: String(k.body).split('\n')[0].slice(0, 60), rest: k.body };
};

export async function shelf(demo) {
  if (!demo) return api(liveDb(), null);
  const D = await fetch('demo-yuri.json').then((r) => r.json()).catch(() => ({}));
  const T = Object.assign({ nodes: [], cards: [], kv: {}, kakera: [], stickies: [] }, D.shelf || {});
  return api(null, T);
}
