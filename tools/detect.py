"""改正の検知（GitHub Actions が毎週動かす）。確定した改正だけ（JICPA の一覧に載る今の版の PDF が変わったとき）
取り込み済みの基準について、今の版のファイルが入っているものと違えば revisions に「未確認」で残す。
結果は成功・失敗とも checks に残す（アプリの「最近チェックできていません」に使う）。"""
import os, re, sys
sys.path.insert(0, os.path.dirname(__file__))
import jicpa
from sb import SB

def kdate(s):
    m = re.match(r'(\d{4})年(\d+)月(\d+)日', re.sub(r'[０-９]', lambda c: chr(ord(c[0]) - 0xfee0), s or ''))
    return f'{m[1]}-{int(m[2]):02d}-{int(m[3]):02d}' if m else None

def main():
    sb = SB()
    try:
        cur = jicpa.current()
        if len(cur) < 30: raise RuntimeError(f'一覧が読めていない（{len(cur)}本）')
        have = {}
        for s in sb.select('standards', 'rulebook=eq.kanki&select=code,source_file'):
            have.setdefault(s['code'], set()).add(s['source_file'])
        known = {(r['code'], r['source_file']) for r in sb.select('revisions', 'rulebook=eq.kanki&select=code,source_file')}
        new = []
        for code, v in cur.items():
            if code not in have or v['file'] in have[code] or (code, v['file']) in known: continue
            n = v['news'][0] if v['news'] else {}
            new.append({'rulebook': 'kanki', 'code': code, 'source_file': v['file'], 'pdf_url': v['url'], 'published_on': kdate(n.get('date')), 'compare_url': n.get('url') and (n['url'] if n['url'].startswith('http') else 'https://jicpa.or.jp' + n['url']), 'state': 'new'})
        if new: sb.insert('revisions', new)
        # 適用日が来た版を「今の版」に切り替える
        from datetime import date
        for s in sb.select('standards', f'is_current=eq.false&effective_from=lte.{date.today()}&select=id,rulebook,code'):
            sb.update('standards', f'rulebook=eq.{s["rulebook"]}&code=eq.{s["code"]}&id=neq.{s["id"]}', {'is_current': False})
            sb.update('standards', f'id=eq.{s["id"]}', {'is_current': True, 'effective_from': None})
        sb.insert('checks', [{'ok': True, 'note': f'{len(cur)}本を確認・改正 {len(new)}件'}])
        print('ok', len(cur), 'new', [r['code'] for r in new])
    except Exception as e:
        sb.insert('checks', [{'ok': False, 'note': str(e)[:300]}])
        raise

if __name__ == '__main__': main()
