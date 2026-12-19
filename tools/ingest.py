"""監基報を取り込む（Claude Code が本人の代わりに実行する）
  python3 tools/ingest.py setup          ルールブック・場面・骨組みの基準を入れる（何度やっても同じ）
  python3 tools/ingest.py 300 320 …     その基準を取り込む（項・場面の振り分け・要約の下書き）
  python3 tools/ingest.py next [N]       順番表（scenes.json の order）で、まだのものを N 本
  python3 tools/ingest.py status         どこまで終わったか
  python3 tools/ingest.py 315 --from 2027-04-01   改正を入れる（適用日までは前の版を表に出す）

振り分けと要約の下書きは content/kanki/<code>/draft.json（Claude Code が書く）：
  {"scenes": {"7": ["unyo"], …}, "summaries": {"7": "1行の要約", …}}
確定・直した要約は上書きしない。版が変わった項は、確定していたら「注意」に戻す。
"""
import glob, json, os, sys
from urllib.parse import quote
from datetime import datetime, timezone
sys.path.insert(0, os.path.dirname(__file__))
from kanki_parse import parse
import fetch
from sb import SB

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
KANKI = os.path.join(ROOT, 'content', 'kanki')
CONF = json.load(open(os.path.join(ROOT, 'tools', 'scenes.json'), encoding='utf-8'))
PROGRESS = os.path.join(KANKI, 'progress.json')

def progress():
    return json.load(open(PROGRESS, encoding='utf-8')) if os.path.exists(PROGRESS) else {'done': {}}

def save_progress(p):
    json.dump(p, open(PROGRESS, 'w', encoding='utf-8'), ensure_ascii=False, indent=1)

def setup(sb):
    sb.upsert('rulebooks', CONF['rulebooks'], 'user_id,key')
    sb.upsert('scenes', [dict(s, sort=i) for i, s in enumerate(CONF['scenes'])], 'user_id,key')
    sb.upsert('standards', [dict(x, source_file='skeleton', is_current=True) for x in CONF['skeleton']], 'user_id,rulebook,code,source_file')
    print('setup：ルールブック・場面・骨組み')

def carry(sb, sid, code, got, rb='kanki'):
    """前の版の要約を、同じ項番号へ引き継ぐ。本文が変わった項で確定していたものは「注意」（下書きに戻す）"""
    prev = [x for x in sb.select('standards', f'rulebook=eq.{rb}&code=eq.{quote(code)}&id=neq.{sid}&source_file=neq.skeleton&select=id,version_date&order=version_date.desc')]
    if not prev: return []
    old = {p['label']: p for p in sb.select('paragraphs', f'standard_id=eq.{prev[0]["id"]}&select=id,label,body,summaries(body,state,edited)')}
    have = {x['paragraph_id'] for x in sb.select('summaries', f'paragraph_id=in.({",".join(p["id"] for p in got.values())})&select=paragraph_id')}
    rows, changed = [], []
    for p in got.values():
        o = old.get(p['label']); sm = o and (o['summaries'][0] if isinstance(o['summaries'], list) and o['summaries'] else o['summaries'])
        if o and o['body'] != p['body']: changed.append(p['label'])
        if not sm or p['id'] in have: continue
        state = sm['state'] if o['body'] == p['body'] else ('caution' if sm['state'] in ('done', 'caution') else 'draft')
        rows.append({'paragraph_id': p['id'], 'body': sm['body'], 'state': state, 'edited': sm.get('edited', False)})
    if rows: sb.insert('summaries', rows)
    return changed

def ingest(sb, code, cur, eff_from=None):
    v = cur[code]
    txt = glob.glob(os.path.join(KANKI, code, v['file'][:-4] + '.txt'))
    if not txt: fetch.fetch([code]); txt = glob.glob(os.path.join(KANKI, code, v['file'][:-4] + '.txt'))
    r = parse(open(txt[0], encoding='utf-8').read(), code)
    if r['draft']: raise SystemExit(f'{code} は公開草案。取り込まない')
    r['name'] = r['name'] or v['name']
    return write(sb, 'kanki', code, r, v['url'], v['file'], os.path.join(KANKI, code, 'draft.json'), eff_from, code)

def write(sb, rb, code, r, url, file, dpath, eff_from=None, sort=None):
    """切った基準を書き込む（監基報・J-SOX 共通）"""
    draft = json.load(open(dpath, encoding='utf-8')) if os.path.exists(dpath) else {'scenes': {}, 'summaries': {}}
    std = sb.upsert('standards', [{
        'rulebook': rb, 'code': code, 'name': r['name'], 'version_label': r.get('version_label'), 'version_date': r.get('version_date'),
        'effective_note': (r.get('effective_note') or '')[:4000], 'is_current': not eff_from, 'effective_from': eff_from, 'pdf_url': url, 'source_file': file, 'sort': sort or code,
    }], 'user_id,rulebook,code,source_file')[0]
    sid = std['id']
    old = {p['seq']: p for p in sb.select('paragraphs', f'standard_id=eq.{sid}&select=id,seq,label,body')}
    rows = [{'standard_id': sid, 'seq': p['seq'], 'kind': p['kind'], 'label': p['label'], 'heading': p['heading'], 'body': p['body'], 'page': p['page']} for p in r['paras']]
    got = {p['seq']: p for p in sb.upsert('paragraphs', rows, 'standard_id,seq')}
    extra = [s for s in old if s not in got]
    if extra: sb.delete('paragraphs', f'standard_id=eq.{sid}&seq=gt.{max(got)}')
    by_label = {p['label']: p['id'] for p in got.values()}
    changed = carry(sb, sid, code, got, rb)
    # A項・付録の親
    for p in r['paras']:
        par = p.get('parent')
        if par and par in by_label: sb.update('paragraphs', f'id=eq.{got[p["seq"]]["id"]}', {'parent_id': by_label[par]})
    # 要約：なければ下書きを入れる。本文が変わった項で、確定していたものは「注意」
    ids = list(by_label.values()); have = {}
    for i in range(0, len(ids), 150):
        have.update({s['paragraph_id']: s for s in sb.select('summaries', f'paragraph_id=in.({",".join(ids[i:i + 150])})&select=paragraph_id,state,edited')})
    new_s = []
    for p in r['paras']:
        pid = got[p['seq']]['id']; text = draft['summaries'].get(p['label'])
        diff = p['seq'] in old and old[p['seq']]['body'] != p['body']
        if pid in have:
            if diff and have[pid]['state'] == 'done': sb.update('summaries', f'paragraph_id=eq.{pid}', {'state': 'caution'})
            continue
        if text: new_s.append({'paragraph_id': pid, 'body': text, 'state': 'draft'})
    if new_s: sb.insert('summaries', new_s)
    # 場面への振り分け（足すだけ）
    scenes = {s['key']: s['id'] for s in sb.select('scenes', 'select=id,key')}
    links = [{'scene_id': scenes[k], 'paragraph_id': by_label[l]} for l, ks in draft['scenes'].items() if l in by_label for k in ks if k in scenes]
    if links: sb.upsert('scene_paragraphs', links, 'scene_id,paragraph_id')
    # 同じ番号の前の版は「今の版」でなくす（適用日を指定したときは、その日に detect.py が切り替える）
    if not eff_from: sb.update('standards', f'rulebook=eq.{rb}&code=eq.{quote(code)}&id=neq.{sid}', {'is_current': False})
    sb.update('revisions', f'rulebook=eq.{rb}&code=eq.{quote(code)}&source_file=eq.{quote(file)}', {'state': 'done'})
    if changed: print(f'  変わった項：{" ".join(changed)}')
    reqs = sum(1 for p in r['paras'] if p['kind'] == 'req')
    print(f'{code} {r["name"]}：項 {len(rows)}（要求事項 {reqs}）・要約の下書き {len(new_s)}・場面 {len(links)}')
    return {'file': file, 'paras': len(rows), 'reqs': reqs, 'summaries': len(draft['summaries']), 'at': datetime.now(timezone.utc).isoformat(timespec='seconds')}

JSOX = os.path.join(ROOT, 'content', 'jsox')
FSA_URL = 'https://www.fsa.go.jp/singi/singi_kigyou/kijun/20230407_naibutousei_kansa.pdf'
NKH_URL = 'https://jicpa.or.jp/specialized_field/files/2-24-nkh_1-2-20250214.pdf'

def jsox(sb):
    """J-SOX：金融庁の基準・実施基準（2023年4月7日改訂）と、内基報1号"""
    from jsox_parse import parse_fsa
    fsa = parse_fsa(open(os.path.join(JSOX, 'kijun.txt'), encoding='utf-8').read())
    for i, (code, v) in enumerate(fsa.items()):
        r = dict(v, version_label='2023年4月7日改訂', version_date='2023-04-07', effective_note='2024年4月1日以後開始する事業年度から')
        write(sb, 'jsox', code, r, FSA_URL, '20230407_naibutousei_kansa.pdf', os.path.join(JSOX, f'{code}.draft.json'), sort=str(i + 1))
    r = parse(open(os.path.join(JSOX, 'nkh1.txt'), encoding='utf-8').read(), 'nkh1')
    write(sb, 'jsox', '報告書第1号', r, NKH_URL, '2-24-nkh_1-2-20250214.pdf', os.path.join(JSOX, '報告書第1号.draft.json'), sort='3')

KAIJI = os.path.join(ROOT, 'content', 'kaiji')
LAWS = [('財規', 'zaiki', '1'), ('連結財規', 'renketsu', '1.5'), ('計算規則', 'keisan', '2')]

def kaiji(sb):
    """開示：財規・連結財規・会社計算規則（e-Gov 法令API の今の版）を条ごとに"""
    from law_parse import parse as lparse
    for code, f, sort in LAWS:
        r = lparse(os.path.join(KAIJI, f + '.json'))
        r['effective_note'] = r['version_label']
        write(sb, 'kaiji', code, r, f"https://laws.e-gov.go.jp/law/{r['law_id']}", f"{r['law_id']}@{r['version_date']}", os.path.join(KAIJI, f + '.draft.json'), sort=sort)

def main(args):
    if args and args[0] == 'status':
        p = progress(); left = [c for c in CONF['order'] if c not in p['done']]
        print(f'終わった {len(p["done"])} 本：{" ".join(p["done"])}\nまだ {len(left)} 本：{" ".join(left)}'); return
    sb = SB()
    if args and args[0] == 'setup': setup(sb); return
    if args and args[0] == 'jsox': jsox(sb); return
    if args and args[0] == 'kaiji': kaiji(sb); return
    cur = json.load(open(os.path.join(KANKI, 'index.json'), encoding='utf-8')) if os.path.exists(os.path.join(KANKI, 'index.json')) else fetch.fetch([])
    p = progress()
    eff = None
    if '--from' in args: i = args.index('--from'); eff = args[i + 1]; args = args[:i] + args[i + 2:]
    codes = args
    if args and args[0] == 'next':
        n = int(args[1]) if len(args) > 1 else 3
        codes = [c for c in CONF['order'] if c not in p['done']][:n]
    for code in codes:
        p['done'][code] = ingest(sb, code, cur, eff)
        save_progress(p)   # 1本ごとに記録（途中で止まっても続きから）

if __name__ == '__main__': main(sys.argv[1:])
