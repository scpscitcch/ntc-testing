// Vercel Serverless Function for /share/<event> link previews (T16)
const DEFAULT_SITE_URL = process.env.SITE_URL || "https://scpscntc.com";
const SUPABASE_URL = process.env.SUPABASE_URL || "https://plwjtngjtkhjqyrhjwqy.supabase.co";
const SUPABASE_ANON_KEY = process.env.SUPABASE_ANON_KEY || "sb_publishable_4Q_Xy3kvghdLYtD-l4kSQQ_JdVMw2mS";

const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

export default async function handler(req, res) {
  const slug = String(req.query?.event || "").trim().toLowerCase().replace(/[^a-z0-9-]/g, "");
  const proto = req.headers["x-forwarded-proto"] || "https";
  const host = req.headers["x-forwarded-host"] || req.headers.host;
  const baseUrl = (process.env.SITE_URL || (host ? `${proto}://${host}` : DEFAULT_SITE_URL)).replace(/\/+$/, "");

  let title = "SCPSC National Tech Carnival 1.0";
  let description = "4–6 Feb 2027 · Savar Cantonment Public School and College. Programming, robotics, quizzes, gaming, design and more.";
  let image = `${baseUrl}/public/images/hero-banner.jpg`;
  const targetUrl = slug ? `${baseUrl}/#ev-${encodeURIComponent(slug)}` : `${baseUrl}/`;
  const shareUrl = slug ? `${baseUrl}/share/${encodeURIComponent(slug)}` : `${baseUrl}/`;

  if (slug) {
    try {
      const r = await fetch(`${SUPABASE_URL}/rest/v1/events?slug=eq.${encodeURIComponent(slug)}&select=slug,name,description,category,fee,is_hidden&limit=1`, {
        headers: { apikey: SUPABASE_ANON_KEY, Authorization: `Bearer ${SUPABASE_ANON_KEY}` },
      });
      if (r.ok) {
        const rows = await r.json();
        const ev = Array.isArray(rows) ? rows[0] : null;
        if (ev && !ev.is_hidden) {
          title = `${ev.name} · SCPSC National Tech Carnival 1.0`;
          if (ev.description) description = ev.description;
          else description = `${ev.name} at SCPSC National Tech Carnival 1.0 (4–6 Feb 2027). ${ev.fee === 0 ? "Free entry." : ev.fee ? `Fee: ৳${ev.fee}.` : ""}`.trim();
        }
      }
    } catch {
      // Fall back to site banner metadata
    }
  }

  res.setHeader("Content-Type", "text/html; charset=utf-8");
  res.setHeader("Cache-Control", "public, s-maxage=300, stale-while-revalidate=600");
  res.status(200).send(`<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>${esc(title)}</title>
<meta name="description" content="${esc(description)}">
<meta property="og:type" content="website">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(description)}">
<meta property="og:image" content="${esc(image)}">
<meta property="og:url" content="${esc(shareUrl)}">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${esc(title)}">
<meta name="twitter:description" content="${esc(description)}">
<meta name="twitter:image" content="${esc(image)}">
<meta http-equiv="refresh" content="0;url=${esc(targetUrl)}">
</head>
<body>
<p>Redirecting to <a href="${esc(targetUrl)}">${esc(title)}</a>…</p>
<script>location.replace(${JSON.stringify(targetUrl)});</script>
</body>
</html>`);
}
