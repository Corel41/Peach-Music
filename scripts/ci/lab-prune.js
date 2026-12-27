// CI: removes ZYX Lab update files that no update uses any more.
// Every push to `lab` uploads the changed files of that update to the Supabase Storage bucket "lab-updates"
// (scripts/ci/lab-publish.js) and nothing was ever removed: three days of pushes came to 2.3 GB on a 1 GB plan.
// Kept: every file the two current manifests (<runtime>/latest-ios.json, latest-android.json) point to, and the
// manifests themselves. Removed: every other file under <runtime>/files/.
// Nothing is removed unless BOTH manifests were read and each lists a bundle and assets. DRY_RUN=1 only prints.
// Needs the SUPABASE_SECRET_KEY secret.
const fs = require('fs');
const { createClient } = require('@supabase/supabase-js');

const SUPABASE = 'https://ykekybcmliysyvqfyytx.supabase.co';
const BUCKET = 'lab-updates';
const KEY = process.env.SUPABASE_SECRET_KEY;
const DRY = process.env.DRY_RUN === '1';
if (!KEY) {
  console.error('Missing SUPABASE_SECRET_KEY (GitHub Actions secret)');
  process.exit(1);
}
const db = createClient(SUPABASE, KEY, { auth: { persistSession: false } });
const runtime = JSON.parse(fs.readFileSync('app.json', 'utf8')).expo.runtimeVersion;
const MARK = `/object/public/${BUCKET}/`;

async function manifest(platform) {
  const { data, error } = await db.storage.from(BUCKET).download(`${runtime}/latest-${platform}.json`);
  if (error) throw new Error(`latest-${platform}.json: ${error.message ?? JSON.stringify(error)}`);
  const m = JSON.parse(Buffer.from(await data.arrayBuffer()).toString('utf8'));
  const urls = [m.launchAsset?.url, ...(m.assets ?? []).map((a) => a.url)].filter(Boolean);
  if (!m.launchAsset?.url || urls.length < 2) throw new Error(`latest-${platform}.json lists no bundle or no assets`);
  return urls.map((u) => decodeURIComponent(u.slice(u.indexOf(MARK) + MARK.length)));
}

async function listAll(dir) {
  const out = [];
  for (let offset = 0; ; offset += 1000) {
    const { data, error } = await db.storage.from(BUCKET).list(dir, { limit: 1000, offset, sortBy: { column: 'name', order: 'asc' } });
    if (error) throw new Error(`list ${dir}: ${error.message ?? JSON.stringify(error)}`);
    out.push(...data.filter((f) => f.id)); // folders have no id
    if (data.length < 1000) return out;
  }
}

(async () => {
  const keep = new Set([...(await manifest('ios')), ...(await manifest('android'))]);
  const dir = `${runtime}/files`;
  const files = await listAll(dir);
  const mb = (list) => (list.reduce((s, f) => s + (f.metadata?.size ?? 0), 0) / 1048576).toFixed(1);
  const old = files.filter((f) => !keep.has(`${dir}/${f.name}`));
  const kept = files.filter((f) => keep.has(`${dir}/${f.name}`));
  console.log(`${files.length} files (${mb(files)} MB) · in use: ${kept.length} (${mb(kept)} MB) · not in use: ${old.length} (${mb(old)} MB)`);
  if (kept.length < keep.size * 0.9) throw new Error(`only ${kept.length} of the ${keep.size} files in use were found: not removing anything`);
  if (DRY) return console.log('DRY_RUN: nothing removed');
  for (let i = 0; i < old.length; i += 100) {
    const { error } = await db.storage.from(BUCKET).remove(old.slice(i, i + 100).map((f) => `${dir}/${f.name}`));
    if (error) throw new Error(`remove: ${error.message ?? JSON.stringify(error)}`);
  }
  console.log(`removed ${old.length} files (${mb(old)} MB)`);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
