// Builds shareable /share/<slug> links without touching config.js
(function (root) {
  "use strict";
  root.NTC_SHARE = {
    baseUrl() {
      const cfg = root.SITE_CONFIG?.share_base_url;
      return cfg && String(cfg).trim()
        ? String(cfg).trim().replace(/\/+$/, "")
        : root.location.origin;
    },
    eventUrl(slug) {
      return `${this.baseUrl()}/share/${encodeURIComponent(String(slug || ""))}`;
    },
  };
})(window);
