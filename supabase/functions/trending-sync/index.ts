// ZYX: stores each country's weekly "Top 100 Songs" chart in the table trending_weekly. Runs once a day (pg_cron, file
// 007_trending.sql). The app adds the stored weeks up for Top Month / Top Year, and shows the newest week as Trending.
//
// 09/12 rewrite. The first version read charts.youtube.com; since 17/11 that site answers 403 to this function, so
// nothing was stored for three weeks. YouTube Music's Charts page is no way either: from the server it only says
// "YouTube Music is only available to Premium members". What does work (checked with ?probe on 09/12): searching
// YouTube Music for "Top 100 Songs <country>" finds the playlist YouTube Charts publishes for that country ("Chart •
// YouTube Charts"), and the playlist's 100 songs can be read in order. That is what is stored, by rank.
// No view counts come with it (views stay null; the app's sum falls back to rank points), and no past weeks.
//
//   ?force=1      ignore the "at most once every 6 hours" rule
//   ?probe=VN     read one country and answer with what was found, WITHOUT storing anything (for checking)
//   ?only=VN,KR   sync just these countries
//
// Deploy with "Enforce JWT verification" OFF (cron calls with the publishable key, not a JWT). SUPABASE_URL and
// SUPABASE_SERVICE_ROLE_KEY are given to the function by Supabase; no key is written in this file.
import { createClient } from 'npm:@supabase/supabase-js@2';

// code: the names the chart's title may use ("Top 100 Songs <name>"); the first one is searched for.
// A country YouTube Charts has no chart for simply finds nothing and is skipped (see the run's report).
const COUNTRIES: Record<string, string[]> = {
  ZZ: ['Global'], VN: ['Vietnam'], KR: ['South Korea', 'Korea'], US: ['United States', 'USA'], GB: ['United Kingdom', 'UK'],
  JP: ['Japan'], IN: ['India'], ID: ['Indonesia'], TH: ['Thailand'], PH: ['Philippines'], MY: ['Malaysia'], SG: ['Singapore'],
  TW: ['Taiwan'], HK: ['Hong Kong'], AU: ['Australia'], NZ: ['New Zealand'], CA: ['Canada'], FR: ['France'], DE: ['Germany'],
  ES: ['Spain'], IT: ['Italy'], NL: ['Netherlands'], BE: ['Belgium'], SE: ['Sweden'], NO: ['Norway'], DK: ['Denmark'],
  FI: ['Finland'], PL: ['Poland'], PT: ['Portugal'], IE: ['Ireland'], AT: ['Austria'], CH: ['Switzerland'],
  CZ: ['Czechia', 'Czech Republic'], HU: ['Hungary'], RO: ['Romania'], UA: ['Ukraine'], RU: ['Russia'],
  TR: ['Turkey', 'Türkiye'], IL: ['Israel'], SA: ['Saudi Arabia'], AE: ['United Arab Emirates', 'UAE'], EG: ['Egypt'],
  ZA: ['South Africa'], NG: ['Nigeria'], KE: ['Kenya'], TZ: ['Tanzania'], UG: ['Uganda'], ZW: ['Zimbabwe'], BR: ['Brazil'],
  MX: ['Mexico'], AR: ['Argentina'], CL: ['Chile'], CO: ['Colombia'], PE: ['Peru'], EC: ['Ecuador'], BO: ['Bolivia'],
  PY: ['Paraguay'], UY: ['Uruguay'], CR: ['Costa Rica'], PA: ['Panama'], GT: ['Guatemala'], HN: ['Honduras'],
  NI: ['Nicaragua'], SV: ['El Salvador'], DO: ['Dominican Republic'], EE: ['Estonia'], IS: ['Iceland'], LU: ['Luxembourg'],
  RS: ['Serbia'],
};
const MIN_HOURS_BETWEEN = 6;
const BATCH = 6; // countries read at the same time

// Monday (UTC) of the week holding d, as YYYY-MM-DD: the week's id
function weekStart(d: Date): string {
  const x = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  x.setUTCDate(x.getUTCDate() - ((x.getUTCDay() + 6) % 7));
  return x.toISOString().slice(0, 10);
}

async function ytm(endpoint: 'browse' | 'search', body: Record<string, unknown>) {
  const res = await fetch(`https://music.youtube.com/youtubei/v1/${endpoint}?prettyPrint=false`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Origin: 'https://music.youtube.com',
      Referer: 'https://music.youtube.com/',
      'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
    },
    body: JSON.stringify({ context: { client: { clientName: 'WEB_REMIX', clientVersion: '1.20241111.01.00', hl: 'en', gl: 'US' } }, ...body }),
  });
  if (!res.ok) throw new Error(`YouTube Music ${endpoint} ${res.status}`);
  return res.json();
}

// every object stored under `key`, anywhere in the answer (the page's layout changes; the item shapes do not)
function findAll(node: any, key: string, out: any[] = []): any[] {
  if (!node || typeof node !== 'object') return out;
  if (Array.isArray(node)) {
    for (const x of node) findAll(x, key, out);
    return out;
  }
  for (const k of Object.keys(node)) {
    if (k === key) out.push(node[k]);
    else findAll(node[k], key, out);
  }
  return out;
}
const runsText = (t: any): string => (t?.runs ?? []).map((r: any) => r?.text ?? '').join('');

type Hit = { id: string; title: string; sub: string };
// the playlists a search finds (the top card and the rows under it)
async function searchPlaylists(q: string): Promise<Hit[]> {
  const data = await ytm('search', { query: q });
  const hits: Hit[] = [];
  for (const it of [...findAll(data, 'musicCardShelfRenderer'), ...findAll(data, 'musicResponsiveListItemRenderer')]) {
    const id: string = it?.navigationEndpoint?.browseEndpoint?.browseId ?? it?.title?.runs?.[0]?.navigationEndpoint?.browseEndpoint?.browseId ?? findAll(it?.flexColumns?.[0], 'browseEndpoint')[0]?.browseId ?? '';
    const cols = (it?.flexColumns ?? []).map((c: any) => runsText(c?.musicResponsiveListItemFlexColumnRenderer?.text));
    const title = runsText(it?.title) || cols[0] || '';
    const sub = runsText(it?.subtitle) || cols[1] || '';
    if (id.startsWith('VL') && !hits.some((h) => h.id === id)) hits.push({ id, title, sub });
  }
  return hits;
}

type Row = { video_id: string; title: string; artist: string | null; thumb: string | null; rank: number; views: null };
async function playlistSongs(browseId: string): Promise<Row[]> {
  const data = await ytm('browse', { browseId });
  const rows: Row[] = [];
  const seen = new Set<string>();
  for (const it of findAll(data, 'musicResponsiveListItemRenderer')) {
    const id: string | undefined = it?.playlistItemData?.videoId ?? findAll(it?.overlay, 'watchEndpoint')[0]?.videoId;
    const cols = (it?.flexColumns ?? []).map((c: any) => c?.musicResponsiveListItemFlexColumnRenderer?.text);
    const title = runsText(cols[0]);
    if (!id || !title || seen.has(id)) continue;
    seen.add(id);
    // second column: the artists, then " • album • ..." — keep what stands before the first dot
    const artist = runsText(cols[1]).split(' • ')[0].trim() || null;
    const thumbs = it?.thumbnail?.musicThumbnailRenderer?.thumbnail?.thumbnails ?? [];
    rows.push({ video_id: id, title, artist, thumb: thumbs.length ? thumbs[thumbs.length - 1].url : null, rank: rows.length + 1, views: null });
    if (rows.length >= 100) break;
  }
  return rows;
}

const norm = (s: string) => s.toLowerCase().replace(/\s+/g, ' ').trim();
// a country's chart: the playlist published by YouTube Charts whose title is exactly "Top 100 Songs <one of its names>"
async function readCountry(code: string) {
  const names = COUNTRIES[code] ?? [];
  let hits: Hit[] = [];
  let pick: Hit | undefined;
  for (const name of names) {
    hits = await searchPlaylists(`Top 100 Songs ${name}`);
    pick = hits.find((h) => /youtube charts/i.test(h.sub) && names.some((n) => norm(h.title) === norm(`Top 100 Songs ${n}`)));
    if (pick) break;
  }
  return { hits, pick: pick ?? null, rows: pick ? await playlistSongs(pick.id) : ([] as Row[]) };
}

Deno.serve(async (req) => {
  const url = new URL(req.url);
  const json = (x: unknown) => new Response(JSON.stringify(x, null, 2), { headers: { 'Content-Type': 'application/json' } });

  const probe = url.searchParams.get('probe')?.toUpperCase();
  if (probe) {
    try {
      if (!COUNTRIES[probe]) return json({ country: probe, error: 'not in the list of countries' });
      const r = await readCountry(probe);
      return json({ country: probe, chosen: r.pick, songs: r.rows.length, first: r.rows.slice(0, 5), found: r.hits.slice(0, 8) });
    } catch (e) {
      return json({ country: probe, error: String(e) });
    }
  }

  const force = url.searchParams.get('force') === '1';
  const only = (url.searchParams.get('only') ?? '').toUpperCase().split(',').filter(Boolean);
  const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
  const { data: lastRow } = await db.from('trending_weekly').select('fetched_at').eq('region', 'ZZ').order('fetched_at', { ascending: false }).limit(1);
  const last = lastRow?.[0]?.fetched_at ? new Date(lastRow[0].fetched_at).getTime() : 0;
  if (!force && !only.length && Date.now() - last < MIN_HOURS_BETWEEN * 3600e3) return json({ skip: 'synced less than 6 hours ago' });

  const week = weekStart(new Date());
  const now = new Date().toISOString();
  const stored: Record<string, unknown> = {};
  const skipped: Record<string, unknown> = {};
  const store = async (code: string) => {
    try {
      const r = await readCountry(code);
      if (!r.pick) return (skipped[code] = 'no "Top 100 Songs" chart found');
      if (r.rows.length < 20) return (skipped[code] = `only ${r.rows.length} songs read from ${r.pick.title}`);
      // one clean list per country and week: the day's chart replaces what was stored earlier this week
      await db.from('trending_weekly').delete().eq('region', code).eq('week_start', week);
      const { error } = await db.from('trending_weekly').insert(r.rows.map((x) => ({ ...x, region: code, week_start: week, fetched_at: now })));
      if (error) skipped[code] = error.message;
      else stored[code] = `${r.rows.length} songs · ${r.pick.title} · #1 ${r.rows[0]?.title}`;
    } catch (e) {
      skipped[code] = String(e);
    }
  };
  const all = Object.keys(COUNTRIES);
  const list = only.length ? all.filter((c) => only.includes(c)) : all;
  for (let i = 0; i < list.length; i += BATCH) await Promise.all(list.slice(i, i + BATCH).map(store));
  return json({ week, stored: Object.keys(stored).length, skipped: Object.keys(skipped).length, details: { stored, skipped } });
});
