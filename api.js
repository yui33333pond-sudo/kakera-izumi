// Supabase に、軽い fetch だけで話す（大きなライブラリを読まないので起動が速い）
// ログインは前のユリと同じ保管場所を使うので、入り直さなくていい。RLS で本人のものだけ
const C = window.KAKERA_CONFIG || {};
const URL0 = (C.supabaseUrl || '').replace(/\/$/, ''), KEY = C.supabaseKey || '';
const REF = (URL0.match(/https:\/\/([^.]+)\./) || [])[1] || 'x';
const SKEY = `sb-${REF}-auth-token`;

let ses = null;
try { ses = JSON.parse(localStorage.getItem(SKEY) || 'null'); } catch { ses = null; }
const save = (s) => { ses = s; try { s ? localStorage.setItem(SKEY, JSON.stringify(s)) : localStorage.removeItem(SKEY); } catch {} };

async function authCall(grant, body) {
  const r = await fetch(`${URL0}/auth/v1/token?grant_type=${grant}`, { method: 'POST', headers: { apikey: KEY, 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error_description || j.msg || 'ログインできなかった');
  save({ ...j, expires_at: j.expires_at || Math.floor(Date.now() / 1000) + (j.expires_in || 3600) });
  return ses;
}
let refreshing = null;
async function token() {
  if (!ses) return null;
  if ((ses.expires_at || 0) - 60 > Date.now() / 1000) return ses.access_token;
  refreshing ||= authCall('refresh_token', { refresh_token: ses.refresh_token }).catch(() => { save(null); return null; }).finally(() => { refreshing = null; });
  const s = await refreshing;
  return s && s.access_token;
}

export const auth = {
  signedIn: () => !!ses,
  user: () => ses && ses.user,
  signIn: (email, password) => authCall('password', { email, password }),
  signOut: () => save(null),
  // 自分のパスワードを変える（ログイン中の本人だけができる）
  async setPassword(password) {
    const t = await token();
    const r = await fetch(`${URL0}/auth/v1/user`, { method: 'PUT', headers: { apikey: KEY, Authorization: `Bearer ${t}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ password }) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.msg || j.error_description || `変えられなかった（${r.status}）`);
    return j;
  },
};

// q('scenes', 'select=*&order=sort') / q('summaries', 'paragraph_id=eq.x', { method: 'PATCH', body })
export async function q(table, query = '', opt = {}) {
  const t = await token();
  if (!t) throw Object.assign(new Error('ログインが切れた'), { auth: true });
  const h = { apikey: KEY, Authorization: `Bearer ${t}`, 'Content-Type': 'application/json' };
  if (opt.method && opt.method !== 'GET') h.Prefer = opt.prefer || 'return=representation';
  const r = await fetch(`${URL0}/rest/v1/${table}${query ? '?' + query : ''}`, { method: opt.method || 'GET', headers: h, body: opt.body ? JSON.stringify(opt.body) : undefined });
  if (r.status === 401) { save(null); throw Object.assign(new Error('ログインが切れた'), { auth: true }); }
  const txt = await r.text();
  const j = txt ? JSON.parse(txt) : null;
  if (!r.ok) throw new Error((j && (j.message || j.hint)) || `うまくいかなかった（${r.status}）`);
  return j;
}
export const enc = (s) => encodeURIComponent(s);
