// Sitemap dates: adds a <lastmod> to every address in <site folder>/sitemap.xml and writes
// <site folder>/sitemap-index.xml, a sitemap index pointing at it.
//
//   node scripts/seo/sitemap-dates.mjs <site folder>        e.g.  node scripts/seo/sitemap-dates.mjs _site
//
// Run it after scripts/wh/build-pages.mjs has added the wormhole pages. Each date is the last commit that
// changed what the page is built from: its HTML file and, for event pages, its own data file; for the
// generated wormhole class, system and type pages, the reference data and the script that builds them.
// Prices, kills and other live data loaded by script don't count, so the dates don't change every hour.
// It needs the whole git history (fetch-depth: 0 in the workflow); with a shallow clone every date would
// be the latest commit's.

import { readFile, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const OUT = resolve(process.argv[2] || "_site");
const REPO = resolve(fileURLToPath(new URL("../..", import.meta.url)));
const SITE = "https://quietspace.fun";

const WH_PAGES = ["scripts/wh/build-pages.mjs",
  ...["systems", "holes", "effects", "ships-fit", "hole-signatures", "wanderers"].map(f => `wormholes/data/${f}.json`)];
const CLASS_PAGES = ["scripts/wh/class-pages.mjs", "scripts/wh/class-page.html", "wormholes/wh.js",
  ...["systems", "holes", "effects", "sites", "wanderers"].map(f => `wormholes/data/${f}.json`)];

// the repo files a page's address is built from
function sources(path) {
  const p = path.replace(/\?.*$/, "");
  if (/^\/wormholes\/(systems|types)\//.test(p)) return WH_PAGES;
  if (/^\/wormholes\/(c\d+|thera|drifter)$/.test(p)) return CLASS_PAGES;
  const base = p.endsWith("/") ? p + "index" : p;
  const files = [base.slice(1) + ".html"];
  const ev = base.match(/^\/events\/([\w-]+)$/);
  if (ev) files.push(`events/data/${ev[1]}.json`);
  return files.filter(f => existsSync(join(REPO, f)));
}

const cache = new Map();
function lastChanged(files) {
  const key = files.join("|");
  if (!cache.has(key)) {
    const out = files.length
      ? execFileSync("git", ["log", "-1", "--format=%cs", "--", ...files], { cwd: REPO, encoding: "utf8" }).trim()
      : "";
    cache.set(key, out);
  }
  return cache.get(key);
}

const smFile = join(OUT, "sitemap.xml");
let sm = await readFile(smFile, "utf8");
let dated = 0, newest = "";
sm = sm.replace(/<url><loc>([^<]+)<\/loc>(?:<lastmod>[^<]*<\/lastmod>)?<\/url>/g, (all, loc) => {
  const date = lastChanged(sources(loc.replace(SITE, "")));
  if (!date) { console.warn(`no date for ${loc}`); return `<url><loc>${loc}</loc></url>`; }
  dated++;
  if (date > newest) newest = date;
  return `<url><loc>${loc}</loc><lastmod>${date}</lastmod></url>`;
});
await writeFile(smFile, sm);

await writeFile(join(OUT, "sitemap-index.xml"), `<?xml version="1.0" encoding="UTF-8"?>
<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
  <sitemap><loc>${SITE}/sitemap.xml</loc>${newest ? `<lastmod>${newest}</lastmod>` : ""}</sitemap>
</sitemapindex>
`);
console.log(`sitemap: ${dated} addresses dated, newest ${newest}; wrote sitemap-index.xml`);
