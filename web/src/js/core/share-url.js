// Builds shareable /share/<slug> links without touching config.js.
// Update SHARE_BASE_URL (matching cloudflare/wrangler.jsonc SITE_URL) when the custom domain goes live.
(function (root) {
  "use strict";
  const SHARE_BASE_URL = "https://ntc-v2.me-talhajubair.workers.dev";
  root.NTC_SHARE = {
    baseUrl() {
      const h = root.location.hostname;
      if (h === "127.0.0.1" || h === "localhost") return root.location.origin;
      const cfg = root.SITE_CONFIG?.share_base_url;
      return (cfg && String(cfg).trim()) || SHARE_BASE_URL || root.location.origin;
    },
    eventUrl(slug) {
      return `${String(this.baseUrl()).replace(/\/+$/, "")}/share/${encodeURIComponent(String(slug || ""))}`;
    },
  };
})(window);
