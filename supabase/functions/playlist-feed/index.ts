// playlist-feed: cached public server function that reads a YouTube playlist's official Atom/RSS feed
// and returns video IDs + titles without exposing any YouTube Data API key in the browser.

const CACHE_TTL_MS = 5 * 60 * 1000;
const cache = new Map<string, { at: number; data: { ok: true; list: string; title: string; ids: string[]; portraits: string[]; items: { id: string; title: string }[] } }>();

const ORIGINS = [
  "https://scpscntc-testing092.vercel.app",
  "https://ntc-v2.me-talhajubair.workers.dev",
  ...(Deno.env.get("EXTRA_ORIGINS") || "").split(",").map((s) => s.trim()).filter(Boolean),
];

function cors(origin: string | null) {
  const allow = origin && (ORIGINS.includes(origin) || /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin))
    ? origin
    : "*";
  return {
    "Access-Control-Allow-Origin": allow,
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Vary": "Origin",
  };
}

function decodeXml(s: string) {
  return s
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'");
}

function parsePlaylistFeed(xml: string, list: string) {
  const feedTitleMatch = xml.match(/<feed[^>]*>[\s\S]*?<title>([\s\S]*?)<\/title>/i);
  const title = feedTitleMatch ? decodeXml(feedTitleMatch[1].trim()) : "";
  const items: { id: string; title: string }[] = [];
  const seen = new Set<string>();
  const entryRe = /<entry>([\s\S]*?)<\/entry>/gi;
  let m: RegExpExecArray | null;
  while ((m = entryRe.exec(xml)) !== null) {
    const block = m[1];
    const idMatch = block.match(/<yt:videoId>([A-Za-z0-9_-]{6,20})<\/yt:videoId>/i);
    if (!idMatch) continue;
    const id = idMatch[1];
    if (seen.has(id)) continue;
    seen.add(id);
    const tMatch = block.match(/<title>([\s\S]*?)<\/title>/i);
    items.push({ id, title: tMatch ? decodeXml(tMatch[1].trim()) : "" });
  }
  return { ok: true as const, list, title, ids: items.map((x) => x.id), items };
}

Deno.serve(async (req) => {
  const baseHeaders = {
    ...cors(req.headers.get("origin")),
    "content-type": "application/json; charset=utf-8",
    "Cache-Control": "public, max-age=300, s-maxage=300",
  };
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: baseHeaders });
  if (req.method !== "GET" && req.method !== "POST") {
    return new Response(JSON.stringify({ ok: false, error: "Method not allowed" }), { status: 405, headers: baseHeaders });
  }

  let list = new URL(req.url).searchParams.get("list") || "";
  if (!list && req.method === "POST") {
    try {
      const body = await req.json();
      if (body && typeof body.list === "string") list = body.list;
    } catch { /* ignore */ }
  }
  list = list.trim();
  if (!/^[A-Za-z0-9_-]{8,64}$/.test(list)) {
    return new Response(JSON.stringify({ ok: false, error: "Invalid playlist id" }), { status: 400, headers: baseHeaders });
  }

  const now = Date.now();
  const hit = cache.get(list);
  if (hit && now - hit.at < CACHE_TTL_MS) {
    return new Response(JSON.stringify(hit.data), { status: 200, headers: baseHeaders });
  }

  try {
    const feedUrl = `https://www.youtube.com/feeds/videos.xml?playlist_id=${encodeURIComponent(list)}`;
    const res = await fetch(feedUrl, { headers: { accept: "application/atom+xml, application/xml, text/xml" } });
    if (!res.ok) {
      if (hit) return new Response(JSON.stringify(hit.data), { status: 200, headers: baseHeaders });
      return new Response(JSON.stringify({ ok: false, error: `Upstream ${res.status}` }), { status: 502, headers: baseHeaders });
    }
    const xml = await res.text();
    const parsed = parsePlaylistFeed(xml, list);
    if (!parsed.ids.length) {
      return new Response(JSON.stringify({ ok: false, error: "No videos found in playlist feed" }), { status: 404, headers: baseHeaders });
    }
    const portraits = (await Promise.all(parsed.ids.map(async (id) => {
      try {
        const r = await fetch(`https://i.ytimg.com/vi/${id}/oardefault.jpg`, { method: "HEAD", signal: AbortSignal.timeout(2000) });
        return r.ok ? id : null;
      } catch {
        return null;
      }
    }))).filter((id): id is string => Boolean(id));
    const payload = { ...parsed, portraits };
    cache.set(list, { at: now, data: payload });
    return new Response(JSON.stringify(payload), { status: 200, headers: baseHeaders });
  } catch (err) {
    if (hit) return new Response(JSON.stringify(hit.data), { status: 200, headers: baseHeaders });
    return new Response(JSON.stringify({ ok: false, error: err instanceof Error ? err.message : "Feed fetch failed" }), { status: 502, headers: baseHeaders });
  }
});
