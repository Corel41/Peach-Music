// ZYX: "Send to developer" (Settings › Log). The app sends one day's scrubbed log and this function mails it to the
// developer through Resend.
//
// Request body: { device_id, day, model, platform, os, app_version, update_id, crashes, errors, log }
// Answers: { ok: true } | 400 { error: 'missing' | 'bad_json' } | 405 { error: 'method' } | 500 { error: 'config' | 'mail' }
//
// Edge Function secrets (Supabase dashboard → Edge Functions → Secrets):
//   RESEND_API_KEY  required
//   SEND_LOG_TO     required, the mailbox that receives the log
//   SEND_LOG_FROM   optional, the verified sender (default: ZYX Logs <onboarding@resend.dev>)
const FROM = Deno.env.get('SEND_LOG_FROM') ?? 'ZYX Logs <onboarding@resend.dev>';
const TO = Deno.env.get('SEND_LOG_TO') ?? Deno.env.get('DEV_EMAIL') ?? '';
const KEY = Deno.env.get('RESEND_API_KEY') ?? '';
const MAX_LOG = 1048576; // 1 M characters, same as upload_device_log

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

// The live function accepts numbers as well as text, but not null or missing.
const str = (v: unknown) => (v == null ? '' : String(v));

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', {
      headers: { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type' },
    });
  }
  if (req.method !== 'POST') return json({ error: 'method' }, 405);
  try {
    let body: Record<string, unknown>;
    try {
      body = await req.json();
    } catch {
      return json({ error: 'bad_json' }, 400);
    }
    if (!body || typeof body !== 'object' || Array.isArray(body)) body = {};
    const deviceId = str(body.device_id).trim();
    const day = str(body.day).slice(0, 10) || new Date().toISOString().slice(0, 10);
    const log = str(body.log).slice(-MAX_LOG);
    if (!deviceId || !log) return json({ error: 'missing' }, 400);

    if (!KEY || !TO) return json({ error: 'config' }, 500);

    const model = str(body.model).slice(0, 120) || 'unknown device';
    const platform = str(body.platform).slice(0, 20);
    const os = str(body.os).slice(0, 60);
    const appVersion = str(body.app_version).slice(0, 60);
    const updateId = str(body.update_id).slice(0, 120);
    const crashes = str(body.crashes).slice(0, 10) || '0';
    const errors = str(body.errors).slice(0, 10) || '0';
    const head = [
      `ZYX log · ${day}`,
      `Device: ${model} · ${platform} ${os} · ZYX ${appVersion} · update ${updateId.slice(0, 8)}`,
      `Device id: ${deviceId} · crashes: ${crashes} · errors: ${errors}`,
      '',
    ].join('\n');

    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        from: FROM,
        to: [TO],
        subject: `ZYX log · ${day} · ${model}`,
        text: head + log,
      }),
    });
    if (!res.ok) {
      console.error('send-log resend', res.status, (await res.text()).slice(0, 300));
      return json({ error: 'mail' }, 500);
    }
    return json({ ok: true });
  } catch (e) {
    console.error('send-log', String((e as Error)?.message ?? e));
    return json({ error: 'mail' }, 500);
  }
});
