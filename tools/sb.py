"""Supabase に「自分として」読み書きする（.yuri-login のメールとパスワードでログイン。RLS はそのまま）。
鍵は config.js の公開用のもの。service_role は使わない。"""
import json, os, re, urllib.request, urllib.error

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

def _conf():
    js = open(os.path.join(ROOT, 'config.js'), encoding='utf-8').read()
    url = os.environ.get('SUPABASE_URL') or re.search(r"supabaseUrl:\s*'([^']+)'", js)[1]
    key = os.environ.get('SUPABASE_KEY') or re.search(r"supabaseKey:\s*'([^']+)'", js)[1]
    return url.rstrip('/'), key

def _login_info():
    if os.environ.get('YURI_EMAIL'): return os.environ['YURI_EMAIL'], os.environ['YURI_PASSWORD']
    path = os.path.join(ROOT, '.yuri-login')
    if not os.path.exists(path): raise SystemExit('.yuri-login がない（yuri-login.example をコピーして、自分で書く）')
    kv = dict(l.split('=', 1) for l in open(path, encoding='utf-8').read().splitlines() if '=' in l and not l.startswith('#'))
    return kv['YURI_EMAIL'].strip(), kv['YURI_PASSWORD'].strip()

class SB:
    def __init__(self):
        self.url, self.key = _conf()
        email, pw = _login_info()
        r = self._req('POST', '/auth/v1/token?grant_type=password', {'email': email, 'password': pw}, auth=False)
        self.token = r['access_token']; self.uid = r['user']['id']

    def _req(self, method, path, body=None, auth=True, prefer=None):
        h = {'apikey': self.key, 'Content-Type': 'application/json'}
        if auth: h['Authorization'] = 'Bearer ' + self.token
        if prefer: h['Prefer'] = prefer
        data = json.dumps(body).encode() if body is not None else None
        req = urllib.request.Request(self.url + path, data=data, headers=h, method=method)
        try:
            with urllib.request.urlopen(req, timeout=60) as res:
                t = res.read().decode()
                return json.loads(t) if t else None
        except urllib.error.HTTPError as e:
            raise SystemExit(f'{method} {path.split("?")[0]} → {e.code}: {e.read().decode()[:300]}')

    def select(self, table, query=''):
        out, off = [], 0
        while True:
            page = self._req('GET', f'/rest/v1/{table}?{query}&offset={off}&limit=1000')
            out += page; off += 1000
            if len(page) < 1000: return out

    def upsert(self, table, rows, on):
        out = []
        for i in range(0, len(rows), 500):
            out += self._req('POST', f'/rest/v1/{table}?on_conflict={on}', rows[i:i + 500], prefer='resolution=merge-duplicates,return=representation') or []
        return out

    def insert(self, table, rows):
        return self._req('POST', f'/rest/v1/{table}', rows, prefer='return=representation') or []

    def update(self, table, query, fields):
        return self._req('PATCH', f'/rest/v1/{table}?{query}', fields, prefer='return=representation') or []

    def delete(self, table, query):
        return self._req('DELETE', f'/rest/v1/{table}?{query}')
