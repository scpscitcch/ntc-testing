// Generates cloudflare/events-meta.json directly from web/src/js/core/data.js so Worker OG tags never drift.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import vm from "node:vm";

const root = resolve(import.meta.dirname, "..");
const dataJs = readFileSync(resolve(root, "web/src/js/core/data.js"), "utf8");
const ctx = vm.createContext({ Date, window: {} });
vm.runInContext(
  dataJs + "\n;globalThis.__EXPORT = { CATS, EV, DET, PHOTO };",
  ctx
);

const { CATS, EV, DET, PHOTO } = ctx.__EXPORT;
const catByKey = Object.fromEntries(CATS.map(([k, name]) => [k, name]));

const out = {};
for (const e of EV) {
  const [slug, name, catKey, teamRaw, feeRaw, modeRaw, , detailsObj = {}] = e;
  const track = catByKey[catKey] || catKey;
  const team =
    teamRaw === "1"
      ? "Solo"
      : teamRaw === "5"
      ? "Team of 5"
      : `Team of ${teamRaw}`;
  const feeLabel =
    catKey === "pass"
      ? "Included with Cyber Pass"
      : detailsObj.Fee ||
        (feeRaw === 0 ? "Free" : feeRaw == null ? "TBA" : `৳${feeRaw}`);
  const desc =
    (DET[slug] && DET[slug][0]) ||
    `Compete in ${name} (${track}) at SCPSC National Tech Carnival 1.0.`;
  const photoName = PHOTO && PHOTO[slug];
  const relImg = photoName ? `/public/images/events/${photoName}.webp` : null;
  const image =
    relImg && existsSync(resolve(root, "web", relImg.slice(1)))
      ? relImg
      : "/public/images/og-preview.jpg";
  out[slug] = {
    slug,
    name,
    track,
    team,
    feeLabel,
    mode: modeRaw || "TBA",
    description: desc,
    image,
  };
}

const dest = resolve(root, "cloudflare/events-meta.json");
writeFileSync(dest, JSON.stringify(out, null, 2) + "\n", "utf8");
console.log(`Wrote ${Object.keys(out).length} events to ${dest}`);
