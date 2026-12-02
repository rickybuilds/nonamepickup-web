"use strict";

const fs = require("node:fs");
const path = require("node:path");
const { createHash } = require("node:crypto");
const { once } = require("node:events");
const Database = require("better-sqlite3");
const cheerio = require("cheerio");

const HELP = `Compare published MVP awards (database is opened read-only).

From api/:
  node scripts/mvp-comparison --match ETPPTF --out /tmp/mvp-example.csv
  node scripts/mvp-comparison --limit 100 --out /tmp/mvps.csv
  node scripts/mvp-comparison --all --out /tmp/all-mvps.csv

Options:
  --db PATH          Override ELO_DB/configured database
  --match ID         One completed match
  --limit N          Latest N completed matches (default: 100)
  --all              All completed matches
  --out PATH         CSV output, or .jsonl for full structured records (required)
  --cache-dir PATH   Successful external results (default: api/.cache/mvp-comparison)
  --refresh          Fetch again instead of using cached results
  --delay-ms N       Pause between matches (default: 1000)
  --timeout-ms N     Per request/navigation/award wait (default: 30000)
  --help             Show help

One-time browser setup is documented in api/docs/mvp-comparison.md.
Progress goes to stderr. No MVP values or schemas are written to SQLite.
`;

function options(argv) {
  const out = { limit: 100, delayMs: 1000, timeoutMs: 30000, refresh: false };
  const values = { "--db": "db", "--match": "match", "--limit": "limit", "--out": "out", "--cache-dir": "cacheDir", "--delay-ms": "delayMs", "--timeout-ms": "timeoutMs" };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--help") out.help = true;
    else if (arg === "--all") out.all = true;
    else if (arg === "--refresh") out.refresh = true;
    else if (values[arg]) {
      if (!argv[i + 1] || argv[i + 1].startsWith("--")) throw new Error(`Missing value for ${arg}`);
      out[values[arg]] = argv[++i];
    } else throw new Error(`Unknown option: ${arg}`);
  }
  for (const key of ["limit", "delayMs", "timeoutMs"]) {
    out[key] = Number(out[key]);
    if (!Number.isSafeInteger(out[key]) || out[key] < (key === "delayMs" ? 0 : 1)) throw new Error(`Invalid ${key}`);
  }
  if (out.all && argv.includes("--limit")) throw new Error("Use --all or --limit, not both");
  if (!out.help && !out.out) throw new Error("--out is required");
  return out;
}

function publicSourceUrl(value, source) {
  const url = new URL(value);
  const hosts = source === "hampalyzer" ? ["app.hampalyzer.com"] : ["www.tfcstats.com", "tfcstats.com"];
  if (url.protocol !== "https:" || !hosts.includes(url.hostname) || url.port || url.username || url.password) throw new Error(`Unexpected ${source} URL: ${value}`);
  if (source === "hampalyzer" ? !url.pathname.startsWith("/parsedlogs/") : !/^\/(pickup|1v1)\//.test(url.pathname)) throw new Error(`Unexpected ${source} path: ${url.pathname}`);
  url.hash = "";
  return url.href;
}

function steamId(value) {
  const text = String(value || "").trim().toUpperCase().replace(/^STEAM_/, "");
  return /^[0-5]:[01]:\d+$/.test(text) ? `STEAM_${text}` : null;
}

function hampalyzerSteamIds($, profile) {
  // p<account>.html identifies the account component, not a complete Steam ID.
  // Read the full ID from the page's explicit roster tracker links; never invent
  // its universe/authentication bits or join players by display name alone.
  const account = new URL(profile).pathname.match(/\/p(\d+)\.html$/)?.[1];
  const ids = new Set();
  if (!account) return ids;
  $('a[href*="steamid="]').each((_, a) => {
    try {
      const id = steamId(new URL($(a).attr("href"), profile).searchParams.get("steamid"));
      if (id && id.split(":").pop() === account) ids.add(id);
    } catch { /* Ignore malformed unrelated links. */ }
  });
  return ids;
}

async function getText(context, url, timeout) {
  const origin = new URL(url).origin;
  for (let redirects = 0; redirects <= 5; redirects++) {
    const response = await context.request.get(url, { timeout, maxRedirects: 0 });
    try {
      if ([301, 302, 303, 307, 308].includes(response.status())) {
        const location = response.headers().location;
        if (!location) throw new Error(`Redirect without a destination at ${url}`);
        const next = new URL(location, url);
        if (next.origin !== origin || next.username || next.password) throw new Error(`Unexpected redirect at ${url}`);
        url = next.href;
        continue;
      }
      if (!response.ok()) throw new Error(`HTTP ${response.status()} at ${url}`);
      return await response.text();
    } finally {
      await response.dispose();
    }
  }
  throw new Error(`Too many redirects at ${url}`);
}

async function hampalyzer(context, url, timeout) {
  const html = await getText(context, url, timeout);
  const $ = cheerio.load(html);
  if (!$("#summary table").length) throw new Error("Hampalyzer round summary not found; page may be unavailable or markup changed");
  const byProfile = new Map();
  $("#summary .mvp").each((_, element) => {
    const link = $(element).closest("tr").find("td.player-name a").first();
    if (!link.length || !link.text().trim() || !link.attr("href")) return;
    const profile = publicSourceUrl(new URL(link.attr("href"), url).href, "hampalyzer");
    const winner = byProfile.get(profile) || { name: link.text().trim(), steam_id: null, player_url: profile, marker: ".mvp", appearances: 0 };
    winner.appearances++;
    byProfile.set(profile, winner);
  });
  const winners = [...byProfile.values()];
  if (!winners.length) return { status: "no_award", winners: [], note: "Summary exists but has no MVP star" };
  const notes = [];
  for (const winner of winners) {
    try {
      let ids = hampalyzerSteamIds($, winner.player_url);
      if (!ids.size) {
        const player = cheerio.load(await getText(context, winner.player_url, timeout));
        ids = hampalyzerSteamIds(player, winner.player_url);
      }
      if (ids.size === 1) winner.steam_id = [...ids][0];
      else notes.push(`Steam identity unconfirmed for ${winner.name}`);
    } catch (error) { notes.push(`Player identity lookup failed for ${winner.name}: ${error.message}`); }
  }
  return { status: "ok", winners, note: notes.join("; ") };
}

async function tfcstats(context, url, timeout) {
  const page = await context.newPage();
  try {
    const response = await page.goto(url, { waitUntil: "domcontentloaded", timeout });
    if (!response || !response.ok()) throw new Error(`HTTP ${response?.status() || "unknown"} at ${url}`);
    publicSourceUrl(page.url(), "tfcstats");
    await page.locator('[title="1st"]').first().waitFor({ state: "attached", timeout });
    // Read explicit podium markers, not table order, kills, star ratings, or CSS colors.
    const medals = await page.locator('[title="1st"], [title="2nd"], [title="3rd"]').evaluateAll(elements => elements.map(element => {
      const owner = element.closest('[title^="View "][title$=" stats"]');
      const title = owner?.getAttribute("title") || "";
      return { place: element.getAttribute("title"), name: title.replace(/^View /, "").replace(/'s stats$/, "").trim() };
    }));
    const podium = {};
    for (const [place, medal] of [["1st", "gold"], ["2nd", "silver"], ["3rd", "bronze"]]) {
      const names = [...new Set(medals.filter(row => row.place === place && row.name).map(row => row.name))];
      if (names.length > 1) throw new Error(`Multiple ${place} award owners; refusing an ambiguous podium`);
      podium[medal] = names.length ? { name: names[0], steam_id: null, marker: `title=${place}` } : null;
    }
    if (!podium.gold) throw new Error("Gold award owner not found; TFCStats markup may have changed");
    const notes = [];
    // The API supplies identities only. It never determines medal ordering.
    try {
      const parsed = new URL(url);
      const slug = parsed.pathname.split("/").filter(Boolean)[1];
      const data = JSON.parse(await getText(context, `${parsed.origin}/api/pickup/${encodeURIComponent(decodeURIComponent(slug))}`, timeout));
      for (const winner of Object.values(podium).filter(Boolean)) {
        const ids = new Set((data.players || []).filter(p => p.playerName === winner.name).map(p => steamId(p.steamid)).filter(Boolean));
        if (ids.size === 1) winner.steam_id = [...ids][0];
        else notes.push(`Steam identity unconfirmed for ${winner.name}`);
      }
    } catch (error) { notes.push(`Optional Steam identity lookup failed: ${error.message}`); }
    return { status: podium.silver && podium.bronze ? "ok" : "partial", ...podium, note: notes.join("; ") };
  } finally { await page.close(); }
}

async function external(context, source, input, opts) {
  if (!input) return { status: "missing_url", source_url: null };
  let url;
  try {
    url = publicSourceUrl(input, source);
    const cacheVersion = source === "hampalyzer" ? "v2" : "v1";
    const key = createHash("sha256").update(`${cacheVersion}:${source}:${url}`).digest("hex");
    const file = path.join(opts.cacheDir, `${key}.json`);
    if (!opts.refresh && fs.existsSync(file)) {
      try {
        const cached = JSON.parse(fs.readFileSync(file, "utf8"));
        if (cached.source_url === url && cached.status === "ok") return { ...cached, cached: true };
      } catch { /* An interrupted cache write should be fetched again. */ }
    }
    const parsed = await (source === "hampalyzer" ? hampalyzer : tfcstats)(context, url, opts.timeoutMs);
    const result = { ...parsed, source_url: url, fetched_at: new Date().toISOString(), cached: false };
    if (result.status === "ok") fs.writeFileSync(file, JSON.stringify(result, null, 2) + "\n");
    return result;
  } catch (error) { return { status: "error", source_url: url || input, error: error.message }; }
}

function readMatches(opts) {
  const db = new Database(opts.db, { readonly: true, fileMustExist: true, timeout: 5000 });
  try {
    db.pragma("query_only = ON");
    const rows = db.prepare(`SELECT * FROM matches WHERE status='completed'
      ${opts.match ? "AND match_id = ?" : ""}
      ORDER BY created_at DESC, match_id LIMIT ?`).all(...(opts.match ? [opts.match] : []), opts.all ? -1 : opts.limit);
    return rows;
  } finally { db.close(); }
}

function agreement(a, b) {
  // Display aliases are not reliable player identities; never equate names alone.
  if (!a?.steam_id || !b?.steam_id) return "unknown";
  return a.steam_id === b.steam_id ? "yes" : "no";
}

function toCsvRow(record) {
  const h = record.hampalyzer;
  const t = record.tfcstats;
  const nn = record.noname;
  const stars = h.winners || [];
  const compareStars = other => !stars.length ? "unknown"
    : stars.some(w => agreement(w, other) === "yes") ? "yes"
      : stars.every(w => agreement(w, other) === "no") ? "no" : "unknown";
  return {
    match_id: record.match_id, played_utc: record.played_utc, map_name: record.map_name,
    hampalyzer_mvp: stars.map(w => w.name).join(" | "),
    hampalyzer_steam_ids: stars.map(w => w.steam_id || "").join(" | "),
    tfcstats_gold: t.gold?.name, tfcstats_gold_steam_id: t.gold?.steam_id,
    tfcstats_silver: t.silver?.name, tfcstats_silver_steam_id: t.silver?.steam_id,
    tfcstats_bronze: t.bronze?.name, tfcstats_bronze_steam_id: t.bronze?.steam_id,
    noname_mvp: nn.winner?.name, noname_steam_id: nn.winner?.steam_id,
    noname_raw_score: nn.raw_score, noname_display_score: nn.display_score, noname_formula: nn.formula,
    hampalyzer_equals_tfcstats_gold: compareStars(t.gold),
    hampalyzer_equals_noname: compareStars(nn.winner),
    tfcstats_gold_equals_noname: agreement(t.gold, nn.winner),
    hampalyzer_status: h.status, tfcstats_status: t.status, noname_status: nn.status,
    hampalyzer_error: h.error, tfcstats_error: t.error, noname_reason: nn.reason,
    hampalyzer_note: h.note, tfcstats_note: t.note,
    hampalyzer_fetched_at: h.fetched_at, tfcstats_fetched_at: t.fetched_at,
    hampalyzer_url: h.source_url, tfcstats_url: t.source_url,
    noname_url: `https://nonamepickup.servehalflife.com/match.html?id=${encodeURIComponent(record.match_id)}`
  };
}

function csv(value) {
  const text = value == null ? "" : String(value);
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

async function main() {
  const opts = options(process.argv.slice(2));
  if (opts.help) { console.log(HELP); return; }
  const config = require("../../src/config");
  opts.db = path.resolve(opts.db || config.ELO_DB);
  opts.out = path.resolve(opts.out);
  opts.cacheDir = path.resolve(opts.cacheDir || path.join(__dirname, "../../.cache/mvp-comparison"));
  if (opts.out === opts.db) throw new Error("Output must not be the database path");
  const matches = readMatches(opts);
  if (!matches.length) throw new Error("No completed matches matched the selection");
  let chromium;
  try { ({ chromium } = require("playwright")); }
  catch { throw new Error("Install the separate scraper dependency first: npm install --prefix scripts/mvp-comparison (from api/)"); }
  const browser = await chromium.launch({ headless: true });
  let context;
  let output;
  try {
    context = await browser.newContext({ serviceWorkers: "block" });
    // Archived match pages need scripts but no images, fonts, or media downloads.
    await context.route("**/*", route => ["image", "font", "media"].includes(route.request().resourceType()) ? route.abort() : route.continue());
    fs.mkdirSync(opts.cacheDir, { recursive: true });
    fs.mkdirSync(path.dirname(opts.out), { recursive: true });
    // Do not overwrite an earlier report or any existing file.
    output = fs.createWriteStream(opts.out, { flags: "wx", encoding: "utf8" });
    await once(output, "open");
    let outputError;
    output.on("error", error => { outputError = error; });
    const write = async text => {
      if (outputError) throw outputError;
      if (!output.write(text)) await once(output, "drain");
    };
    const jsonl = path.extname(opts.out).toLowerCase() === ".jsonl";
    let columns;
    let errors = 0;
    for (let index = 0; index < matches.length; index++) {
      const m = matches[index];
      const h = await external(context, "hampalyzer", m.hampalyzer_url, opts);
      const t = await external(context, "tfcstats", m.tfcstats_url, opts);
      const record = {
        match_id: m.match_id, played_utc: new Date(Number(m.created_at) * 1000).toISOString(), map_name: m.map_name,
        hampalyzer: h, tfcstats: t,
        noname: {
          source: "matches.nn_mvp_*", status: m.nn_mvp_status || "not_computed", reason: m.nn_mvp_reason || null,
          winner: m.nn_mvp_status === "available" ? { name: m.nn_mvp_display_name || m.nn_mvp_player_key, steam_id: steamId(m.nn_mvp_steam_id || m.nn_mvp_player_key) } : null,
          raw_score: m.nn_mvp_final_score, display_score: m.nn_mvp_display_score, formula: m.nn_mvp_formula_version
        }
      };
      if (jsonl) await write(JSON.stringify(record) + "\n");
      else {
        const row = toCsvRow(record);
        if (!columns) { columns = Object.keys(row); await write(columns.map(csv).join(",") + "\n"); }
        await write(columns.map(key => csv(row[key])).join(",") + "\n");
      }
      if ([h, t].some(result => result.status === "error" || result.status === "partial")) errors++;
      console.error(`[${index + 1}/${matches.length}] ${m.match_id}: Hamp=${(h.winners || []).map(w => w.name).join(" / ") || h.status}; TFC gold=${t.gold?.name || t.status}; NN=${record.noname.winner?.name || record.noname.status}`);
      if (index + 1 < matches.length && opts.delayMs) await new Promise(resolve => setTimeout(resolve, opts.delayMs));
    }
    if (outputError) throw outputError;
    output.end();
    await once(output, "finish");
    console.error(`Saved ${matches.length} matches to ${opts.out}; ${errors} with external errors/partial awards. SQLite was not modified.`);
    if (errors) process.exitCode = 1;
  } finally {
    if (output && !output.writableFinished) output.destroy();
    if (context) await context.close();
    await browser.close();
  }
}

if (require.main === module) main().catch(error => { console.error(error.message); process.exitCode = 1; });

module.exports = { hampalyzer, tfcstats, publicSourceUrl, steamId, toCsvRow };
