#!/usr/bin/env node
/**
 * Post-process Expo's web export so Cloudflare Pages serves:
 *   /                       -> SEO landing page (apps/mobile/seo/index.html)
 *   /price-match-policies/  -> static content page (apps/mobile/seo/...)
 *   /404.html               -> real 404 (disables Pages' root SPA fallback)
 *   /app/ and /app/*        -> Expo web app (fallback via public/_redirects)
 *   /robots.txt, /sitemap.xml, /_redirects -> copied by Expo from public/
 *
 * Safe to re-run on an already prepared dist/.
 */
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  writeFileSync,
} from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const mobile = join(root, "apps", "mobile");
const dist = join(mobile, "dist");
const seoDir = join(mobile, "seo");
const rootIndex = join(dist, "index.html");
const appIndex = join(dist, "app", "index.html");
const EXPO_BUNDLE = "/_expo/static/js/web/";

function fail(msg) {
  console.error(`prepare-web-dist: ${msg}`);
  process.exit(1);
}

function read(path) {
  return readFileSync(path, "utf8");
}

if (!existsSync(rootIndex)) fail(`missing ${rootIndex}. Run \`npx expo export --platform web\` first.`);

// Only move dist/index.html when it is a fresh Expo shell; on a re-run it is
// already the landing page and app/index.html holds the shell.
if (read(rootIndex).includes(EXPO_BUNDLE)) {
  mkdirSync(dirname(appIndex), { recursive: true });
  renameSync(rootIndex, appIndex);
} else if (!existsSync(appIndex)) {
  fail("dist/index.html is not an Expo shell and dist/app/index.html is missing; re-run the Expo export");
}

let appHtml = read(appIndex);
if (!appHtml.includes(EXPO_BUNDLE)) fail("app shell does not reference the Expo web bundle");
if (!appHtml.includes('name="robots"')) {
  appHtml = appHtml.replace(
    "<title>",
    '<meta name="robots" content="noindex" />\n    <title>',
  );
  writeFileSync(appIndex, appHtml);
}

const pages = [];
(function copyTree(dir) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const src = join(dir, entry.name);
    const dest = join(dist, relative(seoDir, src));
    if (entry.isDirectory()) {
      mkdirSync(dest, { recursive: true });
      copyTree(src);
    } else {
      copyFileSync(src, dest);
      if (entry.name.endsWith(".html")) pages.push(relative(seoDir, src));
    }
  }
})(seoDir);

for (const required of ["robots.txt", "sitemap.xml", "_redirects", "404.html", "og.png", "moose-mark.png"]) {
  if (!existsSync(join(dist, required))) fail(`missing dist/${required}`);
}

if (!read(join(dist, "robots.txt")).includes("Sitemap: https://moosecart.app/sitemap.xml")) {
  fail("robots.txt does not point at the production sitemap");
}
if (!read(join(dist, "_redirects")).includes("/app/*")) fail("_redirects has no /app/* fallback");

const sitemap = read(join(dist, "sitemap.xml"));
for (const page of pages) {
  if (page === "404.html") continue;
  const html = read(join(dist, page));
  const canonical = html.match(/<link rel="canonical" href="([^"]+)"/)?.[1];
  if (!canonical) fail(`${page} has no canonical`);
  if (!html.includes("application/ld+json")) fail(`${page} has no JSON-LD`);
  if (!/<h1[\s>]/.test(html)) fail(`${page} has no H1`);
  if (!sitemap.includes(`<loc>${canonical}</loc>`)) fail(`sitemap.xml is missing ${canonical}`);
}

console.log(`prepare-web-dist: app at /app/ (noindex), static pages: ${pages.join(", ")}`);
