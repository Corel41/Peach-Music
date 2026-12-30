// ZYX: "Send to developer" (Settings › Log). The app sends one day's scrubbed log and this function mails it to the
// developer through Resend.
//
// Request body: { device_id, day, model, platform, os, app_version, update_id, crashes, errors, log }
// Answers: { ok: true } | 400 { error: 'missing' } | 429 { error: 'limit' } | 500 { error: 'config' | 'mail' }
//
// Edge Function secrets (Supabase dashboard → Edge Functions → Secrets):
//   RESEND_API_KEY  required
//   SEND_LOG_TO     required, the mailbox that receives the log
//   SEND_LOG_FROM   optional, the verified sender (default: ZYX Logs <onboarding@resend.dev>)
const FROM = Deno.env.get('SEND_LOG_FROM') ?? 'ZYX Logs <onboarding@resend.dev>';
const TO = Deno.env.get('SEND_LOG_TO') ?? Deno.env.get('DEV_EMAIL') ?? '';
const KEY = Deno.env.get('RESEND_API_KEY') ?? '';
const MAX_LOG = 1048576; // 1 M characters, same as upload_device_log
const EVERY_MS = 10 * 60 * 1000; // one mail per device every 10 minutes
const lastSent = new Map<string, number>();

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

const clean = (v: unknown, max: number) => String(v ?? '').slice(0, max);

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', {
      headers: { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type' },
    });
  }
  try {
    const body = await req.json().catch(() => ({}));
    const deviceId = clean(body.device_id, 120).trim();
    const day = clean(body.day, 10).trim();
    const log = typeof body.log === 'string' ? body.log.slice(-MAX_LOG) : '';
    if (!deviceId || !/^\d{4}-\d{2}-\d{2}$/.test(day) || !log) return json({ error: 'missing' }, 400);

    const now = Date.now();
    for (const [id, at] of lastSent) {
      if (now - at >= EVERY_MS) lastSent.delete(id);
    }
    if (now - (lastSent.get(deviceId) ?? 0) < EVERY_MS) return json({ error: 'limit' }, 429);
    lastSent.set(deviceId, now);

    if (!KEY || !TO) return json({ error: 'config' }, 500);

    const model = clean(body.model, 120) || 'unknown device';
    const platform = clean(body.platform, 20);
    const os = clean(body.os, 60);
    const appVersion = clean(body.app_version, 60);
    const updateId = clean(body.update_id, 120);
    const crashes = clean(body.crashes, 10) || '0';
    const errors = clean(body.errors, 10) || '0';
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
