// Quiet Space website: sends www.quietspace.fun to quietspace.fun and old page addresses to their new ones,
// then serves the built site files.
const CLASSES = ["c1", "c2", "c3", "c4", "c5", "c6", "c13", "thera", "drifter"];

// Wormhole class pages: /wormholes/class?c=C3 (their address until 27 Dec 2026) and /wormholes/C3 -> /wormholes/c3
function classPage(url) {
  const m = url.pathname.match(/^\/wormholes\/(class|c\d+|thera|drifter)(?:\.html)?$/i);
  if (!m) return null;
  const name = m[1].toLowerCase();
  if (name !== "class") return CLASSES.includes(name) ? name : null;
  const c = (url.searchParams.get("c") || "").toLowerCase();
  return CLASSES.includes(c) ? c : "c1"; // the old page showed C1 when it didn't know the class
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const old = url.href;
    if (url.hostname !== "quietspace.fun" && url.hostname.endsWith("quietspace.fun")) url.hostname = "quietspace.fun";
    const cls = classPage(url);
    if (cls && url.pathname !== `/wormholes/${cls}`) {
      url.pathname = `/wormholes/${cls}`;
      url.searchParams.delete("c");
    }
    if (url.href !== old) return Response.redirect(url.href, 301);
    return env.ASSETS.fetch(request);
  },
};
