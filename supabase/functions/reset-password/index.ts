// ZYX: forgot password (11/12).
// The app never learns another person's email, so the two steps run here with the service key:
//   { action: 'start',  login }                  → sends the 6-digit recovery code to the account's own email and
//                                                  returns a masked hint of that address
//   { action: 'finish', login, code, password }  → checks the code, sets the new password, returns the username
// `login` is a username or an email. An account that only signs in with Google has no password: 'google'.
// Answers: { kind: 'sent', hint } | { kind: 'ok', username } | { kind: 'none' | 'google' | 'wrong' | 'weak' | 'soon' | 'error' }
import { createClient } from 'npm:@supabase/supabase-js@2';

const URL = Deno.env.get('SUPABASE_URL')!;
const SERVICE = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const admin = createClient(URL, SERVICE, { auth: { persistSession: false, autoRefreshToken: false } });

const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type' };
const json = (body: unknown) => new Response(JSON.stringify(body), { headers: { ...cors, 'Content-Type': 'application/json' } });

// t•••••@gmail.com: enough to recognise your own address, not enough to learn someone else's
function mask(email: string) {
  const [name, domain] = email.split('@');
  return `${name.slice(0, 1)}${'•'.repeat(Math.max(3, Math.min(6, name.length - 1)))}@${domain}`;
}

async function findAccount(login: string): Promise<{ id: string; email: string; username: string | null; password: boolean } | null> {
  const l = login.trim().toLowerCase();
  let id: string | null = null;
  let username: string | null = null;
  // A failed lookup is an error, never "no such account" (12/12: a missing grant on profiles answered 403 and every
  // account was reported as not found)
  if (l.includes('@')) {
    const { data, error } = await admin.rpc('user_id_by_email', { p_email: l });
    if (error) throw new Error(`user_id_by_email: ${error.message}`);
    id = (data as string | null) ?? null;
  } else {
    if (!/^[a-z0-9_.]{3,20}$/.test(l)) return null;
    const { data, error } = await admin.from('profiles').select('id, username').eq('username', l).maybeSingle();
    if (error) throw new Error(`profiles by username: ${error.message}`);
    id = data?.id ?? null;
    username = data?.username ?? null;
  }
  if (!id) return null;
  const { data: u, error: ue } = await admin.auth.admin.getUserById(id);
  if (ue) throw new Error(`getUserById: ${ue.message}`);
  const user = u?.user;
  if (!user?.email) return null;
  if (!username) {
    const { data, error } = await admin.from('profiles').select('username').eq('id', id).maybeSingle();
    if (error) throw new Error(`profiles by id: ${error.message}`);
    username = data?.username ?? null;
  }
  const providers = (user.app_metadata?.providers as string[] | undefined) ?? [];
  return { id, email: user.email, username, password: providers.includes('email') };
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  try {
    const body = await req.json().catch(() => ({}));
    const action = String(body.action ?? '');
    const login = String(body.login ?? '').slice(0, 120);
    if (!login || (action !== 'start' && action !== 'finish')) return json({ kind: 'error' });

    const acc = await findAccount(login);
    if (!acc) return json({ kind: 'none' });
    if (!acc.password || !acc.username) return json({ kind: 'google' });

    if (action === 'start') {
      const { error } = await admin.auth.resetPasswordForEmail(acc.email);
      if (error) return json({ kind: error.status === 429 ? 'soon' : 'error' });
      return json({ kind: 'sent', hint: mask(acc.email) });
    }

    const code = String(body.code ?? '').replace(/\D/g, '');
    const password = String(body.password ?? '');
    if (password.length < 6 || password.length > 72) return json({ kind: 'weak' });
    if (!/^\d{6,8}$/.test(code)) return json({ kind: 'wrong' });
    // a client of its own: verifyOtp signs that client in, and the admin client must keep the service key
    const once = createClient(URL, SERVICE, { auth: { persistSession: false, autoRefreshToken: false } });
    const v = await once.auth.verifyOtp({ email: acc.email, token: code, type: 'recovery' });
    if (v.error || !v.data.user || v.data.user.id !== acc.id) return json({ kind: 'wrong' });
    const up = await admin.auth.admin.updateUserById(acc.id, { password });
    if (up.error) return json({ kind: 'error' });
    return json({ kind: 'ok', username: acc.username });
  } catch (e) {
    console.error('reset-password', String((e as Error)?.message ?? e));
    return json({ kind: 'error' });
  }
});
