// The Forge's daily trade history for one item, cached in a small file per item.
//
// The time it was fetched is kept inside the file. The file's own modified time is no use: the Action clones the data
// branch for every run, which makes every file look brand new, so the cache never expired (found 20 Dec 2026: items
// first priced on an event's launch day stayed at "no trades" for good).
import { readFile, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { esi } from "./esi.mjs";

const DAY = 86400e3;
export const WINDOW_DAYS = 30;

// CCP publishes each finished day just after downtime, about 11:05 UTC: anything fetched before the latest 11:15 is old.
function lastPublished(now = Date.now()) {
  const t = new Date(now); t.setUTCHours(11, 15, 0, 0);
  return +t > now ? +t - DAY : +t;
}

// Returns { recent, last }: the days with trades among the last 30 calendar days (ESI leaves out days without any, so
// "the last 30 rows" can reach back months for a rare item), and the latest day with trades, however old.
export async function marketHistory(region, typeId, file) {
  let saved = null;
  if (existsSync(file)) { try { saved = JSON.parse(await readFile(file, "utf8")); } catch { /* unreadable: fetch again */ } }
  if (!saved?.fetchedAt) saved = null; // the old format had no fetch time
  if (!saved || Date.parse(saved.fetchedAt) < lastPublished()) {
    try {
      const { data } = await esi(`/markets/${region}/history/?type_id=${typeId}`);
      saved = { fetchedAt: new Date().toISOString(), days: data.slice(-WINDOW_DAYS) };
      await writeFile(file, JSON.stringify(saved));
    } catch (e) {
      // 400/404: not a market item, so there is no history and won't be today. Anything else: use what we have, or fail
      // the item rather than save a wrong "no trades".
      if (/answered (400|404) /.test(e.message)) {
        saved = { fetchedAt: new Date().toISOString(), days: [] };
        await writeFile(file, JSON.stringify(saved));
      } else if (!saved) throw e;
    }
  }
  const from = new Date(Date.now() - (WINDOW_DAYS + 1) * DAY).toISOString().slice(0, 10); // the newest finished day is yesterday
  return { recent: saved.days.filter(d => d.date >= from && d.volume > 0), last: saved.days.at(-1) || null };
}
