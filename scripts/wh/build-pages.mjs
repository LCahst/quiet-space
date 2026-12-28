// Wormhole section: one plain HTML page per wormhole system and per wormhole type, for search engines and links.
//
//   node scripts/wh/build-pages.mjs <site folder>        e.g.  node scripts/wh/build-pages.mjs _site
//
// Reads the committed reference data in wormholes/data (systems, holes, effects, ships-fit, hole-signatures,
// wanderers) and writes, inside <site folder>:
//   wormholes/systems/<name>.html   one per J-space system (J100820, thera, azdaja-redoubt...)
//   wormholes/systems/index.html    every system by class
//   wormholes/types/<code>.html     one per wormhole type (Pochven links left out, as on the rest of the section)
//   wormholes/types/index.html      every type by destination
//   wormholes/c1.html ... drifter.html   the nine class pages (class-pages.mjs)
// and adds those addresses to <site folder>/sitemap.xml (copied there from the repo first), except the single
// system pages: since 26 Dec 2026 they are noindex and left out of the sitemap.
// The pages are static text with no script (except the class pages' kill figures): the GitHub Action builds them while assembling the site, so they're
// never committed. Same facts and wording as the search and hole-types pages.

import { readFile, writeFile, mkdir } from "node:fs/promises";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { classPages, classSlug } from "./class-pages.mjs";

const OUT = resolve(process.argv[2] || "_site");
const REPO = resolve(fileURLToPath(new URL("../..", import.meta.url)));
const DATA = join(REPO, "wormholes", "data");
const SITE = "https://quietspace.fun";
const load = async f => JSON.parse(await readFile(join(DATA, f + ".json"), "utf8"));

const [sysD, holeD, effD, shipD, sigD, wanD] = await Promise.all(["systems", "holes", "effects", "ships-fit", "hole-signatures", "wanderers"].map(load));
const VERIFIED = "2026-12-27"; // as in wh.js

// ---------- helpers (as in wh.js) ----------
const nf = new Intl.NumberFormat("en-GB");
const num = n => n == null ? "–" : nf.format(Math.round(n));
const dec = (n, d = 1) => n == null ? "–" : n.toLocaleString("en-GB", { minimumFractionDigits: d, maximumFractionDigits: d });
const massShort = kg => kg == null ? "–" : `${num(kg / 1e6)}M`;
const hours = min => min == null ? "–" : min % 60 ? `${dec(min / 60)} h` : `${min / 60} h`;
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const list = a => a.length <= 1 ? a.join("") : `${a.slice(0, -1).join(", ")} and ${a[a.length - 1]}`;
const plural = (n, w, p = w + "s") => `${num(n)} ${n === 1 ? w : p}`;

const GROUPS = [
  { key: "C1", classes: [1], name: "Class 1" }, { key: "C2", classes: [2], name: "Class 2" }, { key: "C3", classes: [3], name: "Class 3" },
  { key: "C4", classes: [4], name: "Class 4" }, { key: "C5", classes: [5], name: "Class 5" }, { key: "C6", classes: [6], name: "Class 6" },
  { key: "C13", classes: [13], name: "Class 13 (small-ship shattered)" }, { key: "Thera", classes: [12], name: "Thera" },
  { key: "Drifter", classes: [14, 15, 16, 17, 18], name: "Drifter systems" }
];
const groupOf = c => GROUPS.find(g => g.classes.includes(c));
const CLASS_NOTES = {
  C1: "The easiest Sleeper sites. Holes out of a C1 take nothing bigger than a battlecruiser, with one exception: the Nestor battleship is light enough to fit.",
  C2: "Easy Sleeper sites. C2s normally have two statics, one into k-space and one into another wormhole, which makes a C2 with a useful k-space static popular to live in.",
  C3: "Medium Sleeper sites that a single well-fitted battleship or strategic cruiser can run. Sleepers here scram, which stops micro-jump escapes.",
  C4: "Harder sites, run with the same methods as C5s for less reward. Nearly all C4 statics lead to other wormholes rather than k-space.",
  C5: "Hard sites run by battleship fleets or capitals. Warping a capital into a site brings in extra Sleeper battleships (capital escalation).",
  C6: "The hardest Sleeper sites, with the strongest system effects. Capital escalation works here as in C5.",
  C13: "Shattered systems that only frigate-size ships can reach. All of them have the Wolf-Rayet effect at Class 6 strength, which favours small armour ships.",
  Thera: "A single large system with four NPC stations and many wormholes to k-space and to other wormholes. Signal Cartel's EVE-Scout publishes its current connections.",
  Drifter: "One of five systems held by the Drifters' enemies since the 2025 Drifter crisis. Each has six statics into C1–C6 and, unusually, 50–70 more connections to k-space. Since March 2026 their k-space entrances have to be scanned down."
};
// where a hole leads, in words: "a Class 3 system", "high-sec"
const DEST = { "High-sec": "high-sec", "Low-sec": "low-sec", "Null-sec": "null-sec", Thera: "Thera", C13: "a Class 13 (small-ship) system" };
const destWords = l => DEST[l] || (/^C\d$/.test(l) ? `a Class ${l.slice(1)} system` : l?.startsWith("Drifter") ? `a Drifter system (${l.slice(9, -1)})` : l);
const ORDER = ["High-sec", "Low-sec", "Null-sec", "C1", "C2", "C3", "C4", "C5", "C6", "C13", "Thera"];
const ordIdx = l => { const i = ORDER.indexOf(l); return i < 0 ? 99 : i; };
const slug = name => /^J\d{6}$/.test(name) ? name : name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

// ---------- data ----------
const systems = sysD.systems;
const holes = holeD.holes.filter(h => !h.special && h.maxJumpMass);     // Pochven links left out (decision 1)
const holeBy = new Map(holeD.holes.map(h => [h.code, h]));
const effBy = new Map(effD.effects.map(e => [e.beacon, e]));
const sigs = sigD.holes;
const ships = shipD.ships.filter(s => !s.barred);
const tiers = [...new Set(holes.map(h => h.maxJumpMass))].sort((a, b) => a - b);
// ship groups that first fit at each jump-mass tier (as on the hole-types page)
const newlyFits = new Map(tiers.map((t, i) => {
  const prev = tiers[i - 1] || 0;
  return [t, [...new Set(ships.filter(s => s.mass > prev && s.mass <= t).map(s => s.group))]];
}));
const heaviest = t => ships.filter(s => s.mass <= t).reduce((a, s) => s.mass > (a?.mass ?? -1) ? s : a, null);
const fitsText = t => {
  const i = tiers.indexOf(t), groups = newlyFits.get(t) || [];
  const h = heaviest(t);
  const lead = i === 0 ? "Frigate-size ships only" : `Everything that fits a ${massShort(tiers[i - 1])} kg hole, plus`;
  return `${lead}${i === 0 ? ": " : " "}${esc(list(groups.slice(0, 8).map(g => g.toLowerCase())))}${groups.length > 8 ? " and more" : ""}. Heaviest: ${esc(h?.name)} (${massShort(h?.mass)} kg).`;
};
const sigText = (code, kind) => {
  const s = sigs[code]; if (!s) return null;
  const word = { I: "I (easier to scan)", II: "II (medium)", III: "III (harder to scan)" };
  if (kind && s[kind]) return word[s[kind]] || s[kind];
  if (s.static && s.wandering && s.static !== s.wandering) return `${s.static} as a static, ${s.wandering} when wandering`;
  return s.levels.map(l => word[l] || l).join(" / ") || null;
};
// static hole -> systems that have it
const staticOf = new Map();
for (const s of systems) for (const x of s.statics) (staticOf.get(x.code) || staticOf.set(x.code, []).get(x.code)).push(s);
// hole -> classes it can wander into
const wandersIn = new Map();
for (const [cls, l] of Object.entries(wanD.classes)) for (const w of l) (wandersIn.get(w.code) || wandersIn.set(w.code, []).get(w.code)).push(+cls);
const byConstellation = new Map();
for (const s of systems) (byConstellation.get(s.constellation) || byConstellation.set(s.constellation, []).get(s.constellation)).push(s);

// ---------- page frame ----------
const ICON = `data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 64 64'%3E%3Cpath d='M0 0h52l12 12v52H12L0 52z' fill='%234d5f86'/%3E%3Ctext x='32' y='42' font-family='Arial,sans-serif' font-weight='700' font-size='26' text-anchor='middle' fill='%23ffffff'%3EWH%3C/text%3E%3C/svg%3E`;
const page = ({ path, title, desc, body, crumbs, noindex }) => `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>${esc(title)}</title>
<meta name="description" content="${esc(desc)}">
<link rel="canonical" href="${SITE}${path}">${noindex ? `
<meta name="robots" content="noindex, follow">` : ""}
<meta property="og:type" content="website">
<meta property="og:site_name" content="Quiet Space">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(desc)}">
<meta property="og:url" content="${SITE}${path}">
<meta property="og:image" content="${SITE}/og.png">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta name="twitter:card" content="summary_large_image">
<link rel="icon" href="${ICON}">
<link rel="preload" href="../../fonts/saira-latin.woff2" as="font" type="font/woff2" crossorigin>
<link href="../../fonts/fonts.css" rel="stylesheet">
<link rel="stylesheet" href="../wh.css">
<script type="application/ld+json">${JSON.stringify({ "@context": "https://schema.org", "@type": "BreadcrumbList", itemListElement: crumbs.map(([name, p], i) => ({ "@type": "ListItem", position: i + 1, name, item: SITE + p })) })}</script>
</head>
<body>
<header>
  <a class="brand" href="../../" aria-label="Quiet Space home page">
    <span class="mark" aria-hidden="true">QS</span>
    <span><b>Quiet Space</b><small>Wormhole space</small></span>
  </a>
  <nav class="links"><a href="../">Overview</a><a href="../search">Wormhole search</a><a href="../holes">Hole types &amp; ship restrictions</a><a href="../guide">Site guide</a><a href="../../">Quiet systems &amp; route planner</a><a href="https://discord.gg/DjvDtTMSy4" target="_blank" rel="noopener">Discord</a></nav>
</header>
<main>
  <p class="note crumbs">${crumbs.slice(0, -1).map(([n, p]) => `<a href="${p}">${esc(n)}</a>`).join(" › ")} › ${esc(crumbs[crumbs.length - 1][0])}</p>
${body}
  <nav class="more" aria-labelledby="moreTitle">
    <h2 id="moreTitle">More from Quiet Space</h2>
    <div class="more-links">
      <a href="../../"><b>Find quiet systems</b><span>Gate jumps and kills in the last hour for every system in known space</span></a>
      <a href="../../#route"><b>Plan a quiet route</b><span>Go around the busy systems, with warnings for possible gate camps</span></a>
      <a href="../../events/"><b>Event guides</b><span>What's running in New Eden, how to take part and what it pays</span></a>
    </div>
  </nav>
</main>
<footer>
  <p><b>Data:</b> classes, effects, planets and wormhole types from CCP's static data export, checked against ESI. Statics from <a href="https://bitbucket.org/daimian/tripwire/src/production/tools/" target="_blank" rel="noopener">Tripwire</a> (MIT licence, © Daimian Mercer and contributors), cross-checked with <a href="https://github.com/wanderer-industries/wanderer" target="_blank" rel="noopener">Wanderer</a> (MIT licence, © Wanderer Industries). Wandering holes and signature levels from <a href="https://whtype.info/" target="_blank" rel="noopener">whtype.info</a>. Facts last checked ${VERIFIED}.</p>
  <p>© 2014 CCP hf. All rights reserved. “EVE”, “EVE Online”, “CCP”, and all related logos and images are trademarks or registered trademarks of CCP hf. This is a fan-made site and isn’t affiliated with or endorsed by CCP.</p>
</footer>
</body>
</html>
`;
const sysLink = s => `<a href="../systems/${slug(s.name)}">${esc(s.name)}</a>`;
const typeLink = code => holes.some(h => h.code === code) || code === "K162" ? `<a href="../types/${code}">${code}</a>` : code;
const classLink = g => `<a href="../${classSlug(g.key)}">${esc(g.name)}</a>`;

// ---------- system pages ----------
function systemPage(s) {
  const g = groupOf(s.class), e = s.effect && effBy.get(s.effect.beacon), ov = s.effect?.override;
  const statics = s.statics.map(x => ({ ...x, h: holeBy.get(x.code) }));
  const staticWords = statics.length ? `${statics.length === 1 ? "a static" : `${statics.length} statics`}: ${list(statics.map(x => `${x.code} to ${destWords(x.targetLabel)}`))}` : "no static wormholes";
  const effWords = e ? `a ${s.effect.kind} effect at Class ${e.beaconClass} strength` : "no system effect";
  const what = s.thera ? "the wormhole hub" : g.key === "Drifter" ? "a Drifter wormhole system" : `a ${g.name}${s.shattered ? " shattered" : ""} wormhole system`;
  const intro = `${esc(s.name)} is ${what} in region ${esc(s.region)}, constellation ${esc(s.constellation)}. It has ${esc(staticWords)}, ${esc(effWords)}, ${plural(s.planets, "planet")} and ${plural(s.moons, "moon")}.`;
  const title = `${s.name}: ${s.thera ? "wormhole hub" : g.key === "Drifter" ? "Drifter wormhole system" : `${g.key} wormhole`}${statics.length ? `, ${statics.map(x => x.code).join(" + ")} static${statics.length > 1 ? "s" : ""}` : ""}${e ? `, ${s.effect.kind}` : ""} | EVE Online`;
  const desc = `${s.name} is ${what} in ${s.region} with ${staticWords}, ${effWords}, ${plural(s.planets, "planet")} and ${plural(s.moons, "moon")}. What fits through each static, the effect in numbers and the planets.`;

  const effCard = e ? `<p class="cond" style="margin-bottom:6px"><b>${esc(s.effect.kind)}</b>, Class ${e.beaconClass} strength</p>${ov ? `<p class="caveat" style="margin:4px 0 8px">As shown by ${esc(ov.source)}. CCP's own effect data says <b>${esc(ov.ccpKind)}</b> at Class ${ov.ccpClass} strength instead.</p>` : ""}
      <ul class="mods">${e.mods.map(m => `<li><span>${esc(m.label)}</span><b class="${m.good === true ? "good" : m.good === false ? "bad" : ""}">${m.pct > 0 ? "+" : ""}${dec(m.pct, m.pct % 1 ? 1 : 0)}%</b></li>`).join("")}</ul>
      <p class="cond" style="margin:8px 0 0"><a href="../?ec=${e.beaconClass}#effect-${s.effect.kind.toLowerCase().replace(/ /g, "-")}">What a ${esc(s.effect.kind)} means for you →</a></p>` : '<p class="muted">No system effect.</p>';
  const staticCard = statics.length ? statics.map(x => `<p class="cond" style="margin-bottom:8px"><b>${typeLink(x.code)}</b> to ${esc(destWords(x.targetLabel))} ${x.confirmed ? '<span class="badge b-ok">confirmed</span>' : `<span class="badge b-warn">only ${esc(x.sources.join(", "))}</span>`}<br>
      <span class="muted">Up to ${massShort(x.h.maxJumpMass)} kg a jump, ${massShort(x.h.totalMass)} kg in total, lasts ${hours(x.h.lifetimeMin)}.${sigText(x.code, "static") ? ` Signature level ${sigText(x.code, "static")}.` : ""}</span><br>${fitsText(x.h.maxJumpMass)}</p>`).join("") : '<p class="muted">No static wormholes.</p>';
  const celCard = `<dl class="kv"><dt>Star</dt><dd>${esc(s.star?.type || "–")}</dd><dt>Planets</dt><dd>${s.planets}</dd>${Object.entries(s.planetTypes).sort((a, b) => b[1] - a[1]).map(([t, n]) => `<dt>&nbsp;&nbsp;${esc(t)}</dt><dd>${n}</dd>`).join("")}<dt>Moons</dt><dd>${s.moons}</dd></dl>
      ${s.shattered ? `<p class="note" style="margin-top:8px">Shattered system: planetary interaction isn't possible here.</p>` : ""}
      ${s.noAnchor.includes(65) ? '<p class="note" style="margin-top:8px">Player structures cannot be anchored here.</p>' : ""}`;
  const wander = (wanD.classes[s.class] || []).filter(w => !statics.some(x => x.code === w.code)).sort((a, b) => ordIdx(a.targetLabel) - ordIdx(b.targetLabel) || a.code.localeCompare(b.code));
  const others = (byConstellation.get(s.constellation) || []).filter(o => o !== s);
  const body = `  <h1>${esc(s.name)} <span class="muted cond" style="font-size:.6em">${s.thera ? "Wormhole hub" : g.key === "Drifter" ? "Drifter system" : esc(g.name)} · ${esc(s.region)} · ${esc(s.constellation)}</span></h1>
  <p class="lead">${intro}</p>
  <div class="detail">
    <div class="card"><h2 style="margin-top:0">Statics</h2>${staticCard}<p class="note">A static always respawns: when it collapses or dies, a new one of the same type opens. Any hole can also lead in from elsewhere as a K162.</p></div>
    <div class="card"><h2 style="margin-top:0">System effect</h2>${effCard}</div>
    <div class="card"><h2 style="margin-top:0">Celestials</h2>${celCard}</div>
  </div>
  <h2>${s.thera ? "About Thera" : `${esc(g.name)} space`}</h2>
  <p>${esc(CLASS_NOTES[g.key] || "")} ${g.key !== "Drifter" && !s.thera ? `The Sleeper sites you'll find here, their danger and loot, are on the ${classLink(g)} page.` : `More on the ${classLink(g)} page.`}</p>
  ${wander.length ? `<p><b>Other holes that can open here</b> besides its statics: ${wander.map(w => `<span class="nowrap">${typeLink(w.code)} <span class="muted">→ ${esc(w.targetLabel)}</span></span>`).join(", ")}.</p>` : ""}
  ${others.length ? `<p><b>Other systems in ${esc(s.constellation)}:</b> ${others.map(sysLink).join(", ")}.</p>` : ""}
  <p class="note">More on this system: <a href="https://zkillboard.com/system/${s.id}/" target="_blank" rel="noopener">recent kills on zKillboard</a> · <a href="https://anoik.is/systems/${encodeURIComponent(s.name)}" target="_blank" rel="noopener">anoik.is</a> · <a href="../search?s=${encodeURIComponent(s.name)}">open it in our wormhole search</a> · <a href="./">all wormhole systems</a></p>`;
  const path = `/wormholes/systems/${slug(s.name)}`;
  // noindex since 26 Dec 2026: Google stopped indexing much of the site soon after these ~2,600 near-identical pages
  // went up. They stay for visitors and links, but out of Google's index and the sitemap.
  return { path, noindex: true, html: page({ path, title, desc, body, noindex: true, crumbs: [["Wormholes", "/wormholes/"], ["Systems", "/wormholes/systems/"], [s.name, path]] }) };
}

// ---------- type pages ----------
function typePage(h) {
  const path = `/wormholes/types/${h.code}`;
  if (h.code === "K162") {
    const body = `  <h1>K162 wormhole</h1>
  <p class="lead">A K162 is the far end of a wormhole someone opened from another system. It isn't a type of its own: it takes the destination, mass, size limit and lifetime of the hole on the other side, which you can only learn by jumping through or from its Show Info text (the class of space it leads to, how much mass it has left and roughly how long it has).</p>
  <p>Every wormhole type shows up as a K162 from its other end, so a K162 can lead anywhere: k-space, any wormhole class, Thera or a Drifter system. Until it's opened by a ship jumping through or by warping to it, it may not appear on your scanner from this side.</p>
  <p class="note"><a href="./">All wormhole types</a> · <a href="../holes">what fits through each size of hole</a></p>`;
    return { path, html: page({ path, title: "K162 wormhole: where it leads and what it means | EVE Online", desc: "A K162 is the far side of a wormhole opened from another system. It takes the destination, mass and lifetime of the hole on the other side.", body, crumbs: [["Wormholes", "/wormholes/"], ["Wormhole types", "/wormholes/types/"], ["K162", path]] }) };
  }
  const st = (staticOf.get(h.code) || []).slice().sort((a, b) => a.class - b.class || a.name.localeCompare(b.name));
  const stClasses = [...new Set(st.map(s => groupOf(s.class).key))];
  const wn = (wandersIn.get(h.code) || []).map(c => groupOf(c)).filter(Boolean);
  const sig = sigText(h.code);
  const fromWords = [st.length ? `as a static in ${plural(st.length, "system")} (${list(stClasses)})` : "", wn.length ? `as a wandering hole in ${list([...new Set(wn.map(g => g.key))])} space` : ""].filter(Boolean);
  const lead = `${h.code} is a wormhole to ${esc(destWords(h.targetLabel))}. Ships up to ${massShort(h.maxJumpMass)} kg can jump through, it takes ${massShort(h.totalMass)} kg in total before it collapses${h.regenPerDay ? ` (regaining ${massShort(h.regenPerDay)} kg a day)` : ""}, and it lasts ${hours(h.lifetimeMin)}.${fromWords.length ? ` It opens ${esc(list(fromWords))}.` : ""}`;
  const bySt = new Map(); for (const s of st) (bySt.get(groupOf(s.class).name) || bySt.set(groupOf(s.class).name, []).get(groupOf(s.class).name)).push(s);
  const body = `  <h1>${h.code} wormhole <span class="muted cond" style="font-size:.6em">to ${esc(h.targetLabel)}</span></h1>
  <p class="lead">${lead}</p>
  <div class="detail">
    <div class="card"><h2 style="margin-top:0">Stats</h2><dl class="kv"><dt>Leads to</dt><dd>${esc(destWords(h.targetLabel))}</dd><dt>Largest ship</dt><dd>${massShort(h.maxJumpMass)} kg a jump</dd><dt>Total mass</dt><dd>${massShort(h.totalMass)} kg</dd>${h.regenPerDay ? `<dt>Mass regained</dt><dd>${massShort(h.regenPerDay)} kg a day</dd>` : ""}<dt>Lifetime</dt><dd>${hours(h.lifetimeMin)}</dd>${sig ? `<dt>Signature level</dt><dd>${esc(sig)}</dd>` : ""}</dl><p class="note">Lifetime is CCP's stable time; a hole can be collapsed sooner by mass.</p></div>
    <div class="card"><h2 style="margin-top:0">What fits through</h2><p>${fitsText(h.maxJumpMass)}</p><p class="note">Afterburners, microwarpdrives (while running), armour plates and Higgs Anchor rigs add mass. Work out your own ship on the <a href="../holes">hole types page</a>.</p></div>
  </div>
  ${st.length ? `<h2>Systems with a ${h.code} static</h2>${[...bySt].map(([name, l]) => `<p><b>${esc(name)}</b> <span class="muted">(${l.length})</span>: ${l.map(sysLink).join(", ")}</p>`).join("")}` : `<h2>Where it opens</h2><p>${wn.length ? `No system has it as a static; it opens as a wandering hole in ${esc(list([...new Set(wn.map(g => g.name))]))} space.` : "No system has it as a static."}</p>`}
  ${st.length && wn.length ? `<p>It can also open as a wandering hole in ${wn.map(classLink).filter((v, i, a) => a.indexOf(v) === i).join(", ")} space.</p>` : ""}
  <p class="note"><a href="./">All wormhole types</a> · <a href="../holes">what fits through each size of hole</a> · <a href="../search">find a system</a></p>`;
  return { path, html: page({ path, title: `${h.code} wormhole: to ${h.targetLabel}, ${massShort(h.maxJumpMass)} kg ships, ${hours(h.lifetimeMin).replace(" ", " ")} | EVE Online`, desc: `${h.code} is an EVE Online wormhole to ${destWords(h.targetLabel)}: ships up to ${massShort(h.maxJumpMass)} kg, ${massShort(h.totalMass)} kg total mass, lasts ${hours(h.lifetimeMin).replace(" ", " ")}. Which systems have it as a static and what fits through.`, body, crumbs: [["Wormholes", "/wormholes/"], ["Wormhole types", "/wormholes/types/"], [h.code, path]] }) };
}

// ---------- index pages ----------
function systemsIndex() {
  const path = "/wormholes/systems/";
  const body = `  <h1>Every wormhole system</h1>
  <p class="lead">All ${num(systems.length)} systems in wormhole space, by class. Each page has the system's statics and what fits through them, its effect in numbers and its planets. To filter by effect, static or planet type, use the <a href="../search">wormhole search</a>.</p>
${GROUPS.map(g => { const l = systems.filter(s => g.classes.includes(s.class)).sort((a, b) => a.name.localeCompare(b.name)); return `  <h2 id="${g.key}">${esc(g.name)} <span class="muted">(${l.length})</span></h2>\n  <p class="syslist">${l.map(sysLink).join(" ")}</p>`; }).join("\n")}`;
  return { path, html: page({ path, title: "Every EVE Online wormhole system, by class | Quiet Space", desc: `All ${systems.length} EVE Online wormhole systems by class, each with its statics, system effect and planets.`, body, crumbs: [["Wormholes", "/wormholes/"], ["Systems", path]] }) };
}
function typesIndex() {
  const path = "/wormholes/types/";
  const dests = [...new Set(holes.map(h => h.targetLabel))].sort((a, b) => ordIdx(a) - ordIdx(b) || a.localeCompare(b));
  const body = `  <h1>Every wormhole type</h1>
  <p class="lead">${holes.length} wormhole types by where they lead, plus the <a href="K162">K162</a>. Each page has the type's size limit, mass and lifetime and the systems that have it as a static. To check a ship against every size of hole, use the <a href="../holes">hole types page</a>.</p>
${dests.map(d => `  <h2>To ${esc(destWords(d))}</h2>\n  <p class="syslist">${holes.filter(h => h.targetLabel === d).sort((a, b) => a.code.localeCompare(b.code)).map(h => `<a href="${h.code}">${h.code}</a> <span class="muted">${massShort(h.maxJumpMass)}</span>`).join(" · ")}</p>`).join("\n")}`;
  return { path, html: page({ path, title: "Every EVE Online wormhole type, by destination | Quiet Space", desc: `All ${holes.length} EVE Online wormhole types by where they lead, with size limit, mass and lifetime, and which systems have each as a static.`, body, crumbs: [["Wormholes", "/wormholes/"], ["Wormhole types", path]] }) };
}

// ---------- write ----------
const pages = [...await classPages(REPO), systemsIndex(), typesIndex(), ...systems.map(systemPage), ...[...holes, holeBy.get("K162")].map(typePage)];
await mkdir(join(OUT, "wormholes", "systems"), { recursive: true });
await mkdir(join(OUT, "wormholes", "types"), { recursive: true });
for (const p of pages) {
  const file = p.path.endsWith("/") ? join(OUT, p.path, "index.html") : join(OUT, p.path + ".html");
  await writeFile(file, p.html);
}
// add them to the sitemap copied into the site folder
const smFile = join(OUT, "sitemap.xml");
try {
  const sm = await readFile(smFile, "utf8");
  const add = pages.filter(p => !p.noindex).map(p => `  <url><loc>${SITE}${p.path}</loc></url>`).join("\n");
  await writeFile(smFile, sm.replace("</urlset>", `${add}\n</urlset>`));
} catch { console.warn(`no ${smFile} to add the pages to`); }
console.log(`wrote ${pages.length} wormhole pages (${systems.length} systems, ${holes.length + 1} types, 9 classes, 2 indexes)`);
