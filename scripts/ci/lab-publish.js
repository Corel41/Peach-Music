// CI (lab branch): publishes the JS bundle made by `expo export` (dist/) as a ZYX Lab update.
// Files go to the Supabase Storage bucket "lab-updates" under <runtime>/files/ (names are content hashes, so files that
// did not change are not uploaded again); then <runtime>/latest-<platform>.json is replaced with the new manifest,
// which the lab-updates Edge Function hands to the app (Expo Updates protocol v1).
// Needs the SUPABASE_SECRET_KEY secret (GitHub → Settings → Secrets and variables → Actions).
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { createClient } = require('@supabase/supabase-js');

const SUPABASE = 'https://ykekybcmliysyvqfyytx.supabase.co';
const BUCKET = 'lab-updates';
const KEY = process.env.SUPABASE_SECRET_KEY;
if (!KEY) {
  console.error('Missing SUPABASE_SECRET_KEY (GitHub Actions secret)');
  process.exit(1);
}
const db = createClient(SUPABASE, KEY, { auth: { persistSession: false } });
const runtime = JSON.parse(fs.readFileSync('app.json', 'utf8')).expo.runtimeVersion;
const expoClient = JSON.parse(fs.readFileSync('dist/expo-config.json', 'utf8'));
const meta = JSON.parse(fs.readFileSync('dist/metadata.json', 'utf8'));

const MIME = {
  png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', svg: 'image/svg+xml',
  ttf: 'font/ttf', otf: 'font/otf', woff: 'font/woff', woff2: 'font/woff2', mp3: 'audio/mpeg', m4a: 'audio/mp4',
  wav: 'audio/wav', mp4: 'video/mp4', json: 'application/json', lottie: 'application/json',
};
const b64url = (buf) => buf.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const publicUrl = (p) => `${SUPABASE}/storage/v1/object/public/${BUCKET}/${p}`;

// Content-hashed files that are already there come back as a "duplicate" error (409), sometimes with no message at all
// (07/12 run failed on "<none>"): that is fine. Anything else is retried a few times before giving up.
async function put(objectPath, body, contentType, upsert) {
  for (let attempt = 1; ; attempt++) {
    const { error } = await db.storage.from(BUCKET).upload(objectPath, body, { contentType, upsert, cacheControl: upsert ? '0' : '31536000' });
    if (!error) return;
    const status = String(error.statusCode ?? error.status ?? '');
    const msg = String(error.message ?? '');
    if (!upsert && (status === '409' || /exists|duplicate/i.test(msg) || /exists|duplicate/i.test(JSON.stringify(error)))) return;
    if (attempt >= 4) throw new Error(`${objectPath}: ${msg || status || JSON.stringify(error)}`);
    console.log(`retry ${attempt} for ${objectPath}: ${msg || status || JSON.stringify(error)}`);
    await new Promise((r) => setTimeout(r, 1500 * attempt));
  }
}

// Stored under the SHA-256 of the bytes themselves (07/12 fix): the file names expo export gives are not a hash of the
// final bytes — the Hermes bundle kept its name between two builds while its bytes changed, so the old file was kept
// ("already there"), the manifest carried the new hash, and the phone refused the download ("Failed to load all assets").
async function asset(rel, contentType, ext) {
  const buf = fs.readFileSync(path.join('dist', rel));
  const hash = b64url(crypto.createHash('sha256').update(buf).digest());
  const objectPath = `${runtime}/files/${hash}${ext}`;
  await put(objectPath, buf, contentType, false);
  return {
    hash,
    key: crypto.createHash('md5').update(buf).digest('hex'),
    contentType,
    fileExtension: ext,
    url: publicUrl(objectPath),
  };
}

// iOS and Android are published apart: a platform whose code, pictures and settings are those of its current update is
// left alone, so a change made only in *.android.* files gives iPhones nothing to download, and the other way round.
// The bundle is compared by the name expo export gives it: that follows the platform's own code, while the bytes differ
// on every export (a temporary folder's path is written into them). FORCE_PUBLISH=1 publishes both whatever they hold.
async function current(platform) {
  try {
    const { data, error } = await db.storage.from(BUCKET).download(`${runtime}/latest-${platform}.json`);
    return error ? null : JSON.parse(Buffer.from(await data.arrayBuffer()).toString('utf8'));
  } catch {
    return null; // unreadable: publish
  }
}
const keysOf = (list) => list.map((a) => a.hash).sort().join();
function unchanged(old, next) {
  return !!old?.extra?.bundle && old.extra.bundle === next.extra.bundle && keysOf(old.assets ?? []) === keysOf(next.assets) && JSON.stringify(old.extra.expoClient) === JSON.stringify(next.extra.expoClient);
}

(async () => {
  for (const platform of ['ios', 'android']) {
    const fm = meta.fileMetadata[platform];
    if (!fm) continue;
    const assets = [];
    for (const a of fm.assets) assets.push(await asset(a.path, MIME[a.ext] ?? 'application/octet-stream', `.${a.ext}`));
    const extra = { expoClient, commit: process.env.GITHUB_SHA ?? null, bundle: path.basename(fm.bundle) };
    if (process.env.FORCE_PUBLISH !== '1' && unchanged(await current(platform), { assets, extra })) {
      console.log(`${platform}: nothing changed, the current update stays`);
      continue;
    }
    const launchAsset = await asset(fm.bundle, 'application/javascript', '.bundle');
    const manifest = {
      id: crypto.randomUUID(),
      createdAt: new Date().toISOString(),
      runtimeVersion: runtime,
      launchAsset,
      assets,
      metadata: {},
      extra,
    };
    await put(`${runtime}/latest-${platform}.json`, Buffer.from(JSON.stringify(manifest)), 'application/json', true);
    console.log(`${platform}: update ${manifest.id} · ${assets.length} assets · runtime ${runtime}`);
  }
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
