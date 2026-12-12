#!/usr/bin/env node
/**
 * Optional dev-only minifier for NTC 1.0 (Section 5).
 * Copies web/ to build/ (or dist/) and minifies CSS & JS files without requiring a build step
 * in production: web/ remains directly servable as plain static HTML/CSS/JS.
 *
 * Uses local `esbuild` when installed, or falls back to a safe zero-dependency minifier.
 * Usage: node scripts/minify.mjs [outDir]
 */
import fs from "node:fs";
import path from "node:path";

const ROOT = path.resolve(import.meta.dirname, "..");
const SRC = path.join(ROOT, "web");
const OUT = path.resolve(ROOT, process.argv[2] || "dist");

let esbuild = null;
try {
  esbuild = await import("esbuild");
} catch {
  // Fallback zero-dependency minifier below
}

function stripCss(code) {
  return code
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/\s*([{};,])\s*/g, "$1")
    .replace(/:\s+/g, ":")
    .replace(/;}/g, "}")
    .replace(/\s{2,}/g, " ")
    .trim();
}

function copyTree(srcDir, outDir) {
  fs.mkdirSync(outDir, { recursive: true });
  let files = 0, before = 0, after = 0;
  for (const ent of fs.readdirSync(srcDir, { withFileTypes: true })) {
    if (ent.name === ".assetsignore" || ent.name === "supabase") continue;
    const sp = path.join(srcDir, ent.name);
    const dp = path.join(outDir, ent.name);
    if (ent.isDirectory()) {
      const sub = copyTree(sp, dp);
      files += sub.files; before += sub.before; after += sub.after;
    } else if (ent.isFile()) {
      const ext = path.extname(ent.name).toLowerCase();
      const raw = fs.readFileSync(sp);
      before += raw.length;
      if (ext === ".css") {
        const out = esbuild
          ? esbuild.transformSync(raw.toString("utf8"), { loader: "css", minify: true }).code
          : stripCss(raw.toString("utf8"));
        fs.writeFileSync(dp, out, "utf8");
        after += Buffer.byteLength(out, "utf8");
      } else if (ext === ".js" && !ent.name.endsWith(".min.js")) {
        const out = esbuild
          ? esbuild.transformSync(raw.toString("utf8"), { loader: "js", minify: true }).code
          : raw.toString("utf8").replace(/\/\*[\s\S]*?\*\//g, "").trim();
        fs.writeFileSync(dp, out, "utf8");
        after += Buffer.byteLength(out, "utf8");
      } else {
        fs.writeFileSync(dp, raw);
        after += raw.length;
      }
      files++;
    }
  }
  return { files, before, after };
}

const stats = copyTree(SRC, OUT);
console.log(
  `Minified ${stats.files} files into ${path.relative(ROOT, OUT)}/ (${(stats.before / 1024).toFixed(1)} KB -> ${(stats.after / 1024).toFixed(1)} KB, engine: ${esbuild ? "esbuild" : "zero-dep fallback"})`
);
