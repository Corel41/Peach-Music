// ZYX Lab update server (07/12): answers the expo-updates library in the ZYX Lab test app with the newest update,
// following the Expo Updates protocol v1 (https://docs.expo.dev/technical-specs/expo-updates-1/), modelled on Expo's
// reference server (github.com/expo/custom-expo-updates-server). Only for Tyson's test app: stable and beta still use
// Expo. The manifest is prepared by scripts/ci/lab-publish.js and kept in the Storage bucket "lab-updates".
// Deployed with JWT checks off: the app asks without signing in. It only ever reads.
const BUCKET = 'lab-updates';

Deno.serve(async (req) => {
  const url = new URL(req.url);
  const platform = req.headers.get('expo-platform') ?? url.searchParams.get('platform');
  const runtime = req.headers.get('expo-runtime-version') ?? url.searchParams.get('runtime-version');
  if (platform !== 'ios' && platform !== 'android') return new Response('expo-platform must be ios or android', { status: 400 });
  if (!runtime || !/^[\w.-]{1,40}$/.test(runtime)) return new Response('missing expo-runtime-version', { status: 400 });

  // read through the API with the service key (not the public CDN link), so a new update shows up at once
  const res = await fetch(`${Deno.env.get('SUPABASE_URL')}/storage/v1/object/${BUCKET}/${runtime}/latest-${platform}.json`, {
    headers: { Authorization: `Bearer ${Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')}` },
  });
  if (!res.ok) return new Response('no update for this runtime', { status: 404 });
  const manifest = await res.text();

  // the app already runs this update: tell it so instead of sending the same manifest back
  const current = req.headers.get('expo-current-update-id');
  const id = (JSON.parse(manifest) as { id: string }).id;
  const boundary = `zyx-${crypto.randomUUID()}`;
  const part =
    current && current.toLowerCase() === id.toLowerCase()
      ? `Content-Disposition: form-data; name="directive"\r\nContent-Type: application/json; charset=utf-8\r\n\r\n${JSON.stringify({ type: 'noUpdateAvailable' })}`
      : `Content-Disposition: form-data; name="manifest"\r\nContent-Type: application/json; charset=utf-8\r\n\r\n${manifest}`;
  return new Response(`--${boundary}\r\n${part}\r\n--${boundary}--\r\n`, {
    headers: {
      'content-type': `multipart/mixed; boundary=${boundary}`,
      'expo-protocol-version': '1',
      'expo-sfv-version': '0',
      'cache-control': 'private, max-age=0',
    },
  });
});
