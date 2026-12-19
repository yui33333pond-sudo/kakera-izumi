// 유리：監査の基準を「場面・疑問・地図」から引く。わかったところが灯る
// 起動を軽くするため、このファイルと api.js / data.js だけで動く（大きなライブラリは読まない）
import { auth } from './api.js?v=44';
import { live, demoStore } from './data.js?v=44';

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
const lab = (l, rb) => (rb === 'kaiji' || rb === 'zei' || (rb === 'gakko' && /^\d/.test(l)) ? art(l) : /^\d/.test(l) ? `第${l}項` : /^F?A/.test(l) ? `${l}項` : l);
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
  ON = {}; app.oninput = null;
  try {
    if (!a) await hub();
    else if (a === 'w') await home();
    else if (a === 'l') await learn();
    else if (a === 'k') await kaiji();
    else if (a === 't') await stagePage(b);
    else if (a === 'a') await acctPage(b);
    else if (a === 'i') await itemPage(b);
    else if (a === 'p') await (b ? topicPage(b) : topics());
    else if (a === 'n') await kijun();
    else if (a === 's') await scene(b);
    else if (a === 'q') await (b === 'new' ? newQ(c) : card(b));
    else if (a === 'm') await (c === 'cmp' ? compare(b, d) : standard(b, c));
    else if (a === 'set') await settings();
    else if (a === 'd') await diaryPage();
    else if (a === 'b') await (b === 'take' ? takePage() : b ? bookPage(b) : booksPage());
    else if (a === 'e') await (b === 'l' ? letterPage(c) : b === 'w' ? wordBook() : englishPage());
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
const UP = { t: ['#/w', '仕事'], a: ['#/w', '仕事'], i: ['#/w', '仕事'], p: ['#/w', '仕事'], n: ['#/w', '仕事'], k: ['#/p', 'トピック'], s: ['#/w', '仕事'], q: ['#/w', '仕事'], m: ['#/w', '仕事'], b: ['#/l', '学び'] };
const top = (title = '') => { const u = UP[(location.hash.split('/')[1] || '')]; return `<header class="bar"><a href="#/" class="logo" lang="ko">유리</a><span class="ttl">${u ? `<a class="up" href="${u[0]}">${u[1]}</a> › ` : ''}${title}</span><a href="#/set" class="ic" title="設定">⋯</a></header>`; };
const dot = (rb, manual) => `<i class="sq${manual ? ' dash' : ''}" style="--c:${manual ? '138,138,163' : col(rb)}"></i>`;

// ---------- 勉強したくなる仕組み：今日の1問・時期の予告・学びの地図・積み上げカレンダー ----------
// 記録は kv 'quiz'（1問ごとの次に出す日）、'days'（日ごとにやったこと）、'season'（決算月）
const today = () => localDay(new Date().toISOString());
const addDays = (d, n) => { const x = new Date(d + 'T00:00:00'); x.setDate(x.getDate() + n); return localDay(x.toISOString()); };
let QZ = null, DAYS = null, SEASON = null;
const loadGrow = async () => {
  const S = await shelfApi();
  if (!QZ) [QZ, DAYS, SEASON] = await Promise.all(['quiz', 'days', 'season'].map((k) => S.kvGet(k).catch(() => null)));
  QZ ||= {}; DAYS ||= {}; SEASON ||= { m: [3] };
};
const mark = async (k) => { await loadGrow(); const d = today(); (DAYS[d] ||= {})[k] = (DAYS[d][k] || 0) + 1; (await shelfApi()).kvSet('days', DAYS).catch(() => {}); };
const STEP = [3, 7, 21, 60, 180];   // わかった → 次に出すまでの日数（だんだん空く）
// 問題：トピックのQ&A＋作業（何をする？）
const quizPool = async () => {
  await tpLoad();
  const ps = TP.pages.flatMap((p) => (p.qa || []).map((x, j) => ({ k: `p:${p.key}:${j}`, q: x.q, a: x.a, refs: x.refs || [], go: `#/p/${p.key}`, from: p.name, c: p.c })));
  const ws = WK.items.filter((i) => i.what).map((i) => ({ k: 'w:' + i.id, q: `「${i.name}」では何をする？`, a: i.what, refs: (i.refs || []).slice(0, 3), go: '#/i/' + i.id, from: nm(WK.stages, i.stage), c: LC[i.lens], it: i }));
  return [...ps, ...ws];
};
// 今日出す1問：期限が来たもの → 時期に合う新しいもの → ほかの新しいもの（日付で決めるので1日同じ問題）
const pickQ = (pool, skip = []) => {
  const t = today(), seed = [...t].reduce((a, c) => a * 31 + c.charCodeAt(0), 7) >>> 0;
  const due = pool.filter((x) => QZ[x.k]?.due && QZ[x.k].due <= t && !skip.includes(x.k)).sort((a, b) => QZ[a.k].due.localeCompare(QZ[b.k].due));
  if (due.length) return due[0];
  const fresh = pool.filter((x) => !QZ[x.k] && !skip.includes(x.k));
  const ph = phases()[0], inPh = ph ? fresh.filter((x) => x.it && ph.pick(x.it)) : [];
  const xs = inPh.length ? inPh : fresh;
  return xs.length ? xs[seed % xs.length] : null;
};
const qState = (k) => { const s = QZ[k]; return !s ? '' : s.s >= 2 ? '覚えてきた' : s.s === 1 ? 'あと少し' : 'あやしい'; };
async function quizCard(box, skip = []) {
  await loadGrow(); const pool = await quizPool();
  const x = pickQ(pool, skip), t = today();
  const dueN = pool.filter((p) => QZ[p.k]?.due && QZ[p.k].due <= t).length, doneT = DAYS[t]?.q || 0;
  if (!x) { box.innerHTML = `<div class="qz"><div class="qzh"><span>今日の1問</span></div><p class="mute">今日の分はおしまい。また明日。</p></div>`; return; }
  box.innerHTML = `<div class="qz" style="--c:${x.c || '58,184,255'}"><div class="qzh"><span>今日の1問</span><small>${esc(x.from || '')}${qState(x.k) ? '・' + qState(x.k) : QZ[x.k] ? '' : '・はじめて'}</small><span class="grow1"></span><small>${doneT ? `今日 ${doneT}問` : ''}${dueN > 1 ? `${doneT ? '・' : ''}復習 あと${dueN}` : ''}</small></div>
    <p class="qzq">${esc(x.q)}</p>
    <div class="qza" hidden><p>${esc(x.a)}</p>${x.refs.length ? refChips(x.refs) : ''}<a class="lnk" href="${x.go}">${x.it ? '作業を開く' : 'トピックを開く'} ›</a>
      <div class="qzb"><button class="b ghost" data-a="qzng">あやしい</button><button class="b y" data-a="qzok">わかった</button></div></div>
    <button class="b qzshow" data-a="qzshow">答えを見る</button></div>`;
  ON.qzshow = () => { box.querySelector('.qza').hidden = false; box.querySelector('.qzshow').remove(); };
  const ans = async (ok) => {
    const s = QZ[x.k] || { s: 0, n: 0 }, step = ok ? Math.min((QZ[x.k] ? s.s + 1 : 1), STEP.length) : 0;
    QZ[x.k] = { s: step, n: s.n + 1, due: addDays(t, ok ? STEP[step - 1] : 1), last: t };
    (await shelfApi()).kvSet('quiz', QZ).catch(() => {}); await mark('q');
    box.querySelector('.qzb').outerHTML = `<div class="qzb"><small class="mute">${ok ? `${STEP[step - 1]}日後にもう一度出します` : '明日もう一度出します'}</small><span class="grow1"></span><button class="b ghost" data-a="qznext">もう1問</button></div>`;
    calDraw();
  };
  ON.qzok = () => ans(true); ON.qzng = () => ans(false);
  ON.qznext = () => quizCard(box, [...skip, x.k]);
  if (!ON.tref) trefOn();
}
// 時期の予告：決算月から今がどの時期かを出し、その時期に見ておくと楽な作業を3つ
const PHASE = [
  [[6, 7, 8], '計画・リスク評価のころ', (i) => i.stage === 'plan' || i.stage === 'risk'],
  [[9, 10], '期中（内部統制・期中の手続）のころ', (i) => i.lens === 'i' || i.stage === 'resp'],
  [[11, 0], '期末の直前', (i) => i.stage === 'fin'],
  [[1, 2], '期末監査・報告のころ', (i) => i.stage === 'close' || i.stage === 'fin' || i.lens === 'd'],
  [[3, 4, 5], '一息つくころ（去年の⚠を見直す）', (i) => lmFor(i).some((c) => c.labels.includes('warn'))],
];
const phases = () => { const now = new Date().getMonth() + 1; return (SEASON?.m || [3]).map((m) => { const d = (now - m + 12) % 12, p = PHASE.find((x) => x[0].includes(d)); return { m, name: p[1], pick: p[2] }; }); };
const seasonHtml = () => phases().map((ph) => {
  const chg = (WK.changes || []).filter((c) => (!c.until || today() <= c.until));
  const score = (i) => (chg.some((c) => c.items?.includes(i.id)) ? 4 : 0) + (lmFor(i).some((c) => c.labels.includes('warn')) ? 3 : 0) + (i.checks?.length ? 1 : 0) - (wl(i.id).ok ? 5 : 0);
  const xs = WK.items.filter(ph.pick).sort((a, b) => score(b) - score(a)).slice(0, 3);
  if (!xs.length) return '';
  return `<div class="ssn"><div class="qzh"><span>この時期に見とくと楽</span><span class="grow1"></span><a class="lnk nw" href="#/set">決算月を変える</a></div><p class="ssp">${ph.m}月決算 → いまは${esc(ph.name)}</p>
    ${xs.map((i) => `<a class="ssi" href="#/i/${i.id}" style="--c:${LC[i.lens]}"><i class="sq" style="--c:${LC[i.lens]}"></i><b>${esc(i.name)}</b>${chg.some((c) => c.items?.includes(i.id)) ? '<em class="sst">今期の変更</em>' : ''}${lmFor(i).some((c) => c.labels.includes('warn')) ? '<em class="sst w">⚠</em>' : ''}<span>›</span></a>`).join('')}</div>`;
}).join('');
// 積み上げカレンダー：1問・英字新聞・単語・付箋・チェックをした日に色（連続日数は数えない）
let CALBOX = null, CALX = {};
const calHtml = () => {
  const W = 15, t = new Date(today() + 'T00:00:00'), end = new Date(t); end.setDate(t.getDate() + (6 - t.getDay()));
  const cnt = (d) => { const x = DAYS[d] || {}; return Object.values(x).reduce((a, b) => a + b, 0) + (CALX[d] || 0); };
  const cols = [];
  for (let w = W - 1; w >= 0; w--) { const c = []; for (let k = 6; k >= 0; k--) { const x = new Date(end); x.setDate(end.getDate() - w * 7 - k); const d = localDay(x.toISOString()), n = x > t ? -1 : cnt(d); c.push(`<i class="cd l${n < 0 ? 'x' : n === 0 ? 0 : n < 3 ? 1 : n < 6 ? 2 : 3}" title="${md(d)} ${n > 0 ? n : ''}"></i>`); } cols.push(`<span>${c.join('')}</span>`); }
  const days = Object.keys({ ...DAYS, ...CALX }).filter((d) => cnt(d) > 0 && d.slice(0, 7) === today().slice(0, 7)).length;
  return `<div class="cal"><div class="qzh"><span>積み上げ</span><small>今月 ${days}日</small><span class="grow1"></span><small class="calk">少<i class="cd l1"></i><i class="cd l2"></i><i class="cd l3"></i>多</small></div><div class="calg">${cols.join('')}</div></div>`;
};
const calDraw = () => { if (CALBOX?.isConnected) CALBOX.innerHTML = calHtml(); };
// 単語を覚えた日・付箋を書いた日も数える（記録は増やさない）
const calExtra = (words) => { CALX = {}; for (const w of words || []) if (w.ok_at) { const d = localDay(w.ok_at); CALX[d] = (CALX[d] || 0) + 1; } for (const c of LM || []) { const d = localDay(c.created_at); CALX[d] = (CALX[d] || 0) + 1; } };
// 学びの地図：作業1つ＝1マス。見た → 付箋か1問 → 覚えてきた・確認 の順に濃くなる
const mapLv = (i) => (wl(i.id).ok || QZ?.['w:' + i.id]?.s >= 2 ? 3 : lmFor(i).length || QZ?.['w:' + i.id] ? 2 : wl(i.id).n ? 1 : 0);
const mapHtml = () => `<div class="lmap"><div class="qzh"><span>学びの地図</span><small>濃いほど身についている</small><span class="grow1"></span><small class="calk">見た<i class="cd m1"></i><i class="cd m2"></i><i class="cd m3"></i>確認</small></div>
  ${WK.stages.map(([k, n]) => { const xs = WK.items.filter((i) => i.stage === k), lv = xs.map(mapLv); return `<div class="lmr"><a href="#/t/${k}"><b>${esc(n)}</b><small>${lv.filter((v) => v).length}/${xs.length}</small></a><div class="lmc">${xs.map((i, j) => `<a class="cd m${lv[j]}" href="#/i/${i.id}" title="${esc(i.name)}"></a>`).join('')}</div></div>`; }).join('')}</div>`;
// ---------- 入口：仕事・日記・学び＆雑メモ・英語 ----------
// ユリは「頭に入れるもの」だけ。日記・レシピ・Todo など暮らしのものは HOME（Artifacts）へ
async function hub() {
  const S = await shelfApi();
  const [, wr, br] = await Promise.allSettled([work(), S.words(), S.books(), loadGrow()]);
  const wk = WK, wlg = WL || {}, words = wr.value?.list || [], books = br.value || [];
  const ok = wk ? wk.items.filter((i) => wlg[i.id]?.ok).length : 0, tot = wk?.items.length || 0;
  const yet = words.filter((w) => !w.ok_at).length;
  const lastId = Object.entries(wlg).filter(([, v]) => v.last).sort((a, b) => b[1].last.localeCompare(a[1].last))[0]?.[0];
  const lastIt = wk?.items.find((i) => i.id === lastId);
  const now = new Date(), dd = `${'JAN FEB MAR APR MAY JUN JUL AUG SEP OCT NOV DEC'.split(' ')[now.getMonth()]} ${now.getDate()} · ${'SUN MON TUE WED THU FRI SAT'.split(' ')[now.getDay()]}`;
  const IC = {
    w: '<path d="M4 7h16v12H4z"/><path d="M9 7V5h6v2"/><path d="M4 12h16"/>',
    l: '<path d="M4 5h7v14H4zM13 5h7v14h-7z"/>',
    e: '<path d="M4 6h16v12H4z"/><path d="M4 7l8 6 8-6"/>',
  };
  const tile = (h, c, ic, name, foot) => `<a class="htile" href="${h}" style="--c:${c}"><svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="rgb(${c})" stroke-width="1.6" stroke-linecap="round" aria-hidden="true">${ic}</svg><span><b>${name}</b>${foot}</span></a>`;
  const sq = (n, max = 5) => `<span class="sqs">${Array.from({ length: Math.min(n, max) }, () => '<i></i>').join('')}${n > max ? `<em>+${n - max}</em>` : ''}</span>`;
  app.innerHTML = `<div class="hub">
    <div class="hh"><span class="hlogo" lang="ko">유리</span><span class="hd">${dd}</span><a href="#/set" class="ic" title="設定">⋯</a></div>
    <div class="hstat">
      <a href="#/t" class="hs" style="--c:58,184,255"><b>${ok}<small>/${tot}</small></b><span>○ 確認</span></a>
      <a href="#/e/w" class="hs" style="--c:200,139,255"><b>${yet}<small>語</small></b><span>□ まだの単語</span></a>
      <a href="#/l" class="hs" style="--c:56,224,195"><b>${books.length}<small>箱</small></b><span>▢ 学び</span></a>
    </div>
    ${lastIt ? `<a class="hcont" href="#/i/${lastIt.id}"><span>つづき</span><b>${esc(lastIt.name)}</b><em>›</em></a>` : ''}
    <div class="htiles">
      ${tile('#/w', '58,184,255', IC.w, '仕事', `<small>${bar(ok, tot)}</small>`)}
      ${tile('#/l', '56,224,195', IC.l, '学び', `<small>${books.length ? esc(books[0].title) : '研修・本'}</small>`)}
      ${tile('#/e', '200,139,255', IC.e, '英語', `<small>${sq(Math.min(yet, 99), 6)}</small>`)}
    </div>
    <a class="hcont htake" href="#/b/take" style="--c:56,224,195"><span>＋</span><b>研修から持ち帰る（一言だけ）</b><em>›</em></a>
    <div id="qz"></div>
    ${seasonHtml()}
    <div id="cal"></div>
    <p class="old"><a class="lnk" href="old.html">しまったもの（前のユリ）</a></p>
  </div>`;
  calExtra(words); CALBOX = $('#cal'); calDraw();
  await quizCard($('#qz'));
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
  const sid = (code) => (code === '学校法人会計基準' ? HOME.standards.find((x) => x.rulebook === 'gakko' && x.code === '会計基準') : HOME.standards.find((x) => x.rulebook === 'kaiji' && x.code === code))?.id;
  const chips = P.gakko ? [['gakko', '学校法人']] : [['listed', '上場している（有報を出す）'], ['consol', '子会社がある（連結）'], ['kaikan', '会計監査人がいる'], ['kokai', '公開会社'], ['gakko', '学校法人']];
  // 会社法の注記表で書かなくてよい号（計算規則98条2項）
  const omit98 = !P.kaikan ? (P.kokai ? KJ.omit98.small_public : KJ.omit98.small_private) : (P.listed ? [] : KJ.omit98.kaikan_not444);
  const docs = [
    P.listed && P.consol && { key: 'r', name: '有報・連結財務諸表', law: '連結財規' },
    P.listed && { key: 'z', name: '有報・財務諸表（単体）', law: '財規', note: P.consol && P.kaikan ? '連結を作っている会計監査人設置会社は「特例財務諸表提出会社」として、一部の注記を会社計算規則の注記で代えられます（財規127条）。連結に同じ内容があれば省略できる注記も多いので、各行の橙色の文を見てください。' : '' },
    { key: 'k', name: '会社法・個別注記表', law: '計算規則', omit: omit98, note: omit98.length ? `この会社の形では、計算規則98条2項により ${omit98.length} 項目を書かなくてよい（「省略可」の印）` : '' },
    P.listed && { key: 'm', name: P.consol ? '半期報告書・中間連結' : '半期報告書・中間個別', law: P.consol ? '連結財規' : '財規', mid: true, note: `中間（第二種中間${P.consol ? '連結' : ''}財務諸表＝一般の上場会社）で要る注記だけ。年度の注記のうち、中間でも書くものの数を「中間/年度」で出しています。銀行・保険など特定事業会社は第一種（財規・連結財規 第三編）です。` },
    P.consol && P.kaikan && { key: 'kr', name: '会社法・連結注記表', law: '計算規則', omit: KJ.omit98.renketsu, note: (P.listed ? '上場（有報提出）の大会社は連結計算書類が必須（会社法444条3項）。' : '会計監査人設置会社は連結計算書類を作ってもよい（任意）。') + '計算規則98条2項4号で、損益・税効果・持分法・関連当事者・連結配当規制は書かなくてよい。' },
  ].filter(Boolean);
  if (P.gakko) docs.splice(0, docs.length, { key: 'g', name: '学校法人・計算書類の注記', gakko: true, note: `学校法人会計基準 第40条（${KJ.gakko.version}）。学校法人の実務では、事象がなくても号ごとに「該当なし」と書くことが多い。` });
  const NONE = { always: ['いつも書く', 'ok'], drop: ['なければ項目ごと書かない', 'dr'], gaitou: ['なくても「該当事項はありません」と書く（実務）', 'ga'] };
  const noneTag = (k) => `<em class="ntag ${NONE[k][1]}">${NONE[k][0]}</em>`;
  const refHtml = (r) => `<span class="kref"><button class="kchip" data-a="korig" data-law="${r.law}" data-l="${r.label}">${esc(r.law)} ${esc(art(r.label))}</button>${r.caption ? `<small>${esc(r.caption)}</small>` : ''}</span>`;
  const rowsOf = (doc) => {
    if (doc.gakko) return KJ.gakko.items.map((x, i) => `<div class="krow"><div class="kh"><span class="kno">${i + 1}/${KJ.gakko.items.length}</span><b>${esc(x.name)}</b><span>${noneTag(x.none === 'always' ? 'always' : 'gaitou').replace('該当事項はありません', '該当なし').replace('（実務）', '（学校法人の実務）')}</span></div>
      <div class="krefs"><span class="kref"><button class="kchip" data-a="korig" data-law="学校法人会計基準" data-l="40">学校法人会計基準 第40条 第${x.no}号</button></span></div><div class="korig" hidden></div></div>`).join('');
    const has = (t) => t.refs.some((r) => r.law === doc.law && !!r.mid === !!doc.mid);
    const ts = KJ.topics.filter((t) => (doc.law === '計算規則' ? t.k98 : has(t)));
    const ord = KJ.groups.flatMap((g) => ts.filter((t) => t.group === g));
    return KJ.groups.map((g) => {
      const xs = ts.filter((t) => t.group === g);
      if (!xs.length) return '';
      return `<h4 class="kg">${esc(g)}</h4>${xs.map((t) => {
        const mine = t.refs.filter((r) => r.law === doc.law && !!r.mid === !!doc.mid);
        const om98 = doc.law === '計算規則' && (doc.omit || []).includes(t.k98);
        const notes = doc.law === '財規' && P.consol && !doc.mid ? mine.flatMap((r) => [...(r.toku && P.kaikan ? [`特例：${r.toku}で代えられる（財規127条）`] : []), ...r.omit.filter((o) => /連結/.test(o)).map((o) => '…' + o)]) : [];
        const others = t.refs.filter((r) => !mine.includes(r));
        const can = om98 || notes.length;
        const tag = om98 ? '<em class="ktag can">この会社は書かなくてよい（計算規則98条2項）</em>' : notes.length ? '<em class="ktag can">連結にあれば省略できる場合あり</em>' : '';
        return `<div class="krow${om98 ? ' dim' : ''}"><div class="kh"><span class="kno">${ord.indexOf(t) + 1}/${ord.length}</span><b>${esc(t.name)}</b><span>${esc(t.what)}</span><div class="ntags">${noneTag(t.none || 'drop')}${tag}</div>${t.none_note ? `<small class="mute">${esc(t.none_note)}</small>` : ''}</div>
          <div class="krefs">${mine.map(refHtml).join('')}</div>${notes.length ? `<ul class="komit">${[...new Set(notes)].map((n) => `<li>${esc(n)}</li>`).join('')}</ul>` : ''}
          <details class="kmore"><summary>ほかの法令・会計基準</summary><div class="krefs">${others.map(refHtml).join('')}</div>${t.std ? `<p class="kstd">${esc(t.std)}</p>` : ''}</details>
          <button class="kmemo ask" data-a="kask" data-key="${t.key}">Claude に相談</button><button class="kmemo" data-a="kmemo" data-key="k:${t.key}">✎ メモ${nCount('k:' + t.key) ? ' ' + nCount('k:' + t.key) : ''}</button><div class="notes" data-key="k:${t.key}" hidden></div>
          <div class="korig" hidden></div></div>`;
      }).join('')}`;
    }).join('');
  };
  const cnt = (law, mid) => KJ.topics.filter((t) => t.refs.some((r) => r.law === law && !!r.mid === !!mid)).length;
  const count = (doc) => (doc.gakko ? KJ.gakko.items.length : doc.law === '計算規則' ? KJ.topics.filter((t) => t.k98 && !(doc.omit || []).includes(t.k98)).length : doc.mid ? `${cnt(doc.law, true)}/${cnt(doc.law)}` : cnt(doc.law));
  const midOff = (doc) => (doc.mid ? `<details class="kmore"><summary>中間では書かない注記（${cnt(doc.law) - cnt(doc.law, true)}）</summary><p class="mute small">${KJ.topics.filter((t) => t.refs.some((r) => r.law === doc.law && !r.mid) && !t.refs.some((r) => r.law === doc.law && r.mid)).map((t) => esc(t.name)).join('、')}</p></details>` : '');
  app.innerHTML = `${top('開示（注記）')}<div class="wrap narrow kaiji">
    <div class="prof">${chips.map(([k, n]) => `<button class="pchip${P[k] ? ' on' : ''}" data-a="prof" data-k="${k}">${P[k] ? '✓ ' : ''}${n}</button>`).join('')}</div>
    <p class="mute small">選んだ会社の形で要る注記を、全部出しています。実際に書くのは該当する取引がある場合で、重要性が乏しいものは省略できます。条文は ${esc(KJ.laws['財規'].version)}（財規・連結財規）／${esc(KJ.laws['計算規則'].version)}（計算規則）の版。</p>
    <div class="ktabs">${docs.map((d, i) => `<button class="ktab${i ? '' : ' on'}" data-a="ktab" data-i="${i}">${esc(d.name)}<small>${count(d)}</small></button>`).join('')}</div>
    ${docs.map((d, i) => `<section class="kdoc" data-i="${i}"${i ? ' hidden' : ''}>${d.note ? `<p class="knote">${esc(d.note)}</p>` : ''}${rowsOf(d)}${midOff(d)}</section>`).join('')}
  </div>`;
  noteActions((box) => { const b = box.previousElementSibling, n = nCount(box.dataset.key); if (b?.classList.contains('kmemo')) b.textContent = '✎ メモ' + (n ? ' ' + n : ''); });
  ON.kask = (el) => {
    const t = KJ.topics.find((x) => x.key === el.dataset.key);
    const t0 = askText(`開示の注記：${t.name}`, [t.what, `根拠：${t.refs.map((r) => r.law + ' ' + art(r.label)).join('、')}`, t.std ? `会計基準：${t.std}` : ''].filter(Boolean), [], NT['k:' + t.key]);
    const done = (c) => { if (c) el.textContent = 'コピーしました'; if (!el.nextElementSibling?.classList.contains('openc')) el.insertAdjacentHTML('afterend', '<a class="lnk openc" href="https://claude.ai/new" target="_blank" rel="noopener">Claude を開く ↗</a>'); };
    copyOr(t0, done);
  };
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
let WK = null, WL = null, LM = null;
const LC = { a: '58,184,255', i: '200,139,255', d: '255,79,163' };
const OKC = '56,224,195';
async function work() {
  WK ||= await fetch('data/work.json').then((r) => r.json());
  WL ||= (await D.workLog()) || {};
  await loadNotes();
  LM ||= await shelfApi().then((S) => S.linked()).catch(() => []);
}
// 学びの付箋で、この作業（または科目）につないだもの
const lmFor = (it) => (LM || []).filter((c) => !c.labels.includes('old')).filter((c) => c.labels.includes('w:' + it.id) || (it.acct !== 'all' && c.labels.includes('a:' + it.acct) && !c.labels.some((l) => l.startsWith('w:') && l !== 'w:' + it.id)));
// 今期の変更点（data/work.json の changes。期限を過ぎたら出ない）
const chgFor = (pred) => (WK.changes || []).filter((c) => (!c.until || new Date().toISOString().slice(0, 10) <= c.until) && pred(c));
const chgHtml = (c) => `<div class="chg"><b class="wtag">今期の変更点</b><h3>${esc(c.title)}</h3><ul>${c.body.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>${c.refs?.length ? refChips(c.refs) : ''}${c.note ? `<small class="mute">${esc(c.note)}</small>` : ''}</div>`;
// 調書チェック（年度ごとにこの端末へ記録）
const FY = () => { const d = new Date(); return d.getMonth() >= 3 ? d.getFullYear() : d.getFullYear() - 1; };
const CK = JSON.parse(localStorage.getItem('yuri-chk') || '{}');
const ckHtml = (it) => it.checks?.length ? `<h2>調書を作るときのチェック <span class="mute">${FY()}年度</span></h2><div class="cks">${it.checks.map((x, j) => { const k = `${FY()}:${it.id}:${j}`; return `<button class="ck${CK[k] ? ' on' : ''}" data-a="ck" data-k="${k}"><i>${CK[k] ? '✓' : ''}</i><span>${esc(x)}</span></button>`; }).join('')}</div>` : '';
const ckOn = () => { ON.ck = (el) => { const k = el.dataset.k; CK[k] = !CK[k]; if (!CK[k]) delete CK[k]; localStorage.setItem('yuri-chk', JSON.stringify(CK)); if (CK[k]) mark('c'); el.classList.toggle('on'); el.querySelector('i').textContent = CK[k] ? '✓' : ''; }; };
// 付箋の文から、つなぐ作業の候補を探す（作業名・説明・変更点のことば）
const suggestItems = (text) => {
  const t = text.replace(/\s/g, ''); if (t.length < 2) return [];
  const sc = new Map(), add = (id, n) => sc.set(id, (sc.get(id) || 0) + n);
  for (const c of WK.changes || []) if (c.keys.some((k) => t.includes(k))) c.items.forEach((id, i) => add(id, 10 - i));
  const words = [...new Set(t.match(/[\u30A0-\u30FF\u4E00-\u9FFFー]{2,}/g) || [])].filter((w) => w.length >= 2);
  for (const it of WK.items) {
    const hay = it.name + it.what;
    for (const w of words) if (hay.includes(w)) add(it.id, w.length >= 4 ? 3 : 1);
    if (t.includes(it.name)) add(it.id, 8);
  }
  return [...sc].filter(([, n]) => n >= 3).sort((a, b) => b[1] - a[1]).slice(0, 4).map(([id]) => WK.items.find((x) => x.id === id));
};
// 1年たった付箋は「まだ使う？」を聞く。まだ使う＝keep:日付、もう使わない＝old（消さずに学びの箱に残る）
const lmAge = (c) => { const k = c.labels.find((l) => l.startsWith('keep:')); return (Date.now() - new Date(k ? k.slice(5) : c.created_at)) / 864e5; };
const lmHtml = (c) => `<div class="lmw"><a class="lm${c.labels.includes('warn') ? ' warn' : ''}${lmAge(c) > 365 ? ' aged' : ''}" href="#/b/${c.box_id}">${c.labels.includes('warn') ? '<b class="wtag">⚠ ちゅうい</b>' : ''}${prose(c.body)}<small>${esc(c.box?.title || '')}${c.box?.start ? '・' + esc(c.box.start.replace(/-/g, '/')) : ''}</small></a>${lmAge(c) > 365 ? `<div class="lmq"><span>1年以上前のメモ。まだ使う？</span><button class="b ghost" data-a="lkeep" data-id="${c.id}">まだ使う</button><button class="b ghost" data-a="lold" data-id="${c.id}">もう使わない</button></div>` : ''}</div>`;
const lmOn = (redraw) => {
  const upd = async (id, f) => { const c = LM.find((x) => x.id === id), S = await shelfApi(); c.labels = f(c.labels.filter((l) => !l.startsWith('keep:') && l !== 'old')); await S.editSticky(id, c.body, c.labels); redraw(); };
  ON.lkeep = (el) => upd(el.dataset.id, (L) => [...L, 'keep:' + new Date().toISOString().slice(0, 10)]);
  ON.lold = (el) => upd(el.dataset.id, (L) => [...L, 'old']);
};
const nm = (arr, k) => (arr.find((x) => x[0] === k) || [])[1] || '';
const wl = (id) => WL[id] || {};
const saveWL = () => D.saveWorkLog(WL).catch(() => {});
const vw = (n = 0) => `<span class="vw" title="見た回数">${[0, 1, 2, 3, 4].map((i) => `<i${i < n ? ' class="on"' : ''}></i>`).join('')}${n > 5 ? `<b>${n}</b>` : ''}</span>`;
const bar = (a, b) => `<span class="lb"><i style="width:${b ? Math.round((a / b) * 100) : 0}%"></i></span><span class="u">${a}/${b}</span>`;
const itemRow = (it, sub) => {
  const w = wl(it.id);
  return `<a class="wi${w.ok ? ' ok' : ''}" href="#/i/${it.id}" style="--c:${LC[it.lens]}"><span class="wln">${nm(WK.lens, it.lens)}</span><span class="wn">${esc(it.name)}${sub ? `<small>${esc(sub)}</small>` : ''}</span>${lmFor(it).some((c) => c.labels.includes('warn')) ? '<span class="wwarn">⚠</span>' : ''}${nCount(it.id) ? `<span class="nc">✎${nCount(it.id)}</span>` : ''}${vw(w.n)}<span class="ck">${w.ok ? '✓' : '○'}</span></a>`;
};
const refName = (r) => (r.rb === 'kanki' ? `監基報${r.code}` : r.rb === 'jsox' ? `J-SOX ${r.code}` : r.rb === 'gakko' ? (r.code === '会計基準' ? '学校法人会計基準' : r.code === '助成法' ? '私立学校振興助成法' : /^(実務指針|研究報告|委員会報告|問答集|実務問答集)/.test(r.code) ? `JICPA ${r.code.replace('(非営利)', '（非営利法人委員会）')}` : r.code) : r.rb === 'hosho' && /^\d/.test(r.code) ? `保証業務実務指針${r.code}` : r.code);
const refLab = (r) => `${refName(r)} ${r.rb === 'kaiji' || r.rb === 'zei' || (r.rb === 'gakko' && /^\d/.test(r.l)) ? art(r.l) : r.rb === 'kanki' || r.rb === 'hosho' ? lab(r.l) : r.l}`;
const sidOf = (r) => HOME.standards.find((x) => x.rulebook === r.rb && x.code === r.code)?.id;

// Claude に相談：中身をまとめてコピー → Claude で貼る（アプリからは AI を呼ばない）
const askText = (title, lines, bodies, notes) => [
  '監査の勉強をしています。次のテーマについて壁打ちに付き合ってください（会社の機密は書きません）。', '',
  `【テーマ】${title}`, ...lines, '',
  ...(bodies.length ? ['【根拠の原文】', ...bodies, ''] : []),
  ...((notes || []).length ? ['【今の自分のメモ】', ...notes.map((n) => (n.q ? `Q. ${n.q}\n${n.b}` : n.b)), ''] : []),
  '【聞きたいこと】', '（ここに書く）', '',
  '話が終わったら、ユリのメモに貼れるように「要約」「気づき」「Q&A」の形で短くまとめてください。根拠の項番号・条番号も書いてください。'].join('\n');
function copyOr(t, ok) {   // コピーできない端末では、全選択された箱を出す
  const fb = () => { document.querySelector('.cpbox')?.remove(); document.body.insertAdjacentHTML('beforeend', `<div class="cpbox"><p>長押し（⌘C）でコピーしてください</p><textarea readonly>${esc(t)}</textarea><button class="b" onclick="this.parentNode.remove()">閉じる</button></div>`); const a = document.querySelector('.cpbox textarea'); a.focus(); a.select(); ok(false); };
  try { navigator.clipboard.writeText(t).then(() => ok(true), fb); } catch { fb(); }
}
function copyAsk(t) { copyOr(t, (c) => { $('#askmsg').textContent = c ? 'コピーしました。Claude に貼ってください' : ''; $('#openc').hidden = false; }); }
async function home() {
  await loadHome(); await work(); await loadGrow();
  const d = HOME;
  const rev = d.revs.map((r) => `<div class="notice" data-id="${r.id}">
      <b>${esc(RB[r.rulebook]?.name || '')}${esc(r.code)}の改正が出ました</b>
      <span>${r.published_on ? ymd(r.published_on) + '公表' : ''}${r.effective_note ? '・' + esc(r.effective_note) : ''}</span>
      ${r.state === 'new' ? `<span class="q">入れていい？</span><button class="b y" data-a="take" data-id="${r.id}">入れる</button>${r.compare_url ? `<a class="lnk" href="${esc(r.compare_url)}" target="_blank" rel="noopener">${/e-gov/.test(r.compare_url) ? '条文 ↗' : /publication|mext/.test(r.compare_url) ? '一覧 ↗' : '新旧対照表 ↗'}</a>` : ''}`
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
      ${mapHtml()}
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
    const row = ([a, n]) => {
      const ys = WK.items.filter((x) => x.acct === a), ok = ys.filter((y) => wl(y.id).ok).length;
      const lens = WK.lens.map(([l]) => `<i style="--c:${LC[l]}" class="${ys.some((y) => y.lens === l) ? 'on' : ''}"></i>`).join('');
      const warn = (LM || []).some((c) => !c.labels.includes('old') && c.labels.includes('warn') && c.labels.includes('a:' + a));
      return `<a class="arow" href="#/a/${a}"><span class="wn">${n}</span>${warn ? '<span class="wwarn">⚠</span>' : ''}<span class="ld">${lens}</span>${bar(ok, ys.length)}<em>›</em></a>`;
    };
    const AG = WK.agroups || [['X', '']];
    app.innerHTML = `${top('科目で見る')}<div class="wrap narrow">${AG.map(([g, gn]) => `<h3 class="wg"><b>${g === 'P' ? 'PL' : g === 'C' ? 'CF' : g === 'X' ? '—' : 'BS'}</b> ${gn}</h3><div class="alist">${WK.accts.filter(([a]) => (WK.agroup?.[a] || 'X') === g).map(row).join('')}</div>`).join('')}</div>`;
    return;
  }
  const ys = WK.items.filter((x) => x.acct === k), lms = (LM || []).filter((c) => !c.labels.includes('old') && c.labels.includes('a:' + k)).sort((a, b) => b.labels.includes('warn') - a.labels.includes('warn'));
  app.innerHTML = `${top(`<a class="up" href="#/a">科目で見る</a> › ${esc(nm(WK.accts, k))}`)}<div class="wrap narrow"><h1 class="h1">${esc(nm(WK.accts, k))}</h1>${chgFor((c) => c.items.some((id) => WK.items.find((x) => x.id === id)?.acct === k)).map(chgHtml).join('')}${lms.length ? `<h2>研修・本から</h2>${lms.map(lmHtml).join('')}` : ''}${legend()}
    ${WK.stages.map(([s, n], i) => { const zs = ys.filter((y) => y.stage === s); return zs.length ? `<h3 class="wg"><b>${i + 1}</b> ${n}</h3>${zs.map((z) => itemRow(z)).join('')}` : ''; }).join('')}</div>`;
  trefOn(); lmOn(() => acctPage(k));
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
    ${chgFor((c) => c.items.includes(it.id)).map(chgHtml).join('')}
    ${lmFor(it).filter((c) => c.labels.includes('warn')).map(lmHtml).join('')}
    <div class="ist"><button class="okb${w.ok ? ' on' : ''}" data-a="wok">${w.ok ? '✓ 確認した' : '○ 確認する'}</button><span>${vw(w.n)}<small>${w.n || 0}回目</small></span>${w.ok ? `<small class="mute">${md(w.ok)} 確認</small>` : ''}</div>
    ${it.go ? `<a class="wi" href="${it.go}" style="--c:${LC.d}"><span class="wn">会社の形を選んで、要る注記を全部見る</span><em>›</em></a>` : ''}
    ${it.refs.length ? `<h2>根拠</h2><div class="refs">${it.refs.map((r, j) => `<div class="ref" data-j="${j}" style="--c:${col(r.rb)}"><button class="rfh" data-a="ropen" data-j="${j}"><span class="st"></span><b>${esc(refLab(r))}</b><em>▸</em></button><div class="rfb" hidden></div></div>`).join('')}</div><p class="mute">確認すると、根拠の項にも色がつきます（基準のページで見えます）</p>` : ''}
    ${ckHtml(it)}
    ${lmFor(it).filter((c) => !c.labels.includes('warn')).length ? `<h2>研修・本から</h2>${lmFor(it).filter((c) => !c.labels.includes('warn')).map(lmHtml).join('')}` : ''}
    <h2>自分のメモ <span class="mute">要約・現場の気づき・Q&A</span></h2><div class="notes" data-key="${id}"></div>
    <div class="askc"><button class="b" data-a="askc">Claude に相談（中身をコピー）</button><a class="lnk" href="https://claude.ai/new" target="_blank" rel="noopener" id="openc" hidden>Claude を開く ↗</a><small class="mute" id="askmsg"></small></div>
    <div class="pn">${prev ? `<a href="#/i/${prev.id}">‹ ${esc(prev.name)}</a>` : '<span></span>'}${next ? `<a href="#/i/${next.id}">${esc(next.name)} ›</a>` : ''}</div>
    ${flow.length ? `<h2>${esc(nm(WK.accts, it.acct))}の流れ</h2>${flow.map((x) => itemRow(x, nm(WK.stages, x.stage))).join('')}` : ''}
  </div>`;
  drawNotes($('.notes')); noteActions(); trefOn(); ckOn(); lmOn(() => itemPage(id, true));
  let BS = [];
  ON.askc = () => copyAsk(askText(`${it.name}（${nm(WK.stages, it.stage)}・${nm(WK.accts, it.acct)}・${nm(WK.lens, it.lens)}）`, [it.what], BS, [...(NT[id] || []), ...lmFor(it).map((c) => ({ b: `（研修メモ：${c.box?.title || ''}）${c.body}` }))]));
  // 根拠の項を探して、確定済みなら印
  const ps = await Promise.all(it.refs.map(async (r) => { const sid = sidOf(r); return sid ? D.findPara(sid, r.l).then((p) => p && { ...p, sid }) : null; }));
  const states = new Map((await D.paraState(ps.filter(Boolean).map((p) => p.id))).map((x) => [x.paragraph_id, x.state]));
  ps.forEach((p, j) => { const el = document.querySelector(`.ref[data-j="${j}"]`); if (el && p && states.get(p.id) === 'done') el.classList.add('done'); });
  Promise.all(ps.slice(0, 8).map((p, j) => (p ? D.para(p.id).then((x) => `■ ${refLab(it.refs[j])}\n${x.body}`) : `■ ${refLab(it.refs[j])}`))).then((bs) => { BS = bs; });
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

// ---------- トピック：開示（必要書類・注記の網羅）と内部統制（場面ごと）。それぞれに Q&A と自分の疑問 ----------
let TP = null;
const tpLoad = async () => (TP ||= await fetch('data/topics.json').then((r) => r.json()));
// 根拠のチップ（押すと原文）
const refChips = (refs) => `<div class="refs">${refs.map((r, j) => `<div class="ref" style="--c:${col(r.rb)}"><button class="rfh" data-a="tref" data-rb="${r.rb}" data-code="${esc(r.code)}" data-l="${esc(r.l)}"><span class="st"></span><b>${esc(refLab(r))}</b><em>▸</em></button><div class="rfb" hidden></div></div>`).join('')}</div>`;
function trefOn() {
  ON.tref = async (el) => {
    const box = el.parentNode.querySelector('.rfb');
    if (!box.hidden) { box.hidden = true; el.querySelector('em').textContent = '▸'; return; }
    box.hidden = false; el.querySelector('em').textContent = '▾';
    if (box.dataset.done) return;
    box.innerHTML = '<p class="mute">…</p>';
    const r = { rb: el.dataset.rb, code: el.dataset.code, l: el.dataset.l }, sid = sidOf(r);
    const p = sid && await D.findPara(sid, r.l), full = p && await D.para(p.id);
    box.innerHTML = full ? `<div class="orig">${esc(full.body)}</div><a class="lnk" href="#/m/${sid}/${p.id}">この基準で見る ›</a>` : '<p class="mute">原文がまだ入っていません</p>';
    box.dataset.done = 1;
  };
}
// まだ答えのない自分の疑問（メモの Q&A で答えが空のもの）
const openQs = (key) => Object.entries(NT || {}).filter(([k]) => !key || k === key).flatMap(([k, xs]) => xs.filter((n) => n.k === 'q' && !n.b).map((n) => ({ ...n, key: k })));
const qWhere = (k) => (k.startsWith('p:') ? TP?.pages.find((p) => p.key === k.slice(2))?.name : k.startsWith('k:') ? '注記：' + (KJ?.topics.find((t) => t.key === k.slice(2))?.name || '') : WK?.items.find((x) => x.id === k)?.name) || '';
const qLink = (k) => (k.startsWith('p:') ? `#/p/${k.slice(2)}` : k.startsWith('k:') ? '#/k' : `#/i/${k}`);
const askMany = (qs) => ['監査の勉強をしています。次の疑問にまとめて答えてください（会社の機密は書きません）。', '',
  ...qs.map((q, i) => `${i + 1}. ${q.where ? `【${q.where}】` : ''}${q.q}`), '',
  '答えは1問ずつ、結論を先に、根拠（監基報の項、J-SOX 実施基準・報告書第1号の番号、財規・連結財規・会社計算規則の条、会計基準）を必ずつけてください。',
  'ユリのメモに貼るので、「Q. 〜 / A. 〜」の形で、1問ずつ区切ってください。'].join('\n');

async function topics() {
  await tpLoad(); await loadHome(); await work();
  const nq = openQs().length + (HOME.qs || []).length;
  app.innerHTML = `${top('トピック')}<div class="wrap narrow">
    ${TP.secs.map(([s, n, c]) => `<h2 style="color:rgb(${c})">${n}</h2><div class="wdoors">${TP.pages.filter((p) => p.sec === s).map((p, i) => `<a class="wdoor" href="#/p/${p.key}" style="--c:${c}"><b>${s === 'ic' ? `<small>${i + 1}</small> ` : ''}${esc(p.name)}</b><span>${p.qa?.length ? `Q&A ${p.qa.length}` : ''}${nCount('p:' + p.key) ? `${p.qa?.length ? '・' : ''}自分のメモ ${nCount('p:' + p.key)}` : ''}</span><em>›</em></a>`).join('')}</div>`).join('')}
    <h2>疑問</h2>
    <a class="wdoor" href="#/p/q" style="--c:238,241,255"><b>疑問をためて、まとめて Claude に聞く</b><span>まだ答えのない疑問 ${nq}</span><em>›</em></a>
  </div>`;
}
async function topicPage(key) {
  await tpLoad(); await loadHome(); await work(); await ensureHome();
  if (key === 'q') return qPage();
  const p = TP.pages.find((x) => x.key === key);
  if (!p) { location.hash = '#/p'; return; }
  const sib = TP.pages.filter((x) => x.sec === p.sec), i = sib.indexOf(p);
  const docs = p.docs ? TP.docs.map(([g, xs]) => `<h3 class="wg">${esc(g)}</h3>${xs.map(([n, when, what, refs, kind]) => `<div class="dcrow"><b>${esc(n)}</b>${kind === 'm' ? ' <em class="ktag can">中間</em>' : ''}<span>${esc(when)}</span><p>${esc(what)}</p>${refs.length ? refChips(refs) : ''}</div>`).join('')}`).join('') : '';
  app.innerHTML = `${top(`<a class="up" href="#/p">トピック</a> › ${esc(TP.secs.find((s) => s[0] === p.sec)[1])}`)}<div class="wrap narrow">
    <div class="ihd" style="--c:${p.c}"><h1>${esc(p.name)}</h1>${p.lead.map((l) => `<p>${esc(l)}</p>`).join('')}</div>
    ${p.go ? `<a class="wi" href="${p.go}" style="--c:${p.c}"><span class="wn">開く：会社の形を選んで、要る注記を全部見る</span><em>›</em></a>` : ''}
    ${docs}
    ${p.refs?.length ? `<h2>根拠</h2>${refChips(p.refs)}` : ''}
    ${p.qa?.length ? `<h2>よくある疑問</h2>${p.qa.map((x) => `<details class="qa"><summary>Q. ${esc(x.q)}</summary><p>${esc(x.a)}</p>${refChips(x.refs)}</details>`).join('')}` : ''}
    <h2>自分の疑問・メモ <span class="mute">答えが空の Q&A は「疑問」にたまる</span></h2><div class="notes" data-key="p:${key}"></div>
    <div class="askc"><button class="b" data-a="tpask">このページの疑問を Claude に聞く</button><a class="lnk" href="https://claude.ai/new" target="_blank" rel="noopener" id="openc" hidden>Claude を開く ↗</a><small class="mute" id="askmsg"></small></div>
    <div class="pn">${sib[i - 1] ? `<a href="#/p/${sib[i - 1].key}">‹ ${esc(sib[i - 1].name)}</a>` : '<span></span>'}${sib[i + 1] ? `<a href="#/p/${sib[i + 1].key}">${esc(sib[i + 1].name)} ›</a>` : ''}</div>
  </div>`;
  trefOn(); drawNotes($('.notes')); noteActions();
  ON.tpask = () => {
    const qs = openQs('p:' + key);
    copyAsk(qs.length ? askMany(qs.map((q) => ({ ...q, where: p.name }))) : askText(p.name, p.lead, [], NT['p:' + key]));
  };
}
async function qPage() {
  await tpLoad(); await loadHome(); await work();
  KJ ||= await fetch('data/kaiji.json').then((r) => r.json()).catch(() => null);
  const mine = openQs().map((q) => ({ ...q, where: qWhere(q.key) }));
  const old = (HOME.qs || []).map((x) => ({ id: 'old:' + x.id, q: x.body, where: '', old: x }));
  const all = [...mine, ...old];
  app.innerHTML = `${top('<a class="up" href="#/p">トピック</a> › 疑問')}<div class="wrap narrow">
    <h1 class="h1">疑問 <span class="mute">${all.length}</span></h1>
    <p class="mute">各ページの「自分の疑問・メモ」で Q&A を選び、答えを空のまま保存するとここにたまります。ここでも書けます。</p>
    <div class="notes" data-key="p:q"></div>
    <h2>まだ答えのない疑問</h2>
    ${all.length ? `<div class="qsel">${all.map((q, i) => `<label class="qitem"><input type="checkbox" checked data-i="${i}"><span>${q.where ? `<small>${esc(q.where)}</small>` : ''}${esc(q.q)}</span>${q.key ? `<a class="lnk" href="${qLink(q.key)}">開く ›</a>` : `<a class="lnk" href="#/q/${q.old.id}">開く ›</a>`}</label>`).join('')}</div>
    <div class="askc"><button class="b y" data-a="qask">選んだ疑問をまとめて Claude に聞く</button><a class="lnk" href="https://claude.ai/new" target="_blank" rel="noopener" id="openc" hidden>Claude を開く ↗</a><small class="mute" id="askmsg"></small></div>
    <p class="mute small">Claude の答えは、それぞれの疑問の「直す」から答えの欄に貼ると、疑問から外れて Q&A として残ります。</p>` : '<p class="mute">今はありません</p>'}
  </div>`;
  drawNotes($('.notes'), nCount('p:q') ? undefined : 'new'); noteActions(() => qPage());
  ON.qask = () => copyAsk(askMany([...document.querySelectorAll('.qitem input:checked')].map((c) => all[+c.dataset.i])));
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
  const nTitle = (key) => (key.startsWith('k:') ? '開示の注記 ' + (KJ?.topics.find((x) => 'k:' + x.key === key)?.name || '') : key.startsWith('p:') ? 'トピック ' + (TP?.pages.find((x) => 'p:' + x.key === key)?.name || '疑問') : WK?.items.find((x) => x.id === key)?.name || '');
  const wi = WK ? WK.items.filter((x) => (x.name + x.what).toLowerCase().includes(tl)) : [];
  const snip = (s) => { const s0 = String(s || '').replace(/\s+/g, ' '); const i = s0.toLowerCase().indexOf(t.toLowerCase()); return esc(s0.slice(Math.max(0, i - 24), i)) + `<mark>${esc(s0.substr(i, t.length))}</mark>` + esc(s0.slice(i + t.length, i + t.length + 40)); };
  const pRow = (sid, pid, label, text, cls) => { const s = HOME.std.get(sid); return s ? `<a class="hit ${cls}" href="#/m/${sid}/${pid}">${dot(s.rulebook)}<b>${esc(stdName(s))} ${esc(lab(label, s.rulebook))}</b><span>${text}</span></a>` : ''; };
  const parts = [
    ns.length && `<h3>自分のメモ</h3>${ns.map(({ key, n }) => `<a class="hit" href="${qLink(key)}"><b>${esc(nTitle(key))}</b><span>${[n.q && 'Q. ' + n.q, n.b].filter(Boolean).map((x) => (x.toLowerCase().includes(tl) ? snip(x) : esc(x.slice(0, 40)))).join(' ')}</span></a>`).join('')}`,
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
  <div class="rh" data-a="open"><b>${esc(lab(r.label, rb))}</b><span class="sm">${r.sum?.body ? esc(r.sum.body) : r.heading ? `${esc(r.heading.split(' › ').pop())} <i>原文 ›</i>` : '<i>押すと原文</i>'}</span>${r.sum && r.sum.state !== 'draft' ? `<small class="tag">${STATE[r.sum.state]}</small>` : ''}</div>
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
const shelfApi = async () => SH || (SH = await import('./shelf.js?v=44').then((m) => m.shelf(demo)));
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
  const S = await shelfApi(), { today } = await import('./shelf.js?v=44');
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
const bookDates = (b) => { const f = (d) => d.replace(/-/g, '/'); return b.start ? (b.end && b.end !== b.start ? `${f(b.start)} 〜 ${f(b.end)}` : f(b.start)) : b.end ? f(b.end) : ''; };
const bookForm = (b = {}, today = '') => `<form class="ed bookf"><div class="kd"><label><input type="radio" name="kind" value=""${b.kind === 'book' ? '' : ' checked'}>研修</label><label><input type="radio" name="kind" value="book"${b.kind === 'book' ? ' checked' : ''}>本</label></div>
  <input name="title" placeholder="研修名・本のタイトル" required value="${esc(b.title || '')}" autocomplete="off"><input name="author" placeholder="講師・著者" value="${esc(b.author || '')}" autocomplete="off">
  <div class="two2"><label>日付（始め）<input type="date" name="start" value="${esc(b.id ? b.start || '' : today)}"></label><label>終わり（期間なら）<input type="date" name="end" value="${esc(b.end || '')}"></label></div>
  <div class="edf">${b.id ? '<button type="button" class="lnk bare warnc" data-a="bdel">この箱を消す</button>' : ''}<span class="grow1"></span>${b.id ? '<button type="button" class="b" data-a="bcancel">やめる</button>' : ''}<button class="b y">${b.id ? '直す' : '足す'}</button></div></form>`;
const bookMeta = (f) => ({ author: String(f.get('author') || '').trim(), start: f.get('start') || '', end: f.get('end') || '', kind: f.get('kind') || '' });
async function learn() {
  const S = await shelfApi(), { today } = await import('./shelf.js?v=44');
  const list = await S.books();
  const years = [...new Set(list.map((b) => (b.start || '').slice(0, 4) || '日付なし'))];
  app.innerHTML = `${top('学び')}<div class="wrap narrow shelfp" style="--c:56,224,195">
    <p><a class="b y" href="#/b/take">＋ 研修から持ち帰る（一言だけ）</a></p>
    <details class="addb"><summary>＋ 箱を作る（研修・本）</summary>${bookForm({}, today())}</details>
    ${years.map((y) => `<section><h2>${y}</h2><div class="books">${list.filter((b) => ((b.start || '').slice(0, 4) || '日付なし') === y).map((b) =>
      `<a class="bk" href="#/b/${b.id}"><span class="bkk">${b.kind === 'book' ? '本' : '研修'}</span><b>${esc(b.title)}</b>${b.author ? `<span>${esc(b.author)}</span>` : ''}<small>${esc(bookDates(b))}</small></a>`).join('')}</div></section>`).join('') || '<p class="mute">まだ箱がありません。「＋ 箱を作る」から</p>'}
  </div>`;
  $('.bookf').addEventListener('submit', async (e) => {
    e.preventDefault(); const f = new FormData(e.target);
    const id = await S.saveBook(null, String(f.get('title')).trim(), bookMeta(f)); location.hash = `#/b/${id}`;
  });
}
async function booksPage() { location.hash = '#/l'; }

// 付箋：仕事とのつながり（科目・作業・ちゅうい）
const linkChips = (labels = []) => {
  const a = labels.filter((l) => l.startsWith('a:')).map((l) => nm(WK.accts, l.slice(2)));
  const w = labels.filter((l) => l.startsWith('w:')).map((l) => WK.items.find((x) => x.id === l.slice(2))?.name).filter(Boolean);
  return [...(labels.includes('old') ? ['<span class="lkc old">もう使わない</span>'] : []), ...(labels.includes('warn') ? ['<span class="lkc warn">⚠ ちゅうい</span>'] : []), ...a.map((x) => `<span class="lkc">${esc(x)}</span>`), ...w.map((x) => `<span class="lkc w">${esc(x)}</span>`)].join('');
};
const stickyForm = (c = { body: '', labels: [] }) => {
  const L = c.labels || [], acc = new Set(L.filter((l) => l.startsWith('a:')).map((l) => l.slice(2))), wid = (L.find((l) => l.startsWith('w:')) || '').slice(2);
  return `<form class="sform" data-id="${c.id || ''}"><textarea name="b" class="grow" rows="2" placeholder="辞めても使える知識だけ書く（会社だけの話は会社のアプリへ）">${esc(c.body)}</textarea>
    <div class="sug" hidden></div>
    <div class="lk"><small class="mute">仕事とつなぐ（あとで調書を作るときに出ます）</small>
      <div class="achips">${WK.accts.filter(([k]) => k !== 'all').map(([k, n]) => `<button type="button" class="ach${acc.has(k) ? ' on' : ''}" data-a="sacc" data-k="${k}">${n}</button>`).join('')}</div>
      <select name="w">${witemOpts(acc, wid)}</select>
      <button type="button" class="warnb${L.includes('warn') ? ' on' : ''}" data-a="swarn">⚠ ちゅうい</button>${c.id ? `<button type="button" class="oldb${L.includes('old') ? ' on' : ''}" data-a="sold">もう使わない（残すけど仕事には出さない）</button>` : ''}</div>
    <div class="btns"><button class="b y" data-a="ssave">${c.id ? '直す' : '貼る'}</button>${c.id ? '<button type="button" class="b ghost" data-a="scancel">やめる</button><button type="button" class="b ghost" data-a="sdel">消す</button>' : ''}</div></form>`;
};
const witemOpts = (acc, wid) => `<option value="">作業も選ぶ（なくてよい）</option>${WK.items.filter((x) => !acc.size || acc.has(x.acct) || x.id === wid).map((x) => `<option value="${x.id}"${x.id === wid ? ' selected' : ''}>${esc(nm(WK.stages, x.stage))}｜${esc(x.name)}</option>`).join('')}`;
const formLabels = (f) => {
  const acc = [...f.querySelectorAll('.ach.on')].map((b) => 'a:' + b.dataset.k), w = f.w.value;
  const it = w && WK.items.find((x) => x.id === w);
  if (it && it.acct !== 'all' && !acc.includes('a:' + it.acct)) acc.push('a:' + it.acct);
  const keep = (f.dataset.id && (LM || []).find((x) => x.id === f.dataset.id)?.labels.find((l) => l.startsWith('keep:'))) || null;
  return [...acc, ...(w ? ['w:' + w] : []), ...(f.querySelector('.warnb.on') ? ['warn'] : []), ...(f.querySelector('.oldb.on') ? ['old'] : []), ...(keep ? [keep] : [])];
};

// 付箋の入力の動き（科目チップ・⚠・候補）。学びの箱と「研修から持ち帰る」で共通
function stickyOn() {
  ON.sacc = (el) => { el.classList.toggle('on'); const f = el.closest('form'), acc = new Set([...f.querySelectorAll('.ach.on')].map((x) => x.dataset.k)); f.w.innerHTML = witemOpts(acc, f.w.value); };
  ON.swarn = (el) => el.classList.toggle('on');
  ON.sold = (el) => el.classList.toggle('on');
  // 書いた文から作業の候補を出す。押すと 科目・作業・⚠ちゅうい をまとめてつなぐ
  const sugDraw = (f) => {
    const box = f.querySelector('.sug'), xs = suggestItems(f.b.value).filter((x) => x.id !== f.w.value);
    const co = /当法人|弊法人|うちの法人|わが法人|社内|法人の(方針|ひな形|雛形|ツール|マニュアル|様式|ルール)|クライアント|被監査会社|担当先|調書システム|部署|上司|パートナーの/.test(f.b.value);
    box.hidden = !xs.length && !co;
    box.innerHTML = (co ? '<p class="cowarn">会社だけの話かも？ それなら会社のアプリへ（ユリには辞めても使える知識だけ）</p>' : '') + (xs.length ? `<small>つなぐ候補（押すと⚠ちゅういでつながる）</small>${xs.map((x) => `<button type="button" class="sgc" data-a="sug" data-id="${x.id}">${esc(x.name)}</button>`).join('')}` : '');
  };
  app.oninput = (e) => { const f = e.target.closest?.('.sform'); if (f && e.target.name === 'b') sugDraw(f); };
  document.querySelectorAll('.sform').forEach(sugDraw);
  ON.sug = (el) => {
    const f = el.closest('form'), it = WK.items.find((x) => x.id === el.dataset.id);
    if (it.acct !== 'all') f.querySelector(`.ach[data-k="${it.acct}"]`)?.classList.add('on');
    const acc = new Set([...f.querySelectorAll('.ach.on')].map((x) => x.dataset.k));
    f.w.innerHTML = witemOpts(acc, it.id); f.w.value = it.id;
    f.querySelector('.warnb').classList.add('on');
    sugDraw(f);
  };
  return sugDraw;
}

async function bookPage(id) {
  const S = await shelfApi();
  await work();
  const [b, cs] = await Promise.all([S.book(id), S.stickyNotes(id)]);
  if (!b) { location.hash = '#/l'; return; }
  const card = (c) => `<article class="stk${(c.labels || []).includes('warn') ? ' warn' : ''}${(c.labels || []).includes('old') ? ' old' : ''}" data-id="${c.id}">${prose(c.body)}<div class="stf"><span class="lks">${linkChips(c.labels)}</span><small>${md(localDay(c.created_at))}</small><button class="lnk bare" data-a="sedit">直す</button></div></article>`;
  app.innerHTML = `${top(esc(b.title))}<div class="wrap narrow shelfp" style="--c:56,224,195">
    <div id="bhead"><p class="mute">${b.kind === 'book' ? '本' : '研修'}</p><h1 class="h1">${esc(b.title)}</h1><p class="bmeta">${b.author ? `<span>${esc(b.author)}</span>` : ''}<span>${esc(bookDates(b))}</span><button class="lnk bare" data-a="bedit">直す</button></p></div>
    <div id="snew">${stickyForm()}</div>
    <h2>付箋 <span class="mute">${cs.length}枚</span></h2>
    <div class="stks">${cs.map(card).join('') || '<p class="mute">まだありません。上から1枚ずつ貼っていけます</p>'}</div>
    ${b.text ? `<details class="kids"><summary>▸ 前に書いたまとめ</summary>${prose(b.text)}</details>` : ''}
    <p><a class="lnk" href="#/l">‹ 学び</a></p></div>`;
  autoGrow();
  const refresh = () => { LM = null; bookPage(id); };
  const sugDraw = stickyOn();
  ON.ssave = async (el) => {
    const f = el.closest('form'), body = f.b.value.trim();
    if (!body) { f.b.focus(); return; }
    el.disabled = true;
    if (f.dataset.id) await S.editSticky(f.dataset.id, body, formLabels(f)); else await S.addSticky(id, body, formLabels(f));
    refresh();
  };
  ON.sedit = (el) => { const a = el.closest('.stk'), c = cs.find((x) => x.id === a.dataset.id); a.outerHTML = `<div class="stk edit">${stickyForm(c)}</div>`; autoGrow(); document.querySelectorAll('.sform').forEach(sugDraw); };
  ON.scancel = () => bookPage(id);
  ON.sdel = async (el) => { if (!confirm('この付箋をはがしますか？')) return; await S.dropCard(el.closest('form').dataset.id); refresh(); };
  ON.bedit = () => {
    $('#bhead').innerHTML = bookForm(b);
    $('#bhead form').addEventListener('submit', async (e) => { e.preventDefault(); const f = new FormData(e.target); await S.saveBook(b.id, String(f.get('title')).trim(), bookMeta(f)); bookPage(id); });
  };
  ON.bcancel = () => bookPage(id);
  ON.bdel = async () => { if (!confirm(`「${b.title}」と付箋を全部消します。元に戻せません。`)) return; for (const c of cs) await S.dropCard(c.id); await S.dropBook(b.id); location.hash = '#/l'; };
}

// 研修から持ち帰る：一言だけ。研修名はなくてよい（なければ「◯年◯月の研修」の箱へ。同じ日は前の名前を覚えておく）
async function takePage(done) {
  const S = await shelfApi(), { today } = await import('./shelf.js?v=44');
  await work();
  const td = today(), last = JSON.parse(localStorage.getItem('yuri-take') || '{}'), nm0 = last.d === td ? last.n || '' : '';
  const list = await S.books(), recent = list.filter((b) => b.kind !== 'book' && !/年\d+月の研修$/.test(b.title)).slice(0, 5);
  app.innerHTML = `${top('研修から持ち帰る')}<div class="wrap narrow shelfp" style="--c:56,224,195">
    <p class="mute">辞めても使える気づきだけ、1〜3行。キーボードのマイクで話してもOK</p>
    ${done ? `<p class="okmsg">持ち帰りました（${esc(done)}）。続けて書けます</p>` : ''}
    <div class="tkn"><input id="tkname" placeholder="研修名（なくてよい）" value="${esc(nm0)}" list="tkl"><datalist id="tkl">${recent.map((b) => `<option value="${esc(b.title)}">`).join('')}</datalist></div>
    <div id="snew">${stickyForm()}</div>
    <p><a class="lnk" href="#/l">学びの箱を見る ›</a></p></div>`;
  // 科目の一覧は畳んでおく（ふだんは候補を押すだけ）
  const lk = $('.sform .lk'), dt = document.createElement('details'); dt.className = 'lkfold'; dt.innerHTML = '<summary>▸ 自分で科目・作業を選ぶ</summary>'; lk.before(dt); dt.append(lk);
  autoGrow(); stickyOn();
  $('.sform textarea').focus();
  ON.ssave = async (el) => {
    const f = el.closest('form'), body = f.b.value.trim();
    if (!body) { f.b.focus(); return; }
    el.disabled = true;
    const name = $('#tkname').value.trim(), [y, m] = td.split('-'), title = name || `${y}年${+m}月の研修`;
    let box = list.find((b) => b.title === title && b.kind !== 'book');
    const id = box ? box.id : await S.saveBook(null, title, { start: td, end: '', author: '', kind: '' });
    await S.addSticky(id, body, formLabels(f));
    localStorage.setItem('yuri-take', JSON.stringify({ d: td, n: name }));
    LM = null; takePage(title);
  };
}

// 英語：今日の英単語、単語帳、英字新聞（記事の単語を押すと意味が出る）
let KNOWN = new Set();
const knownForm = (w) => { w = w.toLowerCase(); return KNOWN.has(w) || ['s', 'es', 'd', 'ed', 'ing'].some((e) => w.endsWith(e) && (KNOWN.has(w.slice(0, -e.length)) || KNOWN.has(w.slice(0, -e.length) + 'e'))) || (w.endsWith('ies') && KNOWN.has(w.slice(0, -3) + 'y')); };
// 難易度：よく使われる英語1万語（Google の頻度順）の何番目か。1万語に入らない語は「むずかしい」
let RANK = null;
const loadRank = async () => {
  if (RANK) return RANK;
  let t = localStorage.getItem('yuri-rank');
  if (!t) { t = await fetch(BASIC_URL).then((r) => r.text()).catch(() => ''); if (t) try { localStorage.setItem('yuri-rank', t); } catch {} }
  RANK = new Map(t.split(/\s+/).filter(Boolean).map((w, i) => [w, i + 1]));
  return RANK;
};
const LV = [['', '基本'], ['f', 'ふつう'], ['m', 'むずかしめ'], ['h', 'むずかしい']];
const lvOf = (word) => { if (!RANK || !RANK.size) return null; const r = RANK.get(String(word).toLowerCase()); return !r ? 3 : r <= 2500 ? 0 : r <= 5000 ? 1 : 2; };
const lvTag = (word) => { const v = lvOf(word); return v == null ? '' : `<span class="lv lv${v}" title="よく使われる語の順位から">${'●'.repeat(v + 1)}${'○'.repeat(3 - v)} ${LV[v][1]}</span>`; };
const wordCard = (w) => `<article class="wd${w.ok_at ? ' ok' : ''}" data-id="${w.id}"><div class="wt"><b>${esc(w.word)}</b>${lvTag(w.word)}<span class="grow1"></span><button class="lnk bare" data-a="wedit" data-id="${w.id}">直す</button><button class="chip${w.ok_at ? ' on' : ''}" data-a="wok" data-id="${w.id}">${w.ok_at ? '覚えた' : 'まだ'}</button></div>${w.mean ? `<p class="wm">${esc(w.mean)}</p>` : ''}${w.sent ? `<p class="ex">${esc(w.sent)}</p>` : ''}<div class="exm"></div><div class="wf"><small class="mute">${md(localDay(w.created_at))}${w.from ? '・' + esc(w.from) : ''}</small><button class="lnk bare" data-a="wex" data-w="${esc(w.word)}">例文をもっと ›</button></div></article>`;
// 例文：Tatoeba（無料・日本語訳つき。CC BY 2.0 FR）。押したときだけ取りに行き、この端末に覚えておく
const exOf = async (word) => {
  const key = 'yuri-ex:' + word.toLowerCase(), c = localStorage.getItem(key);
  if (c) return JSON.parse(c);
  const d = await fetch(`https://api.tatoeba.org/unstable/sentences?lang=eng&q=${encodeURIComponent('=' + word)}&trans:lang=jpn&sort=relevance&limit=5`).then((r) => r.json());
  const xs = (d.data || []).map((x) => ({ en: x.text, ja: (Array.isArray(x.translations) ? x.translations.flat() : []).find((t) => t && t.lang === 'jpn')?.text || '' })).filter((x) => x.ja).slice(0, 3);
  try { localStorage.setItem(key, JSON.stringify(xs)); } catch {}
  return xs;
};
const exOn = () => {
  ON.wex = async (el) => {
    const box = el.closest('.wd').querySelector('.exm');
    if (box.innerHTML) { box.innerHTML = ''; return; }
    box.innerHTML = '<p class="mute">例文をさがしています…</p>';
    const xs = await exOf(el.dataset.w).catch(() => null);
    box.innerHTML = !xs ? '<p class="mute">取れませんでした（ネットを確かめてください）</p>' : xs.length ? xs.map((x) => `<p class="ex2">${esc(x.en)}<small>${esc(x.ja)}</small></p>`).join('') + '<small class="src">例文：Tatoeba（CC BY 2.0 FR）</small>' : '<p class="mute">例文が見つかりませんでした</p>';
  };
};
// 英語：メルマガは月ごとの箱（ふだんは閉じたまま）。取り込んだら単語を単語帳へ
const STOPW = new Set(`about above after again against almost along already also although always among another answer anyone anything around asked because become becomes became before begin being believe below better between beyond billion bring brought build built business called cannot certain change changed changes children china chinese city close come comes coming companies company could country countries course daily days different doing during early either english enough especially every everyone everything example family february first follow following found friday friends from future getting given giving going government great group groups happen happened having health heard help here high himself home house however human hundred important include including information instead international issue issues japan japanese january july june know known large later least leave level life little local long looking made major make makes making many march market maybe means meeting members might million minister money month months monday more most much music national need needs never news next night nothing november number october office often online only open order other others outside over part past people percent perhaps person place plan play point police policy political possible power president prime problem problems program public put question quite rather really reason recent recently report reported research right said same saturday saying says school second see seems seen september service several should show shown since small social some someone something sometimes started state states still story student students study sunday system take taken taking than thank thanks that their them themselves then there these they thing things think third this those though thought thousand three through thursday time times today together told tokyo took toward towards tuesday under united until used using very want wanted wants water week weeks well went were what when where whether which while white whole will with within without women word words work working world would write year years young your yourself them their there these those would could should which where while whose about after other being every never often since still under until upon whats doesn didn isn aren wasn weren haven hasn hadn won wouldn shouldn couldn mustn mightn`.split(/\s+/));
const toks = (t) => [...new Set((String(t).match(/\b[A-Za-z][a-z]{4,}\b/g) || []).map((w) => w.toLowerCase()))];
const sentenceAround = (t, w) => { const ss = String(t).replace(/\s+/g, ' ').split(/(?<=[.!?])\s+/); return (ss.find((s) => s.toLowerCase().includes(w)) || '').slice(0, 220); };
let COLLECTING = null;   // 2回同時に走らせない
const BASIC_URL = 'https://cdn.jsdelivr.net/gh/first20hours/google-10000-english@master/google-10000-english-usa-no-swears.txt';
function collectWords(...a) { return (COLLECTING ||= collectWords0(...a).finally(() => { COLLECTING = null; })); }
async function collectWords0(S, letters, list, box, say) {
  const done = new Set((await S.kvGet('eigo_scan')) || []);
  const todo = letters.filter((k) => !done.has(k.id));
  if (!todo.length) return 0;
  say(`新しいメルマガ ${todo.length}通から単語を集めています…`);
  const df = new Map();
  for (const k of letters) for (const w of toks(k.body)) df.set(w, (df.get(w) || 0) + 1);
  const lim = Math.max(2, Math.ceil(letters.length * 0.12));
  const have = new Set(list.map((w) => w.word.toLowerCase()));
  const { lookup } = await import('./dict.js?v=44');
  const BASIC = new Set((await fetch(BASIC_URL).then((r) => r.text()).catch(() => '')).split(/\s+/).slice(0, 2500));
  const add = [];
  for (const k of todo) {
    const L = await S.letter(k.id).catch(() => null);   // 続きのかけらもつなげた本文
    const h = L ? { subject: L.subject, rest: L.parts.join('\n\n') } : SHH(k), from = `${md(localDay(k.created_at))} ${h.subject}`.slice(0, 80);
    const low = new Set(h.rest.match(/\b[a-z]{5,}\b/g) || []);   // 小文字でも出る語だけ（地名・人名を外す）
    const cand = toks(h.rest).filter((w) => low.has(w) && !BASIC.has(w) && !STOPW.has(w) && !have.has(w) && (df.get(w) || 0) <= lim).sort((a, b) => df.get(a) - df.get(b) || b.length - a.length);
    let n = 0;
    for (const w of cand) {
      if (n >= 15) break;
      const r = await lookup(w).catch(() => null);
      if (!r || have.has(r.word) || STOPW.has(r.word) || BASIC.has(r.word) || r.word.length < 4) { have.add(w); continue; }
      have.add(w); have.add(r.word);
      add.push({ word: r.word, mean: r.senses.slice(0, 2).join(' / ').slice(0, 80), sent: sentenceAround(h.rest, w), from });
      n++;
    }
    done.add(k.id);
  }
  await S.addWords(box, add);
  await S.kvSet('eigo_scan', [...done]);
  return add.length;
}

async function englishPage() {
  const S = await shelfApi();
  const [{ box, list }, letters] = await Promise.all([S.words(), S.letters()]);
  KNOWN = new Set(list.map((w) => w.word.toLowerCase()));
  const yet = list.filter((w) => !w.ok_at), ok = list.length - yet.length;
  const day = Math.floor((Date.now() - new Date().getTimezoneOffset() * 6e4) / 864e5);
  const tw = yet.length ? yet[day % yet.length] : null;
  const months = [...new Set(letters.map((k) => localDay(k.created_at).slice(0, 7)))];
  await loadRank();
  const READ = new Set((await S.kvGet('eigo_read').catch(() => null)) || []);
  app.innerHTML = `${top('英語')}<div class="wrap narrow shelfp" style="--c:200,139,255">
    <a class="wcount" href="#/e/w"><span><b>${list.length}</b><small>全部</small></span><span class="ok"><b>${ok}</b><small>覚えた</small></span><span class="yet"><b>${yet.length}</b><small>まだ</small></span><em>単語帳 A–Z ›</em></a>
    <p class="mute" id="wsay"></p>
    <section class="today"><h2>今日の英単語</h2>${tw ? `<div class="tw"><b>${esc(tw.word)}</b>${lvTag(tw.word)}<details><summary>意味を見る</summary>${tw.mean ? `<p class="wm">${esc(tw.mean)}</p>` : ''}${tw.sent ? `<p class="ex">${esc(tw.sent)}</p>` : ''}<button class="chip" data-a="wok" data-id="${tw.id}">覚えた</button></details></div>` : '<p class="mute">単語がたまると、ここに毎日1語ずつ出ます</p>'}</section>
    <h2>英字新聞 <span class="mute">${letters.length}通</span></h2>
    ${letters.length && Date.now() - new Date(letters[0].created_at) > 3 * 864e5 ? `<div class="warn">${md(localDay(letters[0].created_at))}から届いていません。Gmail の見張り番が止まっているかもしれません（Claude Code に「Gmail を見て」と頼んでください）</div>` : ''}
    <div class="mboxes">${months.map((m) => { const xs = letters.filter((k) => localDay(k.created_at).startsWith(m)); return `<details class="mbox"><summary><b>${m.slice(0, 4)}年${+m.slice(5)}月</b><span class="grow1"></span><small>読んだ ${xs.filter((k) => READ.has(k.id)).length}/${xs.length}</small><span class="rbar"><i style="width:${Math.round(xs.filter((k) => READ.has(k.id)).length / xs.length * 100)}%"></i></span></summary>
      ${xs.map((k) => { const h = SHH(k); return `<a class="lt${READ.has(k.id) ? ' rdone' : ''}" href="#/e/l/${k.id}"><small class="mute">${md(localDay(k.created_at))}${h.from ? '・' + esc(h.from) : ''}${READ.has(k.id) ? ' <em class="rdt">✓ 読んだ</em>' : ''}</small><b>${esc(h.subject)}</b></a>`; }).join('')}</details>`; }).join('') || '<p class="mute">まだ届いていません</p>'}</div>
  </div>`;
  ON.wok = async (el) => { await S.okWord(el.dataset.id, true); englishPage(); };
  const n = await collectWords(S, letters, list, box, (t) => { const e = $('#wsay'); if (e) e.textContent = t; }).catch((e) => { const x = $('#wsay'); if (x) x.textContent = '単語を集められませんでした：' + e.message; return -1; });
  if (n > 0 && location.hash.startsWith('#/e') && !location.hash.includes('/l')) { englishPage(); }
  else if (n === 0) { const e = $('#wsay'); if (e) e.textContent = ''; }
}

async function wordBook(filter) {
  const S = await shelfApi();
  const { box, list } = await S.words();
  filter ||= sessionStorage.getItem('yuri-wf') || 'yet';
  sessionStorage.setItem('yuri-wf', filter);
  const ok = list.filter((w) => w.ok_at).length;
  await loadRank();
  const lvf = sessionStorage.getItem('yuri-lv') || '';
  const shown = list.filter((w) => (filter === 'all' ? true : filter === 'ok' ? w.ok_at : !w.ok_at)).filter((w) => lvf === '' || String(lvOf(w.word)) === lvf).sort((a, b) => a.word.localeCompare(b.word));
  const AZ = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('');
  const by = (L) => shown.filter((w) => w.word[0]?.toUpperCase() === L);
  app.innerHTML = `${top('<a class="up" href="#/e">英語</a> › 単語帳')}<div class="wrap narrow shelfp" style="--c:200,139,255">
    <div class="wcount"><a data-a="wf" data-f="all" class="${filter === 'all' ? 'on' : ''}"><b>${list.length}</b><small>全部</small></a><a data-a="wf" data-f="ok" class="ok${filter === 'ok' ? ' on' : ''}"><b>${ok}</b><small>覚えた</small></a><a data-a="wf" data-f="yet" class="yet${filter === 'yet' ? ' on' : ''}"><b>${list.length - ok}</b><small>まだ</small></a></div>
    <form class="ed wadd" id="wadd"><input name="word" placeholder="単語を足す（例：accrual）" autocomplete="off" autocapitalize="off" spellcheck="false"><button class="b y">引いて足す</button></form>
    <div class="lvf">${[['', 'ぜんぶ'], ['1', '●● ふつう'], ['2', '●●● むずかしめ'], ['3', '●●●● むずかしい']].map(([k, n]) => `<button class="chip${lvf === k ? ' on' : ''}" data-a="lvf" data-k="${k}">${n}</button>`).join('')}</div>
    <div class="az">${AZ.map((L) => (by(L).length ? `<a href="#az-${L}" data-a="azj" data-l="${L}">${L}</a>` : `<span>${L}</span>`)).join('')}</div>
    ${AZ.map((L) => { const xs = by(L); return xs.length ? `<h3 class="wg" id="az-${L}"><b>${L}</b> <small>${xs.length}</small></h3><div class="words">${xs.map(wordCard).join('')}</div>` : ''; }).join('') || '<p class="mute">ありません</p>'}
  </div>`;
  ON.wf = (el) => wordBook(el.dataset.f);
  ON.lvf = (el) => { sessionStorage.setItem('yuri-lv', el.dataset.k); wordBook(filter); };
  exOn();
  ON.azj = (el) => document.getElementById('az-' + el.dataset.l)?.scrollIntoView({ block: 'start' });
  ON.wok = async (el) => { const w = list.find((x) => x.id === el.dataset.id); await S.okWord(w.id, !w.ok_at); wordBook(filter); };
  ON.wedit = (el) => {
    const w = list.find((x) => x.id === el.dataset.id), art = el.closest('.wd');
    art.innerHTML = `<form class="ed"><b>${esc(w.word)}</b><input name="mean" value="${esc(w.mean)}" placeholder="意味"><textarea class="grow" name="sent" placeholder="例文">${esc(w.sent)}</textarea><div class="edf"><button type="button" class="lnk bare warnc" data-a="wdel" data-id="${w.id}">消す</button><span class="grow1"></span><button type="button" class="b" data-a="wcancel">やめる</button><button class="b y">直す</button></div></form>`;
    autoGrow();
    art.querySelector('form').addEventListener('submit', async (e) => { e.preventDefault(); const f = new FormData(e.target); await S.editWord({ ...w, mean: String(f.get('mean')).trim(), sent: String(f.get('sent')).trim() }); wordBook(filter); });
  };
  ON.wcancel = () => wordBook(filter);
  ON.wdel = async (el) => { if (!confirm('この単語を消します。')) return; await S.dropCard(el.dataset.id); wordBook(filter); };
  $('#wadd').addEventListener('submit', async (e) => {
    e.preventDefault(); const word = String(new FormData(e.target).get('word')).trim();
    if (word) wordPop(word, '', '', async (w) => { await S.addWord(box, w); wordBook(filter); });
  });
}
let SHH = (k) => ({ from: '', subject: '', rest: k.body });
import('./shelf.js?v=44').then((m) => { SHH = m.head; }).catch(() => {});
async function letterPage(id) {
  const S = await shelfApi();
  const [L, { box, list }] = await Promise.all([S.letter(id), S.words()]);
  if (!L) { location.hash = '#/e'; return; }
  KNOWN = new Set(list.map((w) => w.word.toLowerCase()));
  const RD = ((await S.kvGet('eigo_read').catch(() => null)) || []).includes(id);
  const tap = (t) => String(t).split('\n').map((ln) => `<span class="pline">${ln.split(/([A-Za-z][A-Za-z'’-]*[A-Za-z]|[A-Za-z])/).map((x, i) => (i % 2 ? `<span class="w${knownForm(x) ? ' saved' : ''}">${esc(x)}</span>` : esc(x))).join('') || '&nbsp;'}</span>`).join('');
  app.innerHTML = `${top('英語 › 英字新聞')}<div class="wrap narrow shelfp" style="--c:41,227,255">
    <p class="mute">${md(localDay(L.at))}${L.from ? '・' + esc(L.from) : ''}</p><h1 class="h1 art">${esc(L.subject)}</h1>
    <p class="mute">わからない単語を押すと意味が出ます。単語帳に足せます</p>
    <article class="article">${L.parts.map((p) => `<p>${tap(p)}</p>`).join('')}</article>
    <div class="rdbar"><button class="b${RD ? '' : ' y'}" data-a="rd">${RD ? '✓ 読んだ（取り消す）' : '読んだ ✓'}</button></div>
    <p><a class="lnk" href="#/e">‹ 英語へ</a></p></div>`;
  ON.rd = async () => { const r = new Set((await S.kvGet('eigo_read')) || []); if (r.has(id)) r.delete(id); else r.add(id); await S.kvSet('eigo_read', [...r]); if (r.has(id)) mark('r'); if (r.has(id)) location.hash = '#/e'; else letterPage(id); };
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
  const r = await import('./dict.js?v=44').then((m) => m.lookup(word)).catch(() => null);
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
const PJ = `あなたは日本の公認会計士（監査）の勉強相手です。
・日本語で、簡潔に答える。結論を先に。
・根拠は必ず示す（監査基準報告書は「監基報540第13項」、J-SOX は実施基準・報告書第1号の番号、開示は財規・連結財規・会社計算規則の条番号、会計基準は名称と項番号）。わからない・自信がないときはそう言う。
・実務での落とし穴や、似ているものとの違い（財務諸表監査と内部統制監査、会計方針の変更と表示方法の変更など）を意識して答える。
・私が考えを書いたら、正しいところと違うところを分けて返す。
・最後に、私のノートアプリに貼れるように次の形でまとめる：
【要約】1〜3行
【気づき】箇条書き
【Q&A】Q. 〜 / A. 〜
・会社名や数字など機密は扱わない。`;
async function settings() {
  await loadHome(); await loadGrow();
  app.innerHTML = `${top('設定')}<div class="wrap narrow">
    <h4 class="sub">ルールブックの色</h4>${HOME.rulebooks.map((r) => `<label class="crow"><input type="color" value="${esc(r.color)}" data-k="${r.key}">${esc(r.name)}</label>`).join('')}
    <h4 class="sub">Claude のプロジェクト「ユリ」に入れる指示</h4><p class="mute">claude.ai でプロジェクトを作り、指示（カスタム指示）に貼ると、相談の答えがいつも同じ形で返ってきます。</p>
    <button class="b" data-a="pjcopy">指示をコピー</button> <a class="lnk" href="https://claude.ai/projects" target="_blank" rel="noopener">プロジェクトを開く ↗</a>
    <h4 class="sub">決算月（「この時期に見とくと楽」に使う・いくつでも）</h4><div class="sms">${Array.from({ length: 12 }, (_, i) => i + 1).map((m) => `<button class="chip${SEASON.m.includes(m) ? ' on' : ''}" style="--c:58,184,255" data-a="smon" data-m="${m}">${m}月</button>`).join('')}</div>
    <h4 class="sub">ほか</h4><a class="lnk" href="old.html">しまったもの（前のユリ）</a>
    ${demo ? '' : `<h4 class="sub">パスワードを変える</h4><p class="mute">自分で決めたパスワードにします。スマホなど、ほかの端末で入るときに使います。</p>
    <form id="pwf" class="ed"><input type="password" name="a" placeholder="新しいパスワード（8文字以上）" autocomplete="new-password" minlength="8" required><input type="password" name="b" placeholder="もう一度" autocomplete="new-password" required><div class="edf"><span class="mute" id="pwmsg"></span><span class="grow1"></span><button class="b y">変える</button></div></form>
    <p><button class="b ghost" data-a="out">ログアウト</button></p>`}</div>`;
  document.querySelectorAll('input[type=color]').forEach((i) => i.addEventListener('change', async () => { await D.setColor(i.dataset.k, i.value); HOME = null; }));
  ON.out = () => { auth.signOut(); gate(); };
  ON.smon = async (el) => { const m = +el.dataset.m, xs = new Set(SEASON.m); if (xs.has(m)) { if (xs.size > 1) xs.delete(m); } else xs.add(m); SEASON = { m: [...xs].sort((a, b) => a - b) }; await (await shelfApi()).kvSet('season', SEASON); settings(); };
  ON.pjcopy = (el) => copyOr(PJ, (c) => { if (c) el.textContent = 'コピーしました'; });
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
addEventListener('hashchange', () => document.querySelector('.cpbox')?.remove());
