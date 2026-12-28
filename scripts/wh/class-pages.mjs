// Wormhole section: the nine class pages, /wormholes/c1 to c6, c13, thera and drifter.
// Called by build-pages.mjs. Each page is written out in full from the reference data, with its own title and
// description, so search engines see nine different pages; only the kill figures load by script.
// (Until 27 Dec 2026 this was one page, class?c=C3, filled in by script. site-host/src/index.js redirects the old addresses.)
//
// The page frame is class-page.html beside this file. The class list, notes and Sleeper site table come from
// wormholes/wh.js, which the other wormhole pages use in the browser.

import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const SITE = "https://quietspace.fun";
export const classSlug = key => key.toLowerCase();
const NAMES = { C13: "Class 13 wormholes (small-ship shattered)", Thera: "Thera", Drifter: "Drifter wormhole systems" };
const TITLES = {
  C13: "Class 13 wormholes (C13): small-ship shattered systems | EVE Online",
  Thera: "Thera: wormhole connections, size limits and activity | EVE Online",
  Drifter: "Drifter wormhole systems: statics, effects and activity | EVE Online"
};

export async function classPages(repo) {
  const data = n => readFile(join(repo, "wormholes", "data", n + ".json"), "utf8").then(JSON.parse);
  const [sys, holes, effects, sitesData, wand] = await Promise.all(["systems", "holes", "effects", "sites", "wanderers"].map(data));
  // a repo file we wrote ourselves; it only touches the page when its functions are called
  const WH = new Function(await readFile(join(repo, "wormholes", "wh.js"), "utf8") + "\nreturn WH;")();
  const template = (await readFile(fileURLToPath(new URL("class-page.html", import.meta.url)), "utf8")).replace(/\r\n/g, "\n");
  const holeBy = new Map(holes.holes.map(h => [h.code, h]));

  return WH.GROUPS.map(g => {
    const path = `/wormholes/${classSlug(g.key)}`;
    const P = parts(g, { WH, sys, holeBy, effects, sitesData, wand });
    P.key = g.key;
    P.url = SITE + path;
    P.h1 = WH.esc(NAMES[g.key] || `${g.name} wormholes (${g.key})`);
    P.title = WH.esc(TITLES[g.key] || `${g.name} wormholes (${g.key}): statics, effects and Sleeper sites | EVE Online`);
    P.desc = WH.esc(P.desc);
    P.nav = WH.GROUPS.map(x => `<a href="${classSlug(x.key)}"${x.key === g.key ? ' aria-current="page" style="border-color:var(--accent)"' : ""}>${x.short}</a>`).join("");
    const [note, srcs] = WH.CLASS_NOTES[g.key];
    P.intro = WH.esc(note) + srcs.map(s => WH.src(s)).join("");
    P.crumbs = JSON.stringify({ "@context": "https://schema.org", "@type": "BreadcrumbList", itemListElement: [["Wormholes", "/wormholes/"], [NAMES[g.key] || g.name, path]].map(([name, p], i) => ({ "@type": "ListItem", position: i + 1, name, item: SITE + p })) });
    const html = template.replace(/\{\{(\w+)\}\}/g, (all, k) => { if (P[k] == null) throw new Error(`class page ${g.key}: nothing for ${all}`); return P[k]; });
    return { path, html };
  });
}

function parts(g, { WH, sys, holeBy, effects, sitesData, wand }) {
  const P = {};
  const list = sys.systems.filter(s => g.classes.includes(s.class));
  P.count = list.length;

  // tiles
  const eff = list.filter(s => s.effect).length, sh = list.filter(s => s.shattered).length;
  const planets = list.reduce((a, s) => a + s.planets, 0), moons = list.reduce((a, s) => a + s.moons, 0);
  const tiles = [["Systems", WH.num(list.length)], ["With a system effect", `${WH.num(eff)} (${WH.pct(eff, list.length)})`], ["Planets", WH.num(planets)], ["Moons", WH.num(moons)]];
  if (sh && g.key !== "C13") tiles.splice(2, 0, ["Shattered", WH.num(sh)]);
  P.tiles = tiles.map(([a, b]) => `<div class="tile"><b>${b}</b><span>${a}</span></div>`).join("");

  // statics by destination
  const SIZE = [[5e6, "Frigates and destroyers"], [62e6, "Up to battlecruisers, plus the Nestor"], [375e6, "Up to battleships, Marauders and the Orca"], [410e6, "Up to battleships, Marauders and the Orca"], [1e9, "Up to freighters, jump freighters and the Rorqual"], [2e9, "Capitals (no titans or supercarriers)"]];
  const sizeText = m => (SIZE.find(([x]) => x === m) || [0, WH.massShort(m)])[1];
  const dest = {};
  for (const s of list) for (const st of s.statics) {
    const d = (dest[st.targetLabel] ||= { n: 0, confirmed: 0, jumps: new Set() });
    d.n++; if (st.confirmed) d.confirmed++; d.jumps.add(holeBy.get(st.code)?.maxJumpMass);
  }
  const order = ["High-sec", "Low-sec", "Null-sec", "C1", "C2", "C3", "C4", "C5", "C6", "C13", "Thera"];
  P.statics = Object.entries(dest).sort((a, b) => order.indexOf(a[0]) - order.indexOf(b[0])).map(([t, d]) =>
    `<tr><td>${WH.esc(t)}${d.confirmed < d.n ? ` <span class="badge b-warn" title="Tripwire and Wanderer disagree for some of these">${d.n - d.confirmed} unconfirmed</span>` : ""}</td><td class="num">${WH.num(d.n)}</td><td>${[...d.jumps].sort((a, b) => a - b).map(m => `${WH.esc(sizeText(m))} <span class="muted">(${WH.massShort(m)} kg a jump)</span>`).join("<br>")}</td></tr>`).join("");

  // wandering holes
  const wl = wand.classes[g.classes[0]] || [];
  P.wander = !wl.length
    ? `  <p class="note">${g.key === "Drifter" ? "Drifter systems connect through their six statics and scanned-down k-space entrances." : "No other hole types are recorded for this class."}</p>`
    : `  <p class="note">${`Besides its statics, a ${WH.esc(g.short)} system can have these wandering holes open (and K162s from anywhere that connects in). Recorded by Tripwire, Wanderer and whtype.info; how often each appears isn't recorded anywhere we found. A code marked <span class="badge b-info">also a static</span> can open both ways, so finding two or three holes with the same code doesn't mean extra statics: only the static respawns when it collapses, which is how to tell them apart. Players also report short loops, such as a k-space hole straight to the next system.`}</p>
  <div class="tablewrap"><table class="t"><thead><tr><th>Code</th><th>Leads to</th><th>Largest ship size through it</th><th>Sources</th></tr></thead><tbody>${wl.map(w => `<tr><td><b>${w.code}</b>${w.alsoStatic ? ' <span class="badge b-info" title="Some systems of this class have it as a static">also a static</span>' : ""}</td><td>${WH.esc(w.targetLabel)}</td><td>${WH.esc(sizeText(w.maxJumpMass))} <span class="muted">(${WH.massShort(w.maxJumpMass)} kg)</span></td><td>${w.disputed ? `<span class="badge b-warn" title="${WH.esc(w.disputed)}">disputed</span> ` : ""}${w.sources.length > 1 ? `<span class="badge b-ok">${w.sources.length} sources</span>` : `<span class="badge b-warn">${WH.esc(w.sources[0])} only</span>`} <span class="muted">${WH.esc(w.sources.join(", "))}</span></td></tr>`).join("")}</tbody></table></div>`;

  // effects present in this class, at the strength the class actually gets
  const byKind = {};
  for (const s of list) if (s.effect) (byKind[s.effect.kind] ||= { n: 0, beacons: {} }), byKind[s.effect.kind].n++, byKind[s.effect.kind].beacons[s.effect.beacon] = (byKind[s.effect.kind].beacons[s.effect.beacon] || 0) + 1;
  const strength = Object.values(byKind).flatMap(k => Object.keys(k.beacons)).map(id => effects.effects.find(e => e.beacon === +id)?.beaconClass);
  const strengthClasses = [...new Set(strength)];
  P.effNote = Object.keys(byKind).length
    ? `Each effect changes ships in the system, more strongly in higher classes. ${strengthClasses.length === 1 && g.classes.length && strengthClasses[0] !== g.classes[0] ? `<b>Systems here use Class ${strengthClasses[0]} strength.</b> ` : ""}Green helps the pilot, red hurts; white cuts both ways (it affects your enemies' modules too). Values from CCP's data.${WH.src("sde")}`
    : "No system in this class has a system effect.";
  const overridden = list.filter(s => s.effect?.override);
  if (overridden.length) P.effNote += `<span class="caveat" style="display:block;margin-top:8px">${overridden.map(s => `<a href="search?s=${s.name}">${s.name}</a>`).join(", ")}: shown as ellatha.com, eveapex.com and Wanderer list ${overridden.length > 1 ? "them" : "it"}; CCP's own effect data differs.</span>`;
  P.effects = Object.entries(byKind).sort((a, b) => b[1].n - a[1].n).map(([kind, k]) => {
    const beacons = Object.entries(k.beacons).sort((a, b) => b[1] - a[1]);
    return beacons.map(([id, n]) => {
      const e = effects.effects.find(x => x.beacon === +id);
      const odd = beacons.length > 1 ? ` <span class="badge b-warn">${n} system${n > 1 ? "s" : ""} at Class ${e.beaconClass} strength</span>` : "";
      return `<div class="card"><h3 style="margin-top:0">${WH.esc(kind)} <span class="muted cond">${WH.num(n)} systems</span>${odd}</h3><ul class="mods">${e.mods.map(m => `<li><span>${WH.esc(m.label)}</span><b class="${m.good === true ? "good" : m.good === false ? "bad" : ""}">${m.pct > 0 ? "+" : ""}${WH.dec(m.pct, m.pct % 1 ? 1 : 0)}%</b></li>`).join("")}</ul><p class="cond" style="margin:8px 0 0"><a href="./?ec=${e.beaconClass}#effect-${kind.toLowerCase().replace(/ /g, "-")}">What a ${WH.esc(kind)} means for you →</a></p></div>`;
    }).join("");
  }).join("");

  // sites
  const cls = g.classes[0];
  P.sites = cls >= 1 && cls <= 6
    ? `  <h2>Sites</h2>
  <p class="note">Danger tiers are this site's own assessment; <a href="guide#tiers">how they are worked out</a>. Site names from EVE University; waves and blue loot from Rykki's Guide, checked against EVE University; EHP and DPS worked out from CCP's Sleeper stats. <a href="guide#combat">More on these columns</a>.${WH.src("euSites")}</p>
  ${WH.siteTable(cls, sitesData)}
  <p class="note" style="margin-top:8px">Gas, ore and the Rampant Drone Fabricator are covered in the <a href="guide">site guide</a>.</p>`
    : `  <h2>Sites and what to know</h2>
  <p>See the <a href="guide">site guide</a> for ${g.key === "Drifter" ? "Drifters" : g.key === "C13" ? "small-ship and Wolf-Rayet sites" : "Thera"}.</p>`;

  // the search-result text: what this class has that the others don't
  const leads = Object.entries(dest).sort((a, b) => b[1].n - a[1].n).slice(0, 3).map(([t]) => t);
  const leadText = leads.length > 1 ? `${leads.slice(0, -1).join(", ")} and ${leads[leads.length - 1]}` : leads[0];
  const kinds = Object.keys(byKind);
  P.desc = g.key === "Thera" ? `Thera, EVE Online's wormhole hub: ${WH.num(planets)} planets, the holes that can open there, what fits through them and how busy it has been.`
    : g.key === "Drifter" ? "The five Drifter wormhole systems in EVE Online: their statics into C1 to C6, what fits through each, their system effects in numbers and recent kills."
    : `${WH.num(list.length)} ${g.name} wormhole systems in EVE Online${leadText ? `, with statics mostly to ${leadText}` : ""}. ${kinds.length === 1 ? `${kinds[0]} effect` : "System effects"} in numbers${cls <= 6 ? ", Sleeper sites with loot and danger" : ""}, and recent kills.`;
  return P;
}
