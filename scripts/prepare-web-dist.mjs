#!/usr/bin/env node
/**
 * Post-process Expo's web export so Cloudflare Pages can serve:
 *   /           -> SEO landing page (static HTML)
 *   /app/       -> Expo web app
 *   /robots.txt -> real robots file from public/
 *   /sitemap.xml-> real sitemap from public/
 *
 * Expo already copies apps/mobile/public/* into dist/. This script only
 * relocates the generated SPA shell and installs the landing page.
 */
import { copyFileSync, mkdirSync, renameSync, existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const mobile = join(root, "apps", "mobile");
const dist = join(mobile, "dist");
const landingSrc = join(mobile, "seo", "index.html");
const spaIndex = join(dist, "index.html");
const appDir = join(dist, "app");
const appIndex = join(appDir, "index.html");

function fail(msg) {
  console.error(`prepare-web-dist: ${msg}`);
  process.exit(1);
}

if (!existsSync(spaIndex)) fail(`missing ${spaIndex}. Run \`npx expo export --platform web\` first.`);
if (!existsSync(landingSrc)) fail(`missing ${landingSrc}`);

mkdirSync(appDir, { recursive: true });
if (existsSync(appIndex)) {
  // Re-running is idempotent: keep the latest SPA shell.
}
renameSync(spaIndex, appIndex);
copyFileSync(landingSrc, spaIndex);

for (const required of ["robots.txt", "sitemap.xml", "og.png", "moose-mark.png"]) {
  if (!existsSync(join(dist, required))) fail(`missing dist/${required} (expected from public/)`);
}

const robots = readFileSync(join(dist, "robots.txt"), "utf8");
if (!robots.includes("Sitemap: https://moosecart.app/sitemap.xml")) {
  fail("robots.txt does not point at the production sitemap");
}
const sitemap = readFileSync(join(dist, "sitemap.xml"), "utf8");
if (!sitemap.includes("<loc>https://moosecart.app/</loc>")) {
  fail("sitemap.xml is missing the landing URL");
}
const landing = readFileSync(spaIndex, "utf8");
if (!landing.includes('rel="canonical"') || !landing.includes("application/ld+json")) {
  fail("landing page is missing canonical or JSON-LD");
}
const appHtml = readFileSync(appIndex, "utf8");
if (!appHtml.includes("/_expo/static/js/web/")) {
  fail("app shell does not reference the Expo web bundle");
}

console.log("prepare-web-dist: landing at / , app at /app/ , robots + sitemap ready");
