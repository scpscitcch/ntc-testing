import eventsMeta from "./events-meta.json" with { type: "json" };

const esc = (s) =>
  String(s || "").replace(/[&<>"']/g, (c) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  }[c]));

function renderShareHtml({ title, description, image, shareUrl, targetUrl }) {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(description)}">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(description)}">
<meta property="og:image" content="${esc(image)}">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:url" content="${esc(shareUrl)}">
<meta property="og:type" content="website">
<meta property="og:site_name" content="SCPSC National Tech Carnival 1.0">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${esc(title)}">
<meta name="twitter:description" content="${esc(description)}">
<meta name="twitter:image" content="${esc(image)}">
<link rel="canonical" href="${esc(targetUrl)}">
<meta http-equiv="refresh" content="0;url=${esc(targetUrl)}">
<style>
  body{margin:0;min-height:100vh;display:grid;place-items:center;background:#040805;color:#eef3ef;font-family:Inter,system-ui,sans-serif;padding:24px;text-align:center}
  a{color:#2ed854;font-weight:600}
</style>
</head>
<body>
  <main>
    <h1>${esc(title)}</h1>
    <p>${esc(description)}</p>
    <p><a href="${esc(targetUrl)}">Open event on SCPSC National Tech Carnival 1.0 →</a></p>
  </main>
</body>
</html>`;
}

export function handleShareRequest(request, env = {}) {
  const url = new URL(request.url);
  const path = url.pathname.replace(/\/+$/, "");
  const slug = path.startsWith("/share/")
    ? decodeURIComponent(path.slice("/share/".length)).trim().toLowerCase()
    : "";

  const configuredOrigin =
    env.SITE_URL && String(env.SITE_URL).trim()
      ? String(env.SITE_URL).trim().replace(/\/+$/, "")
      : "";
  const origin = configuredOrigin || url.origin;
  const ev = slug && Object.prototype.hasOwnProperty.call(eventsMeta, slug)
    ? eventsMeta[slug]
    : null;

  const title = ev
    ? `${ev.name} — SCPSC National Tech Carnival 1.0`
    : "Events — SCPSC National Tech Carnival 1.0";
  const rawDesc = ev
    ? `${ev.track} · ${ev.team} · ${ev.feeLabel}. ${ev.description}`
    : "Explore 8 tracks and 20 competitions at SCPSC National Tech Carnival 1.0 (4–6 Feb 2027, Savar Cantonment Public School and College).";
  const description = rawDesc.length > 220 ? rawDesc.slice(0, 217) + "…" : rawDesc;
  const image = `${origin}${ev?.image || "/public/images/og-preview.jpg"}`;
  const shareUrl = `${origin}${url.pathname}`;
  const targetUrl = ev ? `${origin}/#ev-${encodeURIComponent(ev.slug)}` : `${origin}/#events`;

  const html = renderShareHtml({ title, description, image, shareUrl, targetUrl });
  return new Response(html, {
    status: 200,
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "public, max-age=300",
      "X-Content-Type-Options": "nosniff",
      "Referrer-Policy": "strict-origin-when-cross-origin",
      "X-Frame-Options": "DENY",
    },
  });
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === "/share" || url.pathname.startsWith("/share/")) {
      return handleShareRequest(request, env);
    }
    if (env.ASSETS) {
      return env.ASSETS.fetch(request);
    }
    return new Response("Not found", { status: 404 });
  },
};
