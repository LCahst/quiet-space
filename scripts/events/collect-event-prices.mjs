// Events section: Jita 4-4 prices for everything a current event page lists (turn-in items, tokens, trader shop items).
// Runs hourly in the Action (EV_OUT and EV_CACHE point it at the data branch there).
//
// Run from the repo root:  node scripts/events/collect-event-prices.mjs
//   EV_OUT=<folder>    where prices.json goes (default events/data)
//   EV_CACHE=<folder>  cache for type IDs and market history (default events/.cache)
//
// Item names come from the event data files (events/data/<event>.json); their type IDs are looked up once with
// ESI POST /universe/ids/ and cached. Prices: every order in The Forge for the type, kept only at Jita IV - Moon 4 -
// Caldari Navy Assembly Plant. Many event items trade rarely, so besides the best buy and sell we keep the order volume
// and 30-day trade count, and flag thin markets so the page doesn't present a lone 50B ISK sell order as a price.

import { readFile, writeFile, mkdir } from "node:fs/promises";
import { existsSync } from "node:fs";
import { esi, pool, stats } from "../lib/esi.mjs";
import { marketHistory } from "../lib/market-history.mjs";

const REGION = 10000002, STATION = 60003760;
const OUT = process.env.EV_OUT || "events/data";
const CACHE = process.env.EV_CACHE || "events/.cache";
const EVENTS = ["fractured-skies", "winter-nexus"];
const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);
await mkdir(OUT, { recursive: true });
await mkdir(`${CACHE}/market-history`, { recursive: true });

// ---------- item names from the event files ----------
const names = new Set();
for (const ev of EVENTS) {
  const d = JSON.parse(await readFile(`events/data/${ev}.json`, "utf8"));
  // an event file lists what to price in whichever of these it has: empires (tokens, turn-in items, trader shops),
  // store (rows with a "price" name: the item itself, or what a blueprint builds) and priceNames (anything else)
  for (const s of d.store || []) if (s.price) names.add(s.price);
  for (const n of d.priceNames || []) names.add(n);
  // every item in our recorded runs (activities[].loot[].items and darkCity.loot[].items: [name, count]), so each run is valued at Jita
  for (const a of [...(d.activities || []), d.darkCity || {}]) for (const r of a.loot || []) for (const [n] of r.items || []) names.add(n);
  for (const e of Object.values(d.empires || {})) {
    names.add(e.token); names.add(e.ore);
    for (const it of Object.values(e.items)) names.add(it);
    for (const s of e.shop) names.add(s[1]);
  }
  for (const s of d.commonShop || []) names.add(s[1]);
}

// ---------- names -> type IDs (cached; ESI wants at most 500 names a call) ----------
const idFile = `${CACHE}/type-ids.json`;
const ids = existsSync(idFile) ? JSON.parse(await readFile(idFile, "utf8")) : {};
// names not found last time are asked again: ESI's name lookup can miss a new item for a while
const missing = [...names].filter(n => !ids[n]);
for (let i = 0; i < missing.length; i += 500) {
  const chunk = missing.slice(i, i + 500);
  const { data } = await esi("/universe/ids/", { method: "POST", body: JSON.stringify(chunk), headers: { "Content-Type": "application/json" } });
  for (const t of data.inventory_types || []) ids[t.name] = t.id;
  for (const n of chunk) if (!(n in ids)) ids[n] = null;
}
// CCP's own names sometimes carry a stray trailing space (live, Nov 2026: "Caldari Conquest Booster Crate "),
// which the exact-name lookup won't match; try that spelling for anything still missing
const retry = [...names].filter(n => !ids[n]);
if (retry.length) {
  const { data } = await esi("/universe/ids/", { method: "POST", body: JSON.stringify(retry.map(n => n + " ")), headers: { "Content-Type": "application/json" } });
  for (const t of data.inventory_types || []) ids[t.name.trim()] = t.id;
}
await writeFile(idFile, JSON.stringify(ids, null, 1));
const unknown = [...names].filter(n => !ids[n]);
if (unknown.length) log(`no type ID for: ${unknown.join(" | ")}`);

// ---------- prices ----------
const items = [...names].filter(n => ids[n]).map(n => ({ name: n, id: ids[n] }));
const prices = {};
const failed = await pool(items, 6, async it => {
  const orders = [];
  for (let page = 1, pages = 1; page <= pages; page++) {
    const { data, headers } = await esi(`/markets/${REGION}/orders/?type_id=${it.id}&order_type=all&page=${page}`);
    pages = +(headers.get("x-pages") || 1);
    orders.push(...data.filter(o => o.location_id === STATION));
  }
  const buys = orders.filter(o => o.is_buy_order), sells = orders.filter(o => !o.is_buy_order);
  // items that can't be sold on the market (e.g. the scanning blueprint crates) have no history
  const { recent, last } = await marketHistory(REGION, it.id, `${CACHE}/market-history/${it.id}.json`);
  const traded30d = recent.reduce((a, d) => a + d.volume, 0);
  // what it has really sold for: the average over the last 7 finished days, weighted by units (longer would drag in an
  // event's launch-week prices). Asking prices for rare items can sit far above this, so the page then shows both.
  const from7 = new Date(Date.now() - 7 * 86400e3).toISOString().slice(0, 10);
  const week = recent.filter(d => d.date >= from7), units7 = week.reduce((a, d) => a + d.volume, 0);
  const soldAverage = units7 ? week.reduce((a, d) => a + d.average * d.volume, 0) / units7 : null;
  const sellVolume = sells.reduce((a, o) => a + o.volume_remain, 0);
  // value: the site's one standard Jita price, worked out the way EVE Tycoon does. Sell orders priced more than 10 times
  // the cheapest are dropped as outliers; value is the average of the cheapest remaining orders that make up the first
  // 5% of what's on sale, so one odd order can't set it. Items with fewer than 10 on sale or fewer than 10 traded in
  // 30 days take the cheapest sell order (what you'd pay); with nothing on sale, Jita's latest daily average trade.
  let value = null, valueBasis = null;
  const asc = [...sells].sort((a, b) => a.price - b.price);
  const kept = asc.filter(o => o.price <= asc[0].price * 10);
  const keptVolume = kept.reduce((a, o) => a + o.volume_remain, 0);
  if (keptVolume >= 10 && traded30d >= 10) {
    const want = Math.max(1, Math.ceil(keptVolume * 0.05));
    let got = 0, isk = 0;
    for (const o of kept) {
      const q = Math.min(o.volume_remain, want - got);
      got += q; isk += q * o.price;
      if (got >= want) break;
    }
    value = isk / got; valueBasis = "sell";
  } else if (asc.length) { value = asc[0].price; valueBasis = "cheapest"; }
  else if (last) { value = last.average; valueBasis = "average"; }
  prices[it.name] = {
    typeId: it.id,
    value, valueBasis,
    buy: buys.length ? Math.max(...buys.map(o => o.price)) : null,
    sell: sells.length ? Math.min(...sells.map(o => o.price)) : null,
    buyVolume: buys.reduce((a, o) => a + o.volume_remain, 0),
    sellVolume,
    traded30d, tradedDays: recent.length,
    lastAverage: last ? last.average : null, lastTraded: last ? last.date : null, soldAverage,
    // thin: hardly trades, so the order book says little about what it's worth
    thin: traded30d < 10
  };
});

log(`${Object.keys(prices).length} priced, ${failed} failed, ${unknown.length} names without a type ID, ${stats.requests} ESI requests`);
await writeFile(`${OUT}/prices.json`, JSON.stringify({
  fetchedAt: new Date().toISOString(),
  market: "Jita IV - Moon 4 - Caldari Navy Assembly Plant (The Forge)", source: "CCP ESI market orders and history",
  basis: "value = the site's standard Jita price, as EVE Tycoon works it out: sell orders over 10x the cheapest dropped, then the average of the cheapest Jita 4-4 sell orders making up the first 5% of units on sale (valueBasis sell); the cheapest sell order when fewer than 10 are on sale or fewer than 10 traded in 30 days (cheapest); the latest daily average trade price when nothing is on sale (average); buy = highest Jita 4-4 buy order (sell now), sell = lowest Jita 4-4 sell order; traded30d = units traded in The Forge over the last 30 days; soldAverage = average price paid in The Forge over the last 7 days, weighted by units; thin = fewer than 10 traded in 30 days",
  failed, unknown, items: Object.fromEntries(Object.entries(prices).sort((a, b) => a[0].localeCompare(b[0])))
}, null, 1));
log(`wrote ${OUT}/prices.json`);
