// 유리：監査の基準を「場面・疑問・地図」から引く。わかったところが灯る
// 起動を軽くするため、このファイルと api.js / data.js だけで動く（大きなライブラリは読まない）
import { auth } from './api.js?v=23';
import { live, demoStore } from './data.js?v=23';

const demo = new URLSearchParams(location.search).has('demo');
let D = live;
const $ = (s, r = document) => r.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const app = $('#app');
const PH = [['plan', '計画'], ['risk', 'リスク評価'], ['resp', 'リスク対応'], ['close', '完了・報告']];
const STATE = { done: '確定', draft: '下書き', caution: '注意' };
let HOME = null, RB = {}, ON = {}, SEL = null;

const rgb = (hex) => { const h = (hex || '#8a8aa3').replace('#', ''); return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16)).join(','); };
const col = (rb) => rgb(RB[rb]?.color);
const lab = (l, rb) => (rb === 'kaiji' ? art(l) : /^\d/.test(l) ? `第${l}項` : /^F?A/.test(l) ? `${l}項` : l);
const art = (l) => String(l).replace(/^(\d+)((?:の\d+)*)(-\d+)?$/, '第$1条$2$3');
const md = (d) => (d ? `${+d.slice(5, 7)}/${+d.slice(8, 10)}` : '');
const ymd = (d) => (d ? `${+d.slice(0, 4)}年${+d.slice(5, 7)}月${+d.slice(8, 10)}日` : '');
const stdName = (s) => (s ? `${RB[s.rulebook]?.name || ''}${s.rulebook === 'kanki' ? s.code : ' ' + s.code}` : '');
const normLabel = (t) => t.trim().replace(/[０-９Ａ-Ｚ－]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0)).replace(/^第|項$/g, '').replace(/ー/g, '-').toUpperCase();
const st = (r) => (r.sum ? r.sum.state : 'none');

async function ensureHome() { if (!HOME) await loadHome(); }
async function loadHome() {
  HOME = await D.home();
  RB = Object.fromEntries(HOME.rulebooks.map((r) => [r.key, r]));
  HOME.std = new Map(HOME.standards.map((s) => [s.id, s]));
}

// ---------- 道順 ----------
async function route() {
  const [, a, b, c, d] = (location.hash.slice(1) || '/').split('/');
  ON = {};
  try {
    if (!a) await hub();
    else if (a === 'w') await home();
    else if (a === 'l') await learn();
    else if (a === 'k') await kaiji();
    else if (a === 't') await stagePage(b);
    else if (a === 'a') await acctPage(b);
    else if (a === 'i') await itemPage(b);
    else if (a === 'p') await topics();
    else if (a === 'n') await kijun();
    else if (a === 's') await scene(b);
    else if (a === 'q') await (b === 'new' ? newQ(c) : card(b));
    else if (a === 'm') await (c === 'cmp' ? compare(b, d) : standard(b, c));
    else if (a === 'set') await settings();
    else if (a === 'd') await diaryPage();
    else if (a === 'b') await (b ? bookPage(b) : booksPage());
    else if (a === 'e') await (b === 'l' ? letterPage(c) : englishPage());
    else await hub();
  } catch (e) {
    if (e.auth) return gate();
    if (/schema cache|does not exist/.test(e.message)) {
      app.innerHTML = `${top()}<div class="wrap narrow"><div class="warn">最初の準備がまだです。Supabase の SQL Editor で supabase/10_yuri.sql を1回だけ実行してください。</div><p><a class="lnk" href="old.html">しまったもの（前のユリ）を開く</a></p></div>`;
      return;
    }
    app.innerHTML = `<div class="wrap"><p class="err">${esc(e.message)}</p><a class="lnk" href="#/">ホームへ</a></div>`;
  }
}
const UP = { t: ['#/w', '仕事'], a: ['#/w', '仕事'], i: ['#/w', '仕事'], p: ['#/w', '仕事'], n: ['#/w', '仕事'], k: ['#/p', 'トピック'], s: ['#/w', '仕事'], q: ['#/w', '仕事'], m: ['#/w', '仕事'], b: ['#/l', '学び＆雑メモ'] };
const top = (title = '') => { const u = UP[(location.hash.split('/')[1] || '')]; return `<header class="bar"><a href="#/" class="logo" lang="ko">유리</a><span class="ttl">${u ? `<a class="up" href="${u[0]}">${u[1]}</a> › ` : ''}${title}</span><a href="#/set" class="ic" title="設定">⋯</a></header>`; };
const dot = (rb, manual) => `<i class="sq${manual ? ' dash' : ''}" style="--c:${manual ? '138,138,163' : col(rb)}"></i>`;

// ---------- 入口：仕事・日記・学び＆雑メモ・英語 ----------
// ユリは「頭に入れるもの」だけ。日記・レシピ・Todo など暮らしのものは HOME（Artifacts）へ
const DOORS = [['w', '仕事', '場面・基準・疑問', '79,168,255'], ['l', '学び＆雑メモ', '研修・読書・メモ', '255,122,89'], ['e', '英語', '英字新聞・単語帳', '41,227,255']];
async function hub() {
  app.innerHTML = `${top()}<div class="wrap narrow"><div class="doors">${DOORS.map(([k, n, sub, c]) => `<a class="door" href="#/${k}" style="--c:${c}"><b>${n}</b><span>${sub}</span></a>`).join('')}</div>
    <p class="old"><a class="lnk" href="old.html">しまったもの（前のユリ）</a></p></div>`;
}
async function learn() {
  const S = await shelfApi();
  const [books, memos] = await Promise.all([S.books(), S.memos()]);
  app.innerHTML = `${top('学び＆雑メモ')}<div class="wrap narrow shelfp" style="--c:255,122,89">
    <section><h2>雑メモ</h2><form class="ed" id="mnew"><textarea class="grow" name="body" rows="2" placeholder="思いついたこと、あとで調べたいこと"></textarea><div class="edf"><span class="grow1"></span><button class="b y">残す</button></div></form>
      <div class="memos">${memos.map((m) => `<article class="dent"><div class="dh"><b>${md(localDay(m.created_at))}</b><button class="lnk bare warnc" data-a="mdel" data-id="${m.id}">消す</button></div>${prose(m.body)}</article>`).join('') || '<p class="mute">まだありません</p>'}</div></section>
    <section><h2>研修・読書 <a class="add" href="#/b">開く ›</a></h2><div class="books">${books.slice(0, 6).map((b) => `<a class="bk${b.end ? ' done' : ''}" href="#/b/${b.id}"><b>${esc(b.title)}</b>${b.author ? `<span>${esc(b.author)}</span>` : ''}</a>`).join('') || '<a class="bk" href="#/b"><b>＋ 本を足す</b></a>'}</div></section>
  </div>`;
  autoGrow();
  $('#mnew').addEventListener('submit', async (e) => { e.preventDefault(); const body = String(new FormData(e.target).get('body')).trim(); if (!body) return; await S.addMemo(body); learn(); });
  ON.mdel = async (el) => { if (!confirm('このメモを消します。')) return; await S.dropMemo(el.dataset.id); learn(); };
}

// ---------- 仕事 ----------

// 開示：会社の形を選ぶ → 有報（連結・単体）と会社法（個別・連結注記表）で要る注記が全部出る。条文はその場で開く
let KJ = null;
const PROF0 = { listed: true, consol: true, kaikan: true, kokai: true };
async function kaiji() {
  KJ ||= await fetch('data/kaiji.json').then((r) => r.json());
  await loadNotes();
  await ensureHome();
  const P = Object.assign({}, PROF0, JSON.parse(localStorage.getItem('yuri-kaiji') || '{}'));
  const sid = (code) => HOME.standards.find((x) => x.rulebook === 'kaiji' && x.code === code)?.id;
  const chips = [['listed', '上場している（有報を出す）'], ['consol', '子会社がある（連結）'], ['kaikan', '会計監査人がいる'], ['kokai', '公開会社']];
  // 会社法の注記表で書かなくてよい号（計算規則98条2項）
  const omit98 = !P.kaikan ? (P.kokai ? KJ.omit98.small_public : KJ.omit98.small_private) : (P.listed ? [] : KJ.omit98.kaikan_not444);
  const docs = [
    P.listed && P.consol && { key: 'r', name: '有報・連結財務諸表', law: '連結財規' },
    P.listed && { key: 'z', name: '有報・財務諸表（単体）', law: '財規', note: P.consol && P.kaikan ? '連結を作っている会計監査人設置会社は「特例財務諸表提出会社」として、一部の注記を会社計算規則の注記で代えられます（財規127条）。連結に同じ内容があれば省略できる注記も多いので、各行の橙色の文を見てください。' : '' },
    { key: 'k', name: '会社法・個別注記表', law: '計算規則', omit: omit98, note: omit98.length ? `この会社の形では、計算規則98条2項により ${omit98.length} 項目を書かなくてよい（下には出していません）` : '' },
    P.consol && P.kaikan && { key: 'kr', name: '会社法・連結注記表', law: '計算規則', omit: KJ.omit98.renketsu, note: (P.listed ? '上場（有報提出）の大会社は連結計算書類が必須（会社法444条3項）。' : '会計監査人設置会社は連結計算書類を作ってもよい（任意）。') + '計算規則98条2項4号で、損益・税効果・持分法・関連当事者・連結配当規制は書かなくてよい。' },
  ].filter(Boolean);
  const refHtml = (r) => `<span class="kref"><button class="kchip" data-a="korig" data-law="${r.law}" data-l="${r.label}">${esc(r.law)} ${esc(art(r.label))}</button>${r.caption ? `<small>${esc(r.caption)}</small>` : ''}</span>`;
  const rowsOf = (doc) => {
    const ts = KJ.topics.filter((t) => (doc.law === '計算規則' ? t.k98 && !(doc.omit || []).includes(t.k98) : t.refs.some((r) => r.law === doc.law)));
    return KJ.groups.map((g) => {
      const xs = ts.filter((t) => t.group === g);
      if (!xs.length) return '';
      return `<h4 class="kg">${esc(g)}</h4>${xs.map((t) => {
        const mine = t.refs.filter((r) => r.law === doc.law);
        const notes = doc.law === '財規' && P.consol ? mine.flatMap((r) => [...(r.toku && P.kaikan ? [`特例：${r.toku}で代えられる（財規127条）`] : []), ...r.omit.filter((o) => /連結/.test(o)).map((o) => '…' + o)]) : [];
        const others = t.refs.filter((r) => r.law !== doc.law);
        return `<div class="krow"><div class="kh"><b>${esc(t.name)}</b><span>${esc(t.what)}</span></div>
          <div class="krefs">${mine.map(refHtml).join('')}</div>${notes.length ? `<ul class="komit">${[...new Set(notes)].map((n) => `<li>${esc(n)}</li>`).join('')}</ul>` : ''}
          <details class="kmore"><summary>ほかの法令・会計基準</summary><div class="krefs">${others.map(refHtml).join('')}</div>${t.std ? `<p class="kstd">${esc(t.std)}</p>` : ''}</details>
          <button class="kmemo" data-a="kmemo" data-key="k:${t.key}">✎ メモ${nCount('k:' + t.key) ? ' ' + nCount('k:' + t.key) : ''}</button><div class="notes" data-key="k:${t.key}" hidden></div>
          <div class="korig" hidden></div></div>`;
      }).join('')}`;
    }).join('');
  };
  const count = (doc) => (doc.law === '計算規則' ? KJ.topics.filter((t) => t.k98 && !(doc.omit || []).includes(t.k98)).length : KJ.topics.filter((t) => t.refs.some((r) => r.law === doc.law)).length);
  app.innerHTML = `${top('開示（注記）')}<div class="wrap narrow kaiji">
    <div class="prof">${chips.map(([k, n]) => `<button class="pchip${P[k] ? ' on' : ''}" data-a="prof" data-k="${k}">${P[k] ? '✓ ' : ''}${n}</button>`).join('')}</div>
    <p class="mute small">選んだ会社の形で要る注記を、全部出しています。実際に書くのは該当する取引がある場合で、重要性が乏しいものは省略できます。条文は ${esc(KJ.laws['財規'].version)}（財規・連結財規）／${esc(KJ.laws['計算規則'].version)}（計算規則）の版。</p>
    <div class="ktabs">${docs.map((d, i) => `<button class="ktab${i ? '' : ' on'}" data-a="ktab" data-i="${i}">${esc(d.name)}<small>${count(d)}</small></button>`).join('')}</div>
    ${docs.map((d, i) => `<section class="kdoc" data-i="${i}"${i ? ' hidden' : ''}>${d.note ? `<p class="knote">${esc(d.note)}</p>` : ''}${rowsOf(d)}</section>`).join('')}
  </div>`;
  noteActions((box) => { const b = box.previousElementSibling, n = nCount(box.dataset.key); if (b?.classList.contains('kmemo')) b.textContent = '✎ メモ' + (n ? ' ' + n : ''); });
  ON.kmemo = (el) => { const box = el.nextElementSibling; box.hidden = !box.hidden; if (!box.hidden) drawNotes(box, nCount(el.dataset.key) ? undefined : 'new'); };
  ON.prof = (el) => { P[el.dataset.k] = !P[el.dataset.k]; localStorage.setItem('yuri-kaiji', JSON.stringify(P)); kaiji(); };
  ON.ktab = (el) => { document.querySelectorAll('.ktab').forEach((b) => b.classList.toggle('on', b === el)); document.querySelectorAll('.kdoc').forEach((x) => (x.hidden = x.dataset.i !== el.dataset.i)); };
  ON.korig = async (el) => {
    const box = el.closest('.krow').querySelector('.korig'), key = el.dataset.law + el.dataset.l;
    if (!box.hidden && box.dataset.k === key) { box.hidden = true; return; }
    box.hidden = false; box.dataset.k = key; box.innerHTML = '<p class="mute">読み込んでいます…</p>';
    const s0 = sid(el.dataset.law), p = s0 && await D.findPara(s0, el.dataset.l), full = p && await D.para(p.id);
    box.innerHTML = full ? `<div class="kot"><b>${esc(el.dataset.law)} ${esc(art(el.dataset.l))}</b><a class="lnk" href="#/m/${s0}/${p.id}">この法令で見る ›</a></div><div class="orig">${esc(full.body)}</div>` : '<p class="mute">原文がまだ入っていません</p>';
  };
}

// ---------- 自分のメモ（要約・気づき・Q&A）：作業（id）や注記の論点（k:キー）ごと ----------
let NT = null;
const NKIND = [['s', '要約', '56,224,195'], ['n', '気づき', '255,181,71'], ['q', 'Q&A', '238,241,255']];
async function loadNotes() { NT ||= (await D.notes()) || {}; }
const saveNotes = () => D.saveNotes(NT);
const nCount = (key) => (NT?.[key] || []).length;
const noteForm = (n = { k: 's' }) => `<form class="nform"><div class="nk">${NKIND.map(([k, l, c]) => `<button type="button" class="nkb${n.k === k ? ' on' : ''}" data-a="nkind" data-k="${k}" style="--c:${c}">${l}</button>`).join('')}</div>
  <textarea name="q" class="grow" rows="1" placeholder="質問（例：表示方法の変更注記に当たるのはどんなとき？）"${n.k === 'q' ? '' : ' hidden'}>${esc(n.q || '')}</textarea>
  <textarea name="b" class="grow" rows="3" placeholder="${n.k === 'q' ? '答え' : '書く（・や①で箇条書き）'}">${esc(n.b || '')}</textarea>
  <div class="btns"><button class="b y" data-a="nsave">保存</button><button type="button" class="b ghost" data-a="ncancel">やめる</button>${n.id ? '<button type="button" class="b ghost" data-a="ndel">消す</button>' : ''}</div></form>`;
function drawNotes(box, edit) {
  const xs = NT[box.dataset.key] || [];
  box.innerHTML = xs.map((n) => {
    if (n.id === edit) return `<div class="nwrap" data-id="${n.id}">${noteForm(n)}</div>`;
    const [, l, c] = NKIND.find((k) => k[0] === n.k) || NKIND[1];
    return `<div class="note nwrap" data-id="${n.id}" style="--c:${c}"><div class="nh"><span class="nkl">${l}</span><small>${md(localDay(n.at))}</small><button class="lnk bare" data-a="nedit">直す</button></div>${n.k === 'q' ? `<p class="nq">Q. ${esc(n.q)}</p>` : ''}${prose(n.b)}</div>`;
  }).join('') + (edit === 'new' ? `<div class="nwrap" data-id="">${noteForm()}</div>` : `<button class="b ghost nadd" data-a="nnew">＋ 書く</button>`);
  box.querySelectorAll('textarea').forEach((ta) => { grow(ta); ta.addEventListener('input', () => grow(ta)); });
  if (edit) box.querySelector('textarea:not([hidden])')?.focus();
}
function noteActions(after) {
  const boxOf = (el) => el.closest('.notes');
  ON.nnew = (el) => drawNotes(boxOf(el), 'new');
  ON.nedit = (el) => drawNotes(boxOf(el), el.closest('.nwrap').dataset.id);
  ON.ncancel = (el) => drawNotes(boxOf(el));
  ON.nkind = (el) => {
    const f = el.closest('form');
    f.querySelectorAll('.nkb').forEach((b) => b.classList.toggle('on', b === el));
    f.q.hidden = el.dataset.k !== 'q'; f.b.placeholder = el.dataset.k === 'q' ? '答え' : '書く（・や①で箇条書き）';
  };
  ON.nsave = async (el) => {
    const box = boxOf(el), f = el.closest('form'), id = el.closest('.nwrap').dataset.id;
    const k = f.querySelector('.nkb.on').dataset.k, b = f.b.value.trim(), qq = f.q.value.trim();
    if (!b && !(k === 'q' && qq)) { f.b.focus(); return; }
    el.disabled = true;
    const list = (NT[box.dataset.key] ||= []);
    const n = list.find((x) => x.id === id);
    if (n) Object.assign(n, { k, b, q: k === 'q' ? qq : '', up: new Date().toISOString() });
    else list.push({ id: crypto.randomUUID(), k, b, q: k === 'q' ? qq : '', at: new Date().toISOString() });
    try { await saveNotes(); } catch (e) { el.disabled = false; alert('保存できませんでした：' + e.message); return; }
    drawNotes(box); after?.(box);
  };
  ON.ndel = async (el) => {
    if (!confirm('このメモを消しますか？')) return;
    const box = boxOf(el), id = el.closest('.nwrap').dataset.id;
    NT[box.dataset.key] = (NT[box.dataset.key] || []).filter((x) => x.id !== id);
    await saveNotes(); drawNotes(box); after?.(box);
  };
}

// ---------- 仕事：時期 × 科目。作業ごとに根拠（監基報など）。見た回数と確認を記録 ----------
let WK = null, WL = null;
const LC = { a: '58,184,255', i: '200,139,255', d: '255,79,163' };
const OKC = '56,224,195';
async function work() {
  WK ||= await fetch('data/work.json').then((r) => r.json());
  WL ||= (await D.workLog()) || {};
  await loadNotes();
}
const nm = (arr, k) => (arr.find((x) => x[0] === k) || [])[1] || '';
const wl = (id) => WL[id] || {};
const saveWL = () => D.saveWorkLog(WL).catch(() => {});
const vw = (n = 0) => `<span class="vw" title="見た回数">${[0, 1, 2, 3, 4].map((i) => `<i${i < n ? ' class="on"' : ''}></i>`).join('')}${n > 5 ? `<b>${n}</b>` : ''}</span>`;
const bar = (a, b) => `<span class="lb"><i style="width:${b ? Math.round((a / b) * 100) : 0}%"></i></span><span class="u">${a}/${b}</span>`;
const itemRow = (it, sub) => {
  const w = wl(it.id);
  return `<a class="wi${w.ok ? ' ok' : ''}" href="#/i/${it.id}" style="--c:${LC[it.lens]}"><span class="wln">${nm(WK.lens, it.lens)}</span><span class="wn">${esc(it.name)}${sub ? `<small>${esc(sub)}</small>` : ''}</span>${nCount(it.id) ? `<span class="nc">✎${nCount(it.id)}</span>` : ''}${vw(w.n)}<span class="ck">${w.ok ? '✓' : '○'}</span></a>`;
};
const refName = (r) => (r.rb === 'kanki' ? `監基報${r.code}` : r.rb === 'jsox' ? `J-SOX ${r.code}` : r.code);
const refLab = (r) => `${refName(r)} ${r.rb === 'kaiji' ? art(r.l) : r.rb === 'kanki' ? lab(r.l) : r.l}`;
const sidOf = (r) => HOME.standards.find((x) => x.rulebook === r.rb && x.code === r.code)?.id;

async function home() {
  await loadHome(); await work();
  const d = HOME;
  const rev = d.revs.map((r) => `<div class="notice" data-id="${r.id}">
      <b>${esc(RB[r.rulebook]?.name || '')}${esc(r.code)}の改正が出ました</b>
      <span>${r.published_on ? ymd(r.published_on) + '公表' : ''}${r.effective_note ? '・' + esc(r.effective_note) : ''}</span>
      ${r.state === 'new' ? `<span class="q">入れていい？</span><button class="b y" data-a="take" data-id="${r.id}">入れる</button>${r.compare_url ? `<a class="lnk" href="${esc(r.compare_url)}" target="_blank" rel="noopener">新旧対照表 ↗</a>` : ''}`
        : `<span class="q">Claude Code で「改正を入れて」と頼んでください</span>`}</div>`).join('');
  const last = d.checks[0], lastOk = d.checks.find((c) => c.ok);
  const stale = last && (!lastOk || Date.now() - new Date(lastOk.at) > 10 * 864e5);
  const items = WK.items, ok = items.filter((i) => wl(i.id).ok).length, seen = items.filter((i) => wl(i.id).n).length;
  const lastId = Object.entries(WL).filter(([, v]) => v.last).sort((a, b) => b[1].last.localeCompare(a[1].last))[0]?.[0];
  const lastIt = items.find((i) => i.id === lastId);
  const doors = [['#/t', '時期で見る', '契約・計画 → リスク評価 → 対応 → 決算・開示 → 完了・報告', LC.a],
    ['#/a', '科目で見る', '売上・棚卸資産・固定資産・見積り・金融商品・税効果・連結…', LC.i],
    ['#/p', 'トピック', '比べる・疑問・開示の網羅', LC.d],
    ['#/n', '基準', '監基報・J-SOX・財規の原文と地図', OKC]];
  app.innerHTML = `${top('仕事')}<div class="wrap narrow">
    ${rev}${stale ? `<div class="warn">最近チェックできていません（最後：${md((lastOk || last).at.slice(0, 10))}）</div>` : ''}
    <div class="find"><input id="find" type="search" placeholder="さがす（作業・ことば・基準）" autocomplete="off" enterkeyhint="search"></div>
    <div id="res" hidden></div>
    <div id="body">
      <div class="stat"><div><small>確認</small>${bar(ok, items.length)}</div><div><small>見た</small>${bar(seen, items.length)}</div></div>
      <div class="wdoors">${doors.map(([h, n, sub, c]) => `<a class="wdoor" href="${h}" style="--c:${c}"><b>${n}</b><span>${sub}</span><em>›</em></a>`).join('')}</div>
      ${lastIt ? `<h2>つづき</h2>${itemRow(lastIt, nm(WK.stages, lastIt.stage) + '・' + nm(WK.accts, lastIt.acct))}` : ''}
    </div></div>`;
  const f = $('#find');
  let t;
  f.addEventListener('input', (e) => { if (e.isComposing) return; clearTimeout(t); t = setTimeout(() => find(f.value.trim()), 250); });
  f.addEventListener('compositionend', () => { clearTimeout(t); t = setTimeout(() => find(f.value.trim()), 250); });
  ON.take = async (el) => { await D.takeRevision(el.dataset.id); await loadHome(); home(); };
}

const stageTabs = (cur) => `<div class="seg5">${WK.stages.map(([k, n], i) => { const xs = WK.items.filter((x) => x.stage === k); return `<a class="sg${k === cur ? ' on' : ''}" href="#/t/${k}"><b>${i + 1}</b><span>${n}</span><small>${xs.filter((x) => wl(x.id).ok).length}/${xs.length}</small></a>`; }).join('')}</div>`;
async function stagePage(k) {
  await ensureHome(); await work();
  k = WK.stages.some((x) => x[0] === k) ? k : localStorage.getItem('yuri-stage') || 'plan';
  localStorage.setItem('yuri-stage', k);
  const xs = WK.items.filter((x) => x.stage === k);
  const groups = WK.accts.map(([a, n]) => { const ys = xs.filter((x) => x.acct === a); return ys.length ? `<h3 class="wg">${n}</h3>${ys.map((y) => itemRow(y)).join('')}` : ''; }).join('');
  app.innerHTML = `${top('時期で見る')}<div class="wrap narrow">${stageTabs(k)}${legend()}${groups}</div>`;
}
const legend = () => `<div class="lgd">${WK.lens.map(([k, n]) => `<span style="--c:${LC[k]}"><i></i>${n}</span>`).join('')}<span class="vwl">${vw(2)}見た回数</span><span>✓ 確認</span></div>`;
async function acctPage(k) {
  await ensureHome(); await work();
  if (!k) {
    app.innerHTML = `${top('科目で見る')}<div class="wrap narrow"><div class="alist">${WK.accts.map(([a, n]) => {
      const ys = WK.items.filter((x) => x.acct === a), ok = ys.filter((y) => wl(y.id).ok).length;
      const lens = WK.lens.map(([l]) => `<i style="--c:${LC[l]}" class="${ys.some((y) => y.lens === l) ? 'on' : ''}"></i>`).join('');
      return `<a class="arow" href="#/a/${a}"><span class="wn">${n}</span><span class="ld">${lens}</span>${bar(ok, ys.length)}<em>›</em></a>`;
    }).join('')}</div></div>`;
    return;
  }
  const ys = WK.items.filter((x) => x.acct === k);
  app.innerHTML = `${top(`<a class="up" href="#/a">科目で見る</a> › ${esc(nm(WK.accts, k))}`)}<div class="wrap narrow"><h1 class="h1">${esc(nm(WK.accts, k))}</h1>${legend()}
    ${WK.stages.map(([s, n], i) => { const zs = ys.filter((y) => y.stage === s); return zs.length ? `<h3 class="wg"><b>${i + 1}</b> ${n}</h3>${zs.map((z) => itemRow(z)).join('')}` : ''; }).join('')}</div>`;
}

async function itemPage(id, again) {
  await ensureHome(); await work();
  const it = WK.items.find((x) => x.id === id);
  if (!it) { location.hash = '#/w'; return; }
  if (!again) { const w = { ...wl(id) }; w.n = (w.n || 0) + 1; w.last = new Date().toISOString(); WL[id] = w; saveWL(); }
  const w = wl(id);
  const same = WK.items.filter((x) => x.stage === it.stage), i = same.indexOf(it), prev = same[i - 1], next = same[i + 1];
  const flow = WK.items.filter((x) => x.acct === it.acct && x.id !== id && it.acct !== 'all');
  app.innerHTML = `${top(`<a class="up" href="#/t/${it.stage}">${nm(WK.stages, it.stage)}</a> › <a class="up" href="#/a/${it.acct}">${nm(WK.accts, it.acct)}</a>`)}<div class="wrap narrow">
    <div class="ihd" style="--c:${LC[it.lens]}"><span class="wln">${nm(WK.lens, it.lens)}</span><h1>${esc(it.name)}</h1><p>${esc(it.what)}</p></div>
    <div class="ist"><button class="okb${w.ok ? ' on' : ''}" data-a="wok">${w.ok ? '✓ 確認した' : '○ 確認する'}</button><span>${vw(w.n)}<small>${w.n || 0}回目</small></span>${w.ok ? `<small class="mute">${md(w.ok)} 確認</small>` : ''}</div>
    ${it.go ? `<a class="wi" href="${it.go}" style="--c:${LC.d}"><span class="wn">会社の形を選んで、要る注記を全部見る</span><em>›</em></a>` : ''}
    ${it.refs.length ? `<h2>根拠</h2><div class="refs">${it.refs.map((r, j) => `<div class="ref" data-j="${j}" style="--c:${col(r.rb)}"><button class="rfh" data-a="ropen" data-j="${j}"><span class="st"></span><b>${esc(refLab(r))}</b><em>▸</em></button><div class="rfb" hidden></div></div>`).join('')}</div><p class="mute">確認すると、根拠の項にも色がつきます（基準のページで見えます）</p>` : ''}
    <h2>自分のメモ <span class="mute">要約・現場の気づき・Q&A</span></h2><div class="notes" data-key="${id}"></div>
    <div class="pn">${prev ? `<a href="#/i/${prev.id}">‹ ${esc(prev.name)}</a>` : '<span></span>'}${next ? `<a href="#/i/${next.id}">${esc(next.name)} ›</a>` : ''}</div>
    ${flow.length ? `<h2>${esc(nm(WK.accts, it.acct))}の流れ</h2>${flow.map((x) => itemRow(x, nm(WK.stages, x.stage))).join('')}` : ''}
  </div>`;
  drawNotes($('.notes')); noteActions();
  // 根拠の項を探して、確定済みなら印
  const ps = await Promise.all(it.refs.map(async (r) => { const sid = sidOf(r); return sid ? D.findPara(sid, r.l).then((p) => p && { ...p, sid }) : null; }));
  const states = new Map((await D.paraState(ps.filter(Boolean).map((p) => p.id))).map((x) => [x.paragraph_id, x.state]));
  ps.forEach((p, j) => { const el = document.querySelector(`.ref[data-j="${j}"]`); if (el && p && states.get(p.id) === 'done') el.classList.add('done'); });
  ON.ropen = async (el) => {
    const j = +el.dataset.j, box = el.parentNode.querySelector('.rfb'), p = ps[j];
    if (!box.hidden) { box.hidden = true; el.querySelector('em').textContent = '▸'; return; }
    box.hidden = false; el.querySelector('em').textContent = '▾';
    if (box.dataset.done) return;
    box.innerHTML = '<p class="mute">…</p>';
    const full = p && await D.para(p.id);
    box.innerHTML = full ? `<div class="orig">${esc(full.body)}</div><a class="lnk" href="#/m/${p.sid}/${p.id}">この基準で見る ›</a>` : '<p class="mute">原文がまだ入っていません</p>';
    box.dataset.done = 1;
  };
  ON.wok = async (el) => {
    el.disabled = true;
    const v = { ...wl(id) };
    if (v.ok) v.ok = null;
    else { v.ok = new Date().toISOString().slice(0, 10); await D.markDone(ps.filter(Boolean).map((p) => p.id)); HOME = null; }
    WL[id] = v; await saveWL();
    itemPage(id, true);
  };
}

async function topics() {
  await loadHome(); await work();
  const d = HOME, rbOf = (sid) => HOME.std.get(sid)?.rulebook;
  const cmp = (d.allq || []).filter((x) => new Set(x.stds.map(rbOf).filter(Boolean)).size >= 2);
  app.innerHTML = `${top('トピック')}<div class="wrap narrow">
    <a class="wdoor" href="#/k" style="--c:${LC.d}"><b>開示の網羅</b><span>会社の形を選ぶと、要る注記が根拠つきで全部出る</span><em>›</em></a>
    <h2>比べる</h2>${cmp.length ? `<div class="cmplist one">${cmp.map((x) => `<a class="cmpi" href="#/q/${x.id}">${[...new Set(x.stds.map(rbOf).filter(Boolean))].map((rb) => dot(rb)).join('')}<span>${esc(x.body)}</span></a>`).join('')}</div>` : '<p class="mute">まだありません</p>'}
    <h2>疑問 <a class="add" href="#/q/new">＋ 書く</a></h2><div class="qs">${d.qs.map(qRow).join('') || '<p class="mute">まだ疑問はありません</p>'}</div>
  </div>`;
}
async function kijun() {
  await loadHome();
  const d = HOME;
  const prog = new Map(d.prog.map((p) => [p.standard_id, p]));
  const heat = new Map(d.heat.map((x) => [x.standard_id, x.heat]));
  const sp = new Map(d.sprog.map((x) => [x.scene_id, x]));
  const scenes = PH.map(([k, n]) => `<div class="ph"><h3>${n}</h3>${d.scenes.filter((s) => s.phase === k).map((s) => {
    const p = sp.get(s.id) || { reqs: 0, done: 0 };
    const on = SEL === s.id;
    return `<button class="sc${on ? ' on' : ''}" data-a="sel" data-id="${s.id}"><span>${esc(s.name)}</span>${p.reqs ? `<small>${p.done}/${p.reqs}</small>` : ''}${on ? '<em>開く ›</em>' : ''}</button>`;
  }).join('')}</div>`).join('');
  const map = d.rulebooks.map((rb) => {
    if (rb.kind === 'mark') return `<div class="mrow"><div class="mh">${dot(rb.key, true)}${esc(rb.name)}</div><div class="manual">中身は入れない。場面ごとに「見るところ」だけ</div></div>`;
    const ss = d.standards.filter((s) => s.rulebook === rb.key);
    if (!ss.length) return '';
    return `<div class="mrow"><div class="mh">${dot(rb.key)}${esc(rb.name)}</div><div class="cells">${ss.map((s) => {
      const p = prog.get(s.id) || { reqs: 0, done: 0 }, r = p.reqs ? p.done / p.reqs : 0, h = heat.get(s.id);
      return `<a class="cell${r ? ' lit' : ''}${p.reqs ? '' : ' bone'}" data-std="${s.id}" href="#/m/${s.id}" style="--c:${rgb(rb.color)};--lv:${r.toFixed(2)}" title="${esc(s.name)}">
        <b>${esc(s.code)}</b><span>${esc(s.name)}</span>${h ? `<i class="heat">×${h}</i>` : ''}</a>`;
    }).join('')}</div></div>`;
  }).join('');
  app.innerHTML = `${top('基準')}<div class="wrap">
    <section><h2>地図</h2><div class="map">${map}</div></section>
    <section><h2>監査の流れの場面</h2><div class="phases">${scenes}</div></section></div>`;
  ON.sel = async (el) => {
    const id = el.dataset.id;
    if (SEL === id) { location.hash = `#/s/${id}`; return; }
    SEL = id;
    document.querySelectorAll('.sc.on').forEach((x) => { x.classList.remove('on'); x.querySelector('em')?.remove(); });
    el.classList.add('on'); el.insertAdjacentHTML('beforeend', '<em>開く ›</em>');
    const set = await D.sceneStds(id);
    document.querySelectorAll('.cell').forEach((c) => c.classList.toggle('sel', set.has(c.dataset.std)));
  };
  if (SEL) { const set = await D.sceneStds(SEL); document.querySelectorAll('.cell').forEach((c) => c.classList.toggle('sel', set.has(c.dataset.std))); }
}
const qRow = (x) => `<a class="qrow${x.manual ? ' man' : ''}" href="#/q/${x.id}"><span>${esc(x.body)}</span><span class="cnt">×${x.count || 1}</span>${x.last_at ? `<small>${md(x.last_at)}</small>` : ''}</a>`;

async function find(t) {
  const res = $('#res'), body = $('#body');
  if (!t) { res.hidden = true; body.hidden = false; return; }
  const r = await D.search(t);
  if ($('#find')?.value.trim() !== t) return;
  const tl = t.toLowerCase();
  const ns = Object.entries(NT || {}).flatMap(([key, xs]) => xs.filter((n) => (n.q + ' ' + n.b).toLowerCase().includes(tl)).map((n) => ({ key, n })));
  const nTitle = (key) => (key.startsWith('k:') ? '開示の注記 ' + (KJ?.topics.find((x) => 'k:' + x.key === key)?.name || '') : WK?.items.find((x) => x.id === key)?.name || '');
  const wi = WK ? WK.items.filter((x) => (x.name + x.what).toLowerCase().includes(tl)) : [];
  const snip = (s) => { const s0 = String(s || '').replace(/\s+/g, ' '); const i = s0.toLowerCase().indexOf(t.toLowerCase()); return esc(s0.slice(Math.max(0, i - 24), i)) + `<mark>${esc(s0.substr(i, t.length))}</mark>` + esc(s0.slice(i + t.length, i + t.length + 40)); };
  const pRow = (sid, pid, label, text, cls) => { const s = HOME.std.get(sid); return s ? `<a class="hit ${cls}" href="#/m/${sid}/${pid}">${dot(s.rulebook)}<b>${esc(stdName(s))} ${esc(lab(label, s.rulebook))}</b><span>${text}</span></a>` : ''; };
  const parts = [
    ns.length && `<h3>自分のメモ</h3>${ns.map(({ key, n }) => `<a class="hit" href="${key.startsWith('k:') ? '#/k' : '#/i/' + key}"><b>${esc(nTitle(key))}</b><span>${[n.q && 'Q. ' + n.q, n.b].filter(Boolean).map((x) => (x.toLowerCase().includes(tl) ? snip(x) : esc(x.slice(0, 40)))).join(' ')}</span></a>`).join('')}`,
    wi.length && `<h3>作業</h3>${wi.map((x) => itemRow(x, nm(WK.stages, x.stage) + '・' + nm(WK.accts, x.acct))).join('')}`,
    r.qs.length && `<h3>疑問</h3>${r.qs.map(qRow).join('')}`,
    r.sc.length && `<h3>場面</h3>${r.sc.map((s) => `<a class="hit" href="#/s/${s.id}"><b>${esc(s.name)}</b></a>`).join('')}`,
    r.st.length && `<h3>基準</h3>${r.st.map((s) => `<a class="hit" href="#/m/${s.id}">${dot(s.rulebook)}<b>${esc(stdName(s))}</b><span>${esc(s.name)}</span></a>`).join('')}`,
    r.sm.length && `<h3>要約</h3>${r.sm.filter((x) => x.para).map((x) => pRow(x.para.standard_id, x.para.id, x.para.label, snip(x.body), x.state)).join('')}`,
    r.pr.length && `<h3>原文</h3>${r.pr.map((p) => pRow(p.standard_id, p.id, p.label, snip(p.body), 'orig')).join('')}`,
  ].filter(Boolean);
  res.innerHTML = parts.join('') || '<p class="mute">見つかりませんでした</p>';
  res.hidden = false; body.hidden = true;
}

// ---------- 項の行（場面・マスで共通） ----------
const rowHtml = (r, rb = 'kanki') => `<div class="row st-${st(r)}" data-pid="${r.pid}" data-rb="${rb}" style="--c:${col(rb)}">
  <div class="rh" data-a="open"><b>${esc(lab(r.label, rb))}</b><span class="sm">${r.sum?.body ? esc(r.sum.body) : rb === 'kaiji' && r.heading ? esc(r.heading.split(' › ').pop()) : '<i>要約はまだ</i>'}</span>${r.sum && r.sum.state !== 'draft' ? `<small class="tag">${STATE[r.sum.state]}</small>` : ''}</div>
  <div class="ex" hidden></div></div>`;

function rowActions(rows, after) {
  const byPid = new Map(rows.map((r) => [r.pid, r]));
  ON.open = async (el) => {
    const box = el.closest('.row'), ex = box.querySelector('.ex'), r = byPid.get(box.dataset.pid);
    if (!ex.hidden) { ex.hidden = true; box.classList.remove('open'); return; }
    box.classList.add('open'); ex.hidden = false;
    if (!ex.dataset.done) {
      ex.innerHTML = '<p class="mute">…</p>';
      const p = await D.para(r.pid);
      const kids = p.kids || [];
      const app0 = kids.filter((k) => k.kind === 'app'), appx = kids.filter((k) => k.kind === 'appx');
      ex.innerHTML = `<textarea class="sumin" rows="2" placeholder="1行でまとめる">${esc(r.sum?.body || '')}</textarea>
        <div class="btns"><button class="b y" data-a="conf">${r.sum?.state === 'done' ? '直して確定' : '確定'}</button><button class="b" data-a="orig">▸ 原文</button>
        ${r.sum?.state === 'done' ? '<button class="b ghost" data-a="unconf">下書きに戻す</button>' : ''}<small class="pg">${p.page ? p.page + 'ページ' : ''}</small></div>
        <div class="orig" hidden>${esc(p.body)}</div>
        ${app0.length ? `<details class="kids"><summary>▸ 適用指針 ${esc(app0[0].label)}${app0.length > 1 ? '–' + esc(app0.at(-1).label) : ''}（${app0.length}）</summary>${app0.map((k) => `<div class="kid"><b>${esc(k.label)}</b>${esc(k.body)}</div>`).join('')}</details>` : ''}
        ${appx.length ? `<details class="kids"><summary>▸ 付録（${appx.length}）</summary>${appx.map((k) => `<div class="kid"><b>${esc(k.label)}</b>${esc(k.body)}</div>`).join('')}</details>` : ''}`;
      ex.dataset.done = 1;
      const ta = ex.querySelector('.sumin'); grow(ta); ta.addEventListener('input', () => grow(ta));
    }
  };
  ON.orig = (el) => { const o = el.closest('.ex').querySelector('.orig'); o.hidden = !o.hidden; el.textContent = o.hidden ? '▸ 原文' : '▾ 原文をたたむ'; };
  ON.conf = async (el) => {
    const box = el.closest('.row'), r = byPid.get(box.dataset.pid), v = box.querySelector('.sumin').value.trim();
    if (!v) { box.querySelector('.sumin').focus(); return; }
    el.disabled = true;
    await D.confirm(r.pid, v, !!r.sum && v !== r.sum.body, !!r.sum);
    r.sum = { ...(r.sum || {}), body: v, state: 'done' };
    redraw(box, r); HOME = null; after?.();
  };
  ON.unconf = async (el) => {
    const box = el.closest('.row'), r = byPid.get(box.dataset.pid);
    await D.unconfirm(r.pid); r.sum.state = 'draft'; redraw(box, r); HOME = null; after?.();
  };
  const redraw = (box, r) => { const n = document.createElement('div'); n.innerHTML = rowHtml(r, box.dataset.rb || 'kanki'); box.replaceWith(n.firstElementChild); };
}
const grow = (ta) => { ta.style.height = 'auto'; ta.style.height = ta.scrollHeight + 2 + 'px'; };
const ratio = (rows) => { const req = rows.filter((r) => r.kind === 'req'); const n = req.filter((r) => st(r) === 'done').length; return `<div class="ratio"><b>${n}/${req.length}</b> 項が確定<div class="meter"><i style="width:${req.length ? (n / req.length) * 100 : 0}%"></i></div></div>`; };

// ---------- 場面 ----------
async function scene(id) {
  await ensureHome();
  const d = await D.scene(id), s = d.scene;
  const groups = new Map();
  for (const r of d.rows) { if (!groups.has(r.std)) groups.set(r.std, []); groups.get(r.std).push(r); }
  const order = [...groups.keys()].sort((a, b) => String(HOME.std.get(a)?.sort).localeCompare(String(HOME.std.get(b)?.sort)));
  const grp = (sid) => {
    const sd = HOME.std.get(sid), rb = sd?.rulebook || 'kanki', rs = groups.get(sid).sort((a, b) => a.seq - b.seq);
    return `<div class="grp"><a class="gh" href="#/m/${sid}">${dot(rb)}<b>${esc(stdName(sd))}</b><span>${esc(sd?.name || '')}</span></a>${rs.map((r) => rowHtml(r, rb)).join('')}</div>`;
  };
  const rbOf = (sid) => HOME.std.get(sid)?.rulebook || 'kanki';
  const kan = order.filter((x) => rbOf(x) === 'kanki').map(grp).join('');
  const js = order.filter((x) => rbOf(x) === 'jsox').map(grp).join('');
  const left = js
    ? `<div class="pair"><div><h5 class="side-h" style="--c:${col('kanki')}">${dot('kanki')}財表監査（監基報）</h5>${kan || '<p class="mute">この場面の監基報はまだ</p>'}</div><div><h5 class="side-h" style="--c:${col('jsox')}">${dot('jsox')}J-SOX</h5>${js}</div></div>`
    : kan || '<p class="mute">まだこの場面に項が振り分けられていません</p>';
  const other = HOME.rulebooks.filter((rb) => rb.kind !== 'mark' && rb.key !== 'kanki' && !(rb.key === 'jsox' && js)).map((rb) => {
    const xs = d.skel.filter((x) => x.std?.rulebook === rb.key);
    return `<div class="pnl" style="--c:${rgb(rb.color)}"><h4>${dot(rb.key)}${esc(rb.name)}</h4>${xs.length ? xs.map((x) => `<a class="hit" href="#/m/${x.std.id}"><b>${esc(x.std.code)}</b><span>${esc(x.note || x.std.name)}</span></a>`).join('') : '<p class="mute">骨組みだけ（第2弾）</p>'}</div>`;
  }).join('');
  const phase = Object.fromEntries(PH)[s.phase];
  app.innerHTML = `${top(`${phase} › ${esc(s.name)}`)}<div class="wrap">
    <h1 class="h1">${esc(s.name)}<small>${phase}</small></h1>
    ${ratio(d.rows)}<div class="cols${js ? ' wide' : ''}"><div class="main">${left}</div>
    <aside>
      <div class="pnl man"><h4>${dot('', true)}法人マニュアル</h4><p>${s.manual_note ? '見るところ：' + esc(s.manual_note) : '<span class="mute">見るところをメモできます</span>'}</p></div>
      ${other}
      <div class="pnl"><h4>この場面の疑問</h4>${d.qs.map(qRow).join('') || '<p class="mute">まだありません</p>'}<a class="add" href="#/q/new/${s.id}">＋ この場面で疑問を書く</a></div>
    </aside></div></div>`;
  rowActions(d.rows, () => { $('.ratio').outerHTML = ratio(d.rows); });
}

// ---------- ほかの棚（日記・英語・読書）：前のユリと同じデータ ----------
let SH = null;
const shelfApi = async () => SH || (SH = await import('./shelf.js?v=23').then((m) => m.shelf(demo)));
const NUM = /^\s*([①-⑳]|[0-9０-９]{1,2}[.．)）]|[(（][0-9０-９]{1,2}[)）])\s*(.*)$/, BUL = /^\s*(?:[・•●]|[-－*]\s)\s*(.*)$/;
function prose(body) {   // 改行・「・」・「①」・「■」をそのまま見やすく
  const out = []; let list = null;
  const flush = () => { if (list) { out.push(list.h + `</${list.t}>`); list = null; } };
  for (const ln of String(body || '').split('\n')) {
    let m;
    if ((m = ln.match(/^\s*■\s*(.*)$/))) { flush(); out.push(`<b class="ph2">${esc(m[1])}</b>`); }
    else if ((m = ln.match(NUM))) { if (list?.t !== 'ol') { flush(); list = { t: 'ol', h: '<ol class="pl">' }; } list.h += `<li><span class="mk">${esc(m[1])}</span>${esc(m[2])}</li>`; }
    else if ((m = ln.match(BUL))) { if (list?.t !== 'ul') { flush(); list = { t: 'ul', h: '<ul class="pl">' }; } list.h += `<li>${esc(m[1])}</li>`; }
    else { flush(); out.push(`<span class="pline">${esc(ln) || '&nbsp;'}</span>`); }
  }
  flush();
  return `<div class="prose">${out.join('')}</div>`;
}
const fmt = '<span class="fmt"><button type="button" class="b" data-a="bul" title="箇条書き">・</button><button type="button" class="b" data-a="num" title="番号">①</button><button type="button" class="b" data-a="hd" title="見出し">■</button></span>';
function lineStart(ta, make) {   // カーソルの行の頭に印をつける（①は前の行の続きの番号）
  const v = ta.value, at = ta.selectionStart, ls = v.lastIndexOf('\n', at - 1) + 1;
  const prev = v.slice(0, Math.max(0, ls - 1)).split('\n').pop() || '';
  const mk = make(prev), rest = v.slice(ls), bare = rest.replace(/^\s*(?:[・■]|[①-⑳])\s*/, ''), cut = rest.length - bare.length;
  ta.value = v.slice(0, ls) + mk + bare;
  ta.focus(); ta.selectionStart = ta.selectionEnd = ls + mk.length + Math.max(0, at - ls - cut);
  ta.dispatchEvent(new Event('input'));
}
const fmtOn = () => {
  const ta = (el) => el.closest('form, .ed')?.querySelector('textarea');
  ON.bul = (el) => lineStart(ta(el), () => '・');
  ON.hd = (el) => lineStart(ta(el), () => '■ ');
  ON.num = (el) => lineStart(ta(el), (prev) => { const m = prev.trim().match(/^([①-⑳])/); return m && m[1] !== '⑳' ? String.fromCharCode(m[1].charCodeAt(0) + 1) : '①'; });
};
const WD = '日月火水木金土';
const localDay = (iso) => { const d = new Date(iso); return new Date(d.getTime() - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 10); };
const dayLabel = (iso) => { const d = new Date(iso); return `${d.getMonth() + 1}/${d.getDate()}（${WD[d.getDay()]}）`; };
const autoGrow = () => document.querySelectorAll('textarea.grow').forEach((ta) => { grow(ta); ta.addEventListener('input', () => grow(ta)); });

// 日記：上で書いて、下に月ごとに並ぶ
async function diaryPage() {
  const S = await shelfApi(), { today } = await import('./shelf.js?v=23');
  const list = await S.diary();
  const months = [...new Set(list.map((c) => localDay(c.created_at).slice(0, 7)))];
  app.innerHTML = `${top('日記')}<div class="wrap narrow shelfp" style="--c:255,79,168">
    <form class="ed" id="dnew"><div class="edh"><input type="date" name="date" value="${today()}" required>${fmt}</div>
      <textarea class="grow" name="body" rows="3" placeholder="どこに行った、誰といた、どうだった"></textarea>
      <div class="edf"><span class="mute">書いた日の月に入ります</span><button class="b y">書く</button></div></form>
    ${months.map((ym) => `<section><h2>${+ym.slice(0, 4)}年${+ym.slice(5)}月 <span class="mute">${list.filter((c) => localDay(c.created_at).startsWith(ym)).length}</span></h2>
      ${list.filter((c) => localDay(c.created_at).startsWith(ym)).map((c) => `<article class="dent" data-id="${c.id}"><div class="dh"><b>${dayLabel(c.created_at)}</b><button class="lnk bare" data-a="dedit" data-id="${c.id}">直す</button></div>${prose(c.body)}</article>`).join('')}</section>`).join('') || '<p class="mute">まだ何も書いていません</p>'}
  </div>`;
  fmtOn(); autoGrow();
  $('#dnew').addEventListener('submit', async (e) => {
    e.preventDefault(); const f = new FormData(e.target), body = String(f.get('body')).trim();
    if (!body) return;
    e.target.querySelector('button.y').disabled = true;
    await S.writeDiary(String(f.get('date')), body); diaryPage();
  });
  ON.dedit = (el) => {
    const c = list.find((x) => x.id === el.dataset.id), art = el.closest('.dent');
    art.innerHTML = `<form class="ed"><div class="edh"><input type="date" name="date" value="${localDay(c.created_at)}" required>${fmt}</div><textarea class="grow" name="body">${esc(c.body)}</textarea>
      <div class="edf"><button type="button" class="lnk bare warnc" data-a="ddel" data-id="${c.id}">消す</button><span class="grow1"></span><button type="button" class="b" data-a="dcancel">やめる</button><button class="b y">直す</button></div></form>`;
    autoGrow();
    art.querySelector('form').addEventListener('submit', async (e) => {
      e.preventDefault(); const f = new FormData(e.target);
      await S.editDiary(c.id, String(f.get('date')), String(f.get('body')).trim()); diaryPage();
    });
  };
  ON.dcancel = () => diaryPage();
  ON.ddel = async (el) => { if (!confirm('この日の日記を消します。元に戻せません。')) return; await S.dropCard(el.dataset.id); diaryPage(); };
}

// 読書：題名・著者・読み始め・読み終わり。中身は自由に
const bookDates = (b) => (b.start ? `${b.start.replace(/-/g, '/')} 〜 ${b.end ? b.end.replace(/-/g, '/') : '読書中'}` : b.end ? `〜 ${b.end.replace(/-/g, '/')}` : '');
const bookForm = (b = {}, today = '') => `<form class="ed bookf"><input name="title" placeholder="題名" required value="${esc(b.title || '')}" autocomplete="off"><input name="author" placeholder="著者" value="${esc(b.author || '')}" autocomplete="off">
  <div class="two2"><label>読み始め<input type="date" name="start" value="${esc(b.id ? b.start || '' : today)}"></label><label>読み終わり<input type="date" name="end" value="${esc(b.end || '')}"></label></div>
  <div class="edf">${b.id ? '<button type="button" class="lnk bare warnc" data-a="bdel">この本を消す</button>' : ''}<span class="grow1"></span>${b.id ? '<button type="button" class="b" data-a="bcancel">やめる</button>' : ''}<button class="b y">${b.id ? '直す' : '足す'}</button></div></form>`;
const bookMeta = (f) => ({ author: String(f.get('author') || '').trim(), start: f.get('start') || '', end: f.get('end') || '' });
async function booksPage() {
  const S = await shelfApi(), { today } = await import('./shelf.js?v=23');
  const list = await S.books();
  const years = [...new Set(list.map((b) => (b.start || '').slice(0, 4) || '日付なし'))];
  app.innerHTML = `${top('研修・読書')}<div class="wrap narrow shelfp" style="--c:255,122,89">
    <details class="addb"><summary>＋ 本を足す</summary>${bookForm({}, today())}</details>
    ${years.map((y) => `<section><h2>${y}</h2><div class="books">${list.filter((b) => ((b.start || '').slice(0, 4) || '日付なし') === y).map((b) =>
      `<a class="bk${b.end ? ' done' : ''}" href="#/b/${b.id}"><b>${esc(b.title)}</b>${b.author ? `<span>${esc(b.author)}</span>` : ''}<small>${esc(bookDates(b))}${b.end ? '・読了' : ''}</small></a>`).join('')}</div></section>`).join('') || '<p class="mute">まだ本がありません。「＋ 本を足す」から1冊ずつ</p>'}
  </div>`;
  $('.bookf').addEventListener('submit', async (e) => {
    e.preventDefault(); const f = new FormData(e.target);
    const id = await S.saveBook(null, String(f.get('title')).trim(), bookMeta(f)); location.hash = `#/b/${id}`;
  });
}
async function bookPage(id) {
  const S = await shelfApi();
  const b = await S.book(id);
  if (!b) { location.hash = '#/b'; return; }
  app.innerHTML = `${top('研修・読書')}<div class="wrap narrow shelfp" style="--c:255,122,89">
    <div id="bhead"><h1 class="h1">${esc(b.title)}</h1><p class="bmeta">${b.author ? `<span>${esc(b.author)}</span>` : ''}<span>${esc(bookDates(b))}</span>${b.end ? '<span class="tag">読了</span>' : ''}<button class="lnk bare" data-a="bedit">直す</button></p></div>
    <div class="ed"><div class="edh"><span class="mute">中身（自由に。書くとそのまま残ります）</span>${fmt}</div><textarea class="grow" id="btext" rows="8" placeholder="学んだこと、残したい一文、思ったこと">${esc(b.text)}</textarea><div class="edf"><span class="mute" id="bsaved"></span></div></div>
    <p><a class="lnk" href="#/b">‹ 本の一覧</a></p></div>`;
  fmtOn(); autoGrow();
  let timer = null;
  const save = async () => { clearTimeout(timer); await S.saveBookText(b, $('#btext').value); $('#bsaved').textContent = 'しまいました'; };
  $('#btext').addEventListener('input', () => { $('#bsaved').textContent = ''; clearTimeout(timer); timer = setTimeout(save, 1200); });
  $('#btext').addEventListener('change', save);
  ON.bedit = () => {
    $('#bhead').innerHTML = bookForm(b);
    $('#bhead form').addEventListener('submit', async (e) => { e.preventDefault(); const f = new FormData(e.target); await S.saveBook(b.id, String(f.get('title')).trim(), bookMeta(f)); bookPage(id); });
  };
  ON.bcancel = () => bookPage(id);
  ON.bdel = async () => { if (!confirm(`「${b.title}」と中身を消します。元に戻せません。`)) return; await S.dropBook(b.id); location.hash = '#/b'; };
}

// 英語：今日の英単語、単語帳、英字新聞（記事の単語を押すと意味が出る）
let KNOWN = new Set();
const knownForm = (w) => { w = w.toLowerCase(); return KNOWN.has(w) || ['s', 'es', 'd', 'ed', 'ing'].some((e) => w.endsWith(e) && (KNOWN.has(w.slice(0, -e.length)) || KNOWN.has(w.slice(0, -e.length) + 'e'))) || (w.endsWith('ies') && KNOWN.has(w.slice(0, -3) + 'y')); };
const wordCard = (w) => `<article class="wd${w.ok_at ? ' ok' : ''}" data-id="${w.id}"><div class="wt"><b>${esc(w.word)}</b><span class="grow1"></span><button class="lnk bare" data-a="wedit" data-id="${w.id}">直す</button><button class="chip${w.ok_at ? ' on' : ''}" data-a="wok" data-id="${w.id}">${w.ok_at ? '覚えた' : 'まだ'}</button></div>${w.mean ? `<p class="wm">${esc(w.mean)}</p>` : ''}${w.sent ? `<p class="ex">${esc(w.sent)}</p>` : ''}<small class="mute">${md(localDay(w.created_at))}${w.from ? '・' + esc(w.from) : ''}</small></article>`;
async function englishPage() {
  const S = await shelfApi();
  const [{ box, list }, letters] = await Promise.all([S.words(), S.letters()]);
  KNOWN = new Set(list.map((w) => w.word.toLowerCase()));
  const yet = list.filter((w) => !w.ok_at), pool = yet.length ? yet : list;
  const day = Math.floor((Date.now() - new Date().getTimezoneOffset() * 6e4) / 864e5);
  const tw = pool.length ? pool[day % pool.length] : null;
  const ok = list.filter((w) => w.ok_at).length;
  app.innerHTML = `${top('英語')}<div class="wrap shelfp" style="--c:41,227,255">
    <section class="today"><h2>今日の英単語</h2>${tw ? `<div class="tw"><b>${esc(tw.word)}</b><details><summary>意味を見る</summary>${tw.mean ? `<p class="wm">${esc(tw.mean)}</p>` : ''}${tw.sent ? `<p class="ex">${esc(tw.sent)}</p>` : ''}<button class="chip${tw.ok_at ? ' on' : ''}" data-a="wok" data-id="${tw.id}">${tw.ok_at ? '覚えた' : '覚えたら押す'}</button></details></div>` : '<p class="mute">単語帳に単語を足すと、ここに毎日1語ずつ出ます</p>'}</section>
    <section class="two">
      <div><h2>英字新聞 <span class="mute">${letters.length}</span></h2>${letters.length && Date.now() - new Date(letters[0].created_at) > 3 * 864e5 ? `<div class="warn">${md(localDay(letters[0].created_at))}から届いていません。Gmail の見張り番が止まっているかもしれません（Claude Code に「Gmail を見て」と頼んでください）</div>` : ''}<div class="letters">${letters.map((k) => { const h = (k._h = SHH(k)); return `<a class="lt" href="#/e/l/${k.id}"><small class="mute">${md(localDay(k.created_at))}${h.from ? '・' + esc(h.from) : ''}</small><b>${esc(h.subject)}</b><span>${esc(h.rest.replace(/\s+/g, ' ').slice(0, 110))}</span></a>`; }).join('') || '<p class="mute">まだ届いていません</p>'}</div></div>
      <div><h2>単語帳 <span class="mute">${list.length}語・覚えた ${ok}</span></h2>
        <form class="ed wadd" id="wadd"><input name="word" placeholder="単語を足す（例：accrual）" autocomplete="off" autocapitalize="off" spellcheck="false"><button class="b y">引いて足す</button></form>
        <div class="words">${list.map(wordCard).join('') || '<p class="mute">まだありません。記事の単語を押しても足せます</p>'}</div></div>
    </section></div>`;
  ON.wok = async (el) => { const w = list.find((x) => x.id === el.dataset.id); await S.okWord(w.id, !w.ok_at); englishPage(); };
  ON.wedit = (el) => {
    const w = list.find((x) => x.id === el.dataset.id), art = el.closest('.wd');
    art.innerHTML = `<form class="ed"><b>${esc(w.word)}</b><input name="mean" value="${esc(w.mean)}" placeholder="意味"><textarea class="grow" name="sent" placeholder="例文">${esc(w.sent)}</textarea><div class="edf"><button type="button" class="lnk bare warnc" data-a="wdel" data-id="${w.id}">消す</button><span class="grow1"></span><button type="button" class="b" data-a="wcancel">やめる</button><button class="b y">直す</button></div></form>`;
    autoGrow();
    art.querySelector('form').addEventListener('submit', async (e) => { e.preventDefault(); const f = new FormData(e.target); await S.editWord({ ...w, mean: String(f.get('mean')).trim(), sent: String(f.get('sent')).trim() }); englishPage(); });
  };
  ON.wcancel = () => englishPage();
  ON.wdel = async (el) => { if (!confirm('この単語を消します。')) return; await S.dropCard(el.dataset.id); englishPage(); };
  $('#wadd').addEventListener('submit', async (e) => {
    e.preventDefault(); const word = String(new FormData(e.target).get('word')).trim();
    if (word) wordPop(word, '', '', async (w) => { await S.addWord(box, w); englishPage(); });
  });
}
let SHH = (k) => ({ from: '', subject: '', rest: k.body });
import('./shelf.js?v=23').then((m) => { SHH = m.head; }).catch(() => {});
async function letterPage(id) {
  const S = await shelfApi();
  const [L, { box, list }] = await Promise.all([S.letter(id), S.words()]);
  if (!L) { location.hash = '#/e'; return; }
  KNOWN = new Set(list.map((w) => w.word.toLowerCase()));
  const tap = (t) => String(t).split('\n').map((ln) => `<span class="pline">${ln.split(/([A-Za-z][A-Za-z'’-]*[A-Za-z]|[A-Za-z])/).map((x, i) => (i % 2 ? `<span class="w${knownForm(x) ? ' saved' : ''}">${esc(x)}</span>` : esc(x))).join('') || '&nbsp;'}</span>`).join('');
  app.innerHTML = `${top('英語 › 英字新聞')}<div class="wrap narrow shelfp" style="--c:41,227,255">
    <p class="mute">${md(localDay(L.at))}${L.from ? '・' + esc(L.from) : ''}</p><h1 class="h1 art">${esc(L.subject)}</h1>
    <p class="mute">わからない単語を押すと意味が出ます。単語帳に足せます</p>
    <article class="article">${L.parts.map((p) => `<p>${tap(p)}</p>`).join('')}</article>
    <p><a class="lnk" href="#/e">‹ 英語へ</a></p></div>`;
  $('.article').addEventListener('click', (e) => {
    const w = e.target.closest('.w'); if (!w) return;
    wordPop(w.textContent, sentenceOf(w), L.subject, async (x) => { await S.addWord(box, x); KNOWN.add(x.word.toLowerCase()); document.querySelectorAll('.article .w').forEach((s) => s.classList.toggle('saved', knownForm(s.textContent))); });
  });
}
function sentenceOf(el) {   // 押した単語のまわりの1文（例文として残す）
  const p = el.closest('.pline'), text = p.textContent;
  let idx = 0; for (const n of p.childNodes) { if (n === el || n.contains?.(el)) break; idx += n.textContent.length; }
  const st = Math.max(text.lastIndexOf('. ', idx), text.lastIndexOf('? ', idx), text.lastIndexOf('! ', idx));
  const ends = ['. ', '? ', '! '].map((s) => text.indexOf(s, idx)).filter((x) => x >= 0);
  return text.slice(st < 0 ? 0 : st + 2, ends.length ? Math.min(...ends) + 1 : text.length).trim().slice(0, 300);
}
async function wordPop(word, sent, from, add) {   // 辞書（EJDict・CC0）を引いて、意味を直して足す
  document.querySelector('.pop')?.remove();
  const pop = document.createElement('div'); pop.className = 'pop';
  pop.innerHTML = `<div class="popin"><div class="wt"><b>${esc(word)}</b><span class="grow1"></span><button class="b" data-x>×</button></div><p class="mute">辞書を引いています…</p></div>`;
  document.body.append(pop);
  pop.addEventListener('click', (e) => { if (e.target === pop || e.target.closest('[data-x]')) pop.remove(); });
  const r = await import('./dict.js?v=23').then((m) => m.lookup(word)).catch(() => null);
  const base = r ? r.word : word.toLowerCase(), has = KNOWN.has(base);
  pop.querySelector('.popin').innerHTML = `<div class="wt"><b>${esc(base)}</b>${base !== word.toLowerCase() ? `<small class="mute">（${esc(word)}）</small>` : ''}<span class="grow1"></span><button class="b" data-x>×</button></div>
    ${r ? `<ol class="senses">${r.senses.slice(0, 6).map((s) => `<li>${esc(s)}</li>`).join('')}</ol>` : '<p class="mute">この辞書には載っていませんでした</p>'}
    ${sent ? `<p class="ex">${esc(sent)}</p>` : ''}
    <input id="pmean" value="${esc(r ? r.senses.slice(0, 2).join(' / ') : '')}" placeholder="意味を自分で書く">
    <div class="edf"><a class="lnk" href="https://ejje.weblio.jp/content/${encodeURIComponent(base)}" target="_blank" rel="noopener">Weblio ↗</a><span class="grow1"></span>${has ? '<span class="tag">単語帳にある</span>' : '<button class="b y" data-add>単語帳に足す</button>'}</div>`;
  pop.querySelector('[data-add]')?.addEventListener('click', async (e) => { e.target.disabled = true; await add({ word: base, mean: $('#pmean').value.trim(), sent, from }); pop.remove(); });
}

// ---------- 基準（マス） ----------
async function standard(id, focus) {
  await ensureHome();
  const d = await D.standard(id), s = d.std, rb = s.rulebook;
  const vers = await D.versions(rb, s.code);
  const req = d.rows.filter((r) => r.kind === 'req'), intro = d.rows.filter((r) => r.kind !== 'req');
  app.innerHTML = `${top(esc(stdName(s)))}<div class="wrap">
    <h1 class="h1" style="--c:${col(rb)}">${dot(rb)}${esc(stdName(s))}<span class="nm">${esc(s.name)}</span></h1>
    <div class="meta">${s.version_label ? `<span>${esc(s.version_label)}</span>` : ''}${s.pdf_url ? `<a class="lnk" href="${esc(s.pdf_url)}" target="_blank" rel="noopener">原文PDF ↗</a>` : ''}
      ${vers.length > 1 ? vers.filter((v) => v.id !== id).map((v) => `<a class="lnk" href="#/m/${id}/cmp/${v.id}">${esc(v.version_label || '別の版')}と比べる</a>`).join('') : ''}</div>
    ${s.effective_note ? `<details class="eff"><summary>▸ 適用</summary><p>${esc(s.effective_note)}</p></details>` : ''}
    ${ratio(d.rows)}<div class="cols"><div class="main">
      ${req.length ? `<div class="grp">${req.map((r) => rowHtml(r, rb)).join('')}</div>` : '<p class="mute">項はまだ入っていません（骨組み）</p>'}
      ${intro.length ? `<details class="kids"><summary>▸ 範囲・目的・定義・適用（${intro.length}）</summary><div class="grp">${intro.map((r) => rowHtml(r, rb)).join('')}</div></details>` : ''}
    </div><aside>
      <div class="pnl"><h4>場面</h4>${d.scenes.map((x) => `<a class="chip" href="#/s/${x.id}">${esc(x.name)}</a>`).join('') || '<p class="mute">—</p>'}</div>
      <div class="pnl"><h4>疑問</h4>${d.qs.map(qRow).join('') || '<p class="mute">—</p>'}</div>
    </aside></div></div>`;
  document.querySelectorAll('.row').forEach((x) => (x.dataset.rb = rb));
  rowActions(d.rows, () => { $('.ratio').outerHTML = ratio(d.rows); });
  if (focus) { const el = document.querySelector(`.row[data-pid="${focus}"]`); if (el) { el.closest('details')?.setAttribute('open', ''); el.scrollIntoView({ block: 'center' }); ON.open(el.querySelector('.rh')).then(() => el.querySelector('[data-a=orig]')?.click()); } }
}

async function compare(id, other) {
  await ensureHome();
  const [a, b, A, B] = await Promise.all([D.standard(id), D.standard(other), D.rowsOf(id), D.rowsOf(other)]);
  const lb = [...new Set([...A, ...B].filter((r) => r.kind === 'req').map((r) => r.label))];
  const ma = new Map(A.map((r) => [r.label, r])), mb = new Map(B.map((r) => [r.label, r]));
  app.innerHTML = `${top('版を比べる')}<div class="wrap"><h1 class="h1">${esc(stdName(a.std))}<small>${esc(b.std.version_label || '')} ⇄ ${esc(a.std.version_label || '')}</small></h1>
    <div class="cmp">${lb.map((l) => { const x = mb.get(l), y = ma.get(l), same = x && y && x.body === y.body; return `<div class="cr${same ? ' same' : ''}"><b>${esc(lab(l))}${same ? '' : ' <em>変わった</em>'}</b><div>${esc(x?.body || '（なし）')}</div><div>${esc(y?.body || '（なし）')}</div></div>`; }).join('')}</div></div>`;
}

// ---------- 疑問カード ----------
async function card(id) {
  await ensureHome();
  const d = await D.question(id), qq = d.q;
  const one = (l) => {
    const s = l.std;
    return `<div class="lk${l.manual ? ' man' : ''}">${dot(s?.rulebook, l.manual)}<div class="lt"><b>${l.manual ? '法人マニュアル' : esc(stdName(s))} ${l.para ? esc(lab(l.para.label, s?.rulebook)) : ''}</b><span>${esc((l.what || '').replace(/^(財表|J-SOX|一体)：/, ''))}</span>
      ${l.para ? `<button class="lnk bare" data-a="lorig" data-pid="${l.para.id}">▸ 原文</button><a class="lnk" href="#/m/${l.para.standard_id}/${l.para.id}">マス ›</a>` : s ? `<a class="lnk" href="#/m/${s.id}">マス ›</a>` : ''}
      <div class="orig" hidden></div></div><button class="x" data-a="unlink" data-id="${l.id}" title="外す">×</button></div>`;
  };
  const sides = [...new Set(d.links.filter((l) => !l.manual && l.std).map((l) => l.std.rulebook))];
  const links = sides.length >= 2
    ? `<div class="cmpq">${sides.map((rb) => `<div class="side" style="--c:${col(rb)}"><h5>${dot(rb)}${rb === 'kanki' ? '財表監査（監基報）' : esc(RB[rb]?.name || rb)}</h5>${d.links.filter((l) => !l.manual && l.std?.rulebook === rb).map(one).join('')}</div>`).join('')}</div>${d.links.filter((l) => l.manual).map(one).join('')}`
    : d.links.map(one).join('');
  app.innerHTML = `${top(sides.length >= 2 ? '比べる' : '疑問')}<div class="wrap${sides.length >= 2 ? '' : ' narrow'}">
    <textarea class="qbody" id="qb" rows="1">${esc(qq.body)}</textarea>
    <div class="ans"><h4>自分仕様の答え</h4><textarea id="qa" rows="2" placeholder="わかったことを、自分のことばで">${esc(qq.answer || '')}</textarea></div>
    <h4 class="sub">見るところ</h4><div class="links">${links || '<p class="mute">まだありません</p>'}</div>
    <details class="addl"><summary>＋ 見るところを足す</summary>
      <div class="frm"><select id="ls"><option value="">基準を選ぶ</option><option value="manual">法人マニュアル</option></select>
      <input id="ll" placeholder="項（例：7、A12）"><input id="lw" placeholder="何が書いてあるか（1行）"><button class="b y" data-a="link">足す</button><p class="err" id="lerr"></p></div></details>
    <div class="cnt-box"><div class="big">×${qq.count || 1}</div><div><button class="b y" data-a="again">また出会った</button>
      <input id="memo" placeholder="ひとことメモ（会社名は書かない）"></div></div>
    <div class="dates">${d.enc.map((e) => `<span class="chip" title="${esc(e.memo || '')}">${md(e.at)}${e.memo ? ' ・' : ''}</span>`).join('')}</div>
    ${d.enc.some((e) => e.memo) ? `<ul class="memos">${d.enc.filter((e) => e.memo).map((e) => `<li><small>${md(e.at)}</small> ${esc(e.memo)}</li>`).join('')}</ul>` : ''}
    <div class="meta">場面：<select id="qs"><option value="">—</option>${HOME.scenes.map((s) => `<option value="${s.id}"${s.id === qq.scene_id ? ' selected' : ''}>${esc(s.name)}</option>`).join('')}</select></div>
  </div>`;
  for (const t of ['#qb', '#qa']) { const ta = $(t); grow(ta); ta.addEventListener('input', () => grow(ta)); }
  const save = (f) => D.saveQuestion(id, f).then(() => { HOME = null; });
  $('#qb').addEventListener('change', (e) => e.target.value.trim() && save({ body: e.target.value.trim() }));
  $('#qa').addEventListener('change', (e) => save({ answer: e.target.value.trim() || null }));
  $('#qs').addEventListener('change', (e) => save({ scene_id: e.target.value || null }));
  $('.addl').addEventListener('toggle', async () => {
    if ($('#ls').options.length > 2) return;
    const all = await D.standardsAll();
    $('#ls').insertAdjacentHTML('beforeend', all.map((s) => `<option value="${s.id}">${esc(stdName(s))} ${esc(s.name.slice(0, 18))}</option>`).join(''));
  }, { once: true });
  ON.again = async (el) => { el.disabled = true; await D.again(qq, $('#memo').value.trim()); HOME = null; card(id); };
  ON.lorig = async (el) => {
    const o = el.closest('.lt').querySelector('.orig');
    if (!o.dataset.done) { o.textContent = (await D.para(el.dataset.pid)).body; o.dataset.done = 1; }
    o.hidden = !o.hidden; el.textContent = o.hidden ? '▸ 原文' : '▾ 原文をたたむ';
  };
  ON.unlink = async (el) => { await D.removeLink(el.dataset.id); card(id); };
  ON.link = async () => {
    const sv = $('#ls').value, l = normLabel($('#ll').value), what = $('#lw').value.trim();
    if (!sv) return ($('#lerr').textContent = '基準を選んでください');
    if (sv === 'manual') { if (!what) return ($('#lerr').textContent = '何を見るか書いてください'); await D.addLink(id, { manual: true, what, sort: d.links.length }); return card(id); }
    let pid = null;
    if (l) { const p = await D.findPara(sv, l); if (!p) return ($('#lerr').textContent = `${lab(l)}が見つかりません`); pid = p.id; }
    await D.addLink(id, pid ? { paragraph_id: pid, what, sort: d.links.length } : { standard_id: sv, what, sort: d.links.length });
    HOME = null; card(id);
  };
}

function newQ(sceneId) {
  return ensureHome().then(() => {
    app.innerHTML = `${top('疑問を書く')}<div class="wrap narrow">
      <textarea class="qbody" id="qb" rows="2" placeholder="何がわからなかった？"></textarea>
      <div class="ans"><h4>自分仕様の答え（あとでいい）</h4><textarea id="qa" rows="2"></textarea></div>
      <div class="meta">場面：<select id="qs"><option value="">—</option>${HOME.scenes.map((s) => `<option value="${s.id}"${s.id === sceneId ? ' selected' : ''}>${esc(s.name)}</option>`).join('')}</select></div>
      <button class="b y wide" data-a="make">残す</button></div>`;
    $('#qb').focus();
    ON.make = async (el) => {
      const b = $('#qb').value.trim(); if (!b) return $('#qb').focus();
      el.disabled = true;
      const r = await D.newQuestion(b, $('#qa').value.trim(), $('#qs').value);
      HOME = null; location.replace(`#/q/${r.id}`);
    };
  });
}

// ---------- 設定 ----------
async function settings() {
  await loadHome();
  app.innerHTML = `${top('設定')}<div class="wrap narrow">
    <h4 class="sub">ルールブックの色</h4>${HOME.rulebooks.map((r) => `<label class="crow"><input type="color" value="${esc(r.color)}" data-k="${r.key}">${esc(r.name)}</label>`).join('')}
    <h4 class="sub">ほか</h4><a class="lnk" href="old.html">しまったもの（前のユリ）</a>
    ${demo ? '' : `<h4 class="sub">パスワードを変える</h4><p class="mute">自分で決めたパスワードにします。スマホなど、ほかの端末で入るときに使います。</p>
    <form id="pwf" class="ed"><input type="password" name="a" placeholder="新しいパスワード（8文字以上）" autocomplete="new-password" minlength="8" required><input type="password" name="b" placeholder="もう一度" autocomplete="new-password" required><div class="edf"><span class="mute" id="pwmsg"></span><span class="grow1"></span><button class="b y">変える</button></div></form>
    <p><button class="b ghost" data-a="out">ログアウト</button></p>`}</div>`;
  document.querySelectorAll('input[type=color]').forEach((i) => i.addEventListener('change', async () => { await D.setColor(i.dataset.k, i.value); HOME = null; }));
  ON.out = () => { auth.signOut(); gate(); };
  $('#pwf')?.addEventListener('submit', async (e) => {
    e.preventDefault(); const f = new FormData(e.target), a = String(f.get('a')), b = String(f.get('b'));
    if (a !== b) return ($('#pwmsg').textContent = '2回が違います');
    try { await auth.setPassword(a); e.target.reset(); $('#pwmsg').textContent = '変えました。Claude Code にも「パスワードを変えた」と伝えてください'; }
    catch (x) { $('#pwmsg').textContent = x.message; }
  });

}

// ---------- ログイン ----------
function gate() {
  app.innerHTML = `<div class="gate"><div class="logo big" lang="ko">유리</div>
    <form id="lf"><input type="email" id="em" autocomplete="username" placeholder="メールアドレス" required>
    <input type="password" id="pw" autocomplete="current-password" placeholder="パスワード" required><button class="b y wide">入る</button><p class="err" id="ge"></p></form></div>`;
  $('#lf').addEventListener('submit', async (e) => {
    e.preventDefault();
    try { await auth.signIn($('#em').value.trim(), $('#pw').value); route(); } catch (x) { $('#ge').textContent = x.message; }
  });
}

document.addEventListener('click', (e) => {
  const el = e.target.closest('[data-a]');
  if (el && ON[el.dataset.a]) { e.preventDefault(); ON[el.dataset.a](el, e); }
});
addEventListener('hashchange', () => { route(); scrollTo(0, 0); });

(async () => {
  if (demo) { D = await demoStore(); document.body.classList.add('demo'); }
  if (!demo && !auth.signedIn()) return gate();
  route();
  if ('serviceWorker' in navigator && !demo) navigator.serviceWorker.register('./sw.js').catch(() => {});
})();
