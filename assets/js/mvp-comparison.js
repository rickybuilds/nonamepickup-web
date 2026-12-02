/* CSV-driven MVP analytics. All uploaded data stays in the browser. */
(() => {
  "use strict";
  const $ = id => document.getElementById(`mva-${id}`);
  const escape = value => String(value ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const number = value => Number(value).toLocaleString("en-US");
  const percent = (a, b) => b ? `${(100 * a / b).toFixed(1)}%` : "—";
  const PAIRS = { ht: { label: "Hampalyzer / TFC gold", color: "#7dbbff" }, hn: { label: "Hampalyzer / NoName", color: "#c2a4ff" }, tn: { label: "TFC gold / NoName", color: "#59d7bc" } };
  const LIMIT = 25 * 1024 * 1024;
  const PUBLISHED = "data/mvp-comparison.csv";
  const REQUIRED = ["match_id", "played_utc", "map_name", "hampalyzer_mvp", "hampalyzer_steam_ids", "tfcstats_gold", "tfcstats_gold_steam_id", "noname_mvp", "noname_steam_id"];
  const state = { rows: [], filtered: [], headers: [], generation: 0, page: 0, allPlayers: false, label: "", importNote: "" };
  const steam = value => {
    const text = String(value || "").trim().toUpperCase().replace(/^STEAM_/, "");
    return /^[0-5]:[01]:\d+$/.test(text) ? `STEAM_${text}` : null;
  };
  const metric = (rows, key) => rows.reduce((m, row) => { if (row.pairs[key] !== null) { m.total++; if (row.pairs[key]) m.same++; } return m; }, { same: 0, total: 0 });

  function parseCsv(text) {
    text = text.replace(/^\uFEFF/, "");
    const rows = [];
    let row = [], field = "", quoted = false, closed = false;
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (quoted) {
        if (c === '"') { if (text[i + 1] === '"') { field += '"'; i++; } else { quoted = false; closed = true; } }
        else field += c;
      } else if (c === ',' || c === '\n' || c === '\r') {
        row.push(field); field = ""; closed = false;
        if (c !== ',') { if (row.some(cell => cell.trim())) rows.push(row); row = []; if (c === '\r' && text[i + 1] === '\n') i++; }
      } else if (c === '"') {
        if (field || closed) throw new Error("Invalid CSV quoting. Export the original file as comma-separated CSV.");
        quoted = true;
      } else {
        if (closed) { if (!/\s/.test(c)) throw new Error("Unexpected text after a quoted CSV field."); }
        else field += c;
      }
    }
    if (quoted) throw new Error("The CSV ends inside a quoted field. Wait for the export to finish, then open it again.");
    row.push(field); if (row.some(cell => cell.trim())) rows.push(row);
    if (rows.length < 2) throw new Error("This file has no match rows.");
    const headers = rows.shift().map(h => h.trim().toLowerCase());
    if (new Set(headers).size !== headers.length || headers.some(h => !h)) throw new Error("The CSV has blank or duplicate column names.");
    const missing = REQUIRED.filter(key => !headers.includes(key));
    if (missing.length) throw new Error(`Missing columns: ${missing.join(", ")}. Use the external MVP scraper export, not the older SQL-only export.`);
    const result = [];
    let skipped = 0;
    for (const cells of rows) {
      if (cells.length !== headers.length) { skipped++; continue; }
      const raw = Object.create(null);
      headers.forEach((h, i) => { raw[h] = cells[i]; });
      const date = new Date(raw.played_utc);
      if (!raw.match_id.trim() || !Number.isFinite(date.getTime())) { skipped++; continue; }
      raw.match_id = raw.match_id.trim();
      result.push(normalize(raw, date));
    }
    if (!result.length) throw new Error("No usable matches: check match IDs, dates, and the number of CSV fields.");
    return { rows: result, headers, skipped };
  }

  function identity(raw, nameKey, idKey, allowed, multiple = false) {
    const name = (raw[nameKey] || "").trim();
    const tokens = (raw[idKey] || "").split(/\s*\|\s*/);
    const valid = tokens.map(steam);
    const ids = allowed ? [...new Set(valid.filter(Boolean))] : [];
    const names = multiple ? name.split(" | ") : [name];
    const nameById = Object.fromEntries(valid.flatMap((id, index) => id && names[index] ? [[id, names[index]]] : []));
    return { name, ids, nameById, complete: allowed && valid.length > 0 && valid.every(Boolean) && (multiple || valid.length === 1) };
  }
  function compare(a, b) {
    if (a.ids.some(id => b.ids.includes(id))) return true;
    return a.complete && b.complete ? false : null;
  }
  function normalize(raw, date) {
    const hStatus = raw.hampalyzer_status || "ok", tStatus = raw.tfcstats_status || "ok", nStatus = raw.noname_status || "available";
    const h = identity(raw, "hampalyzer_mvp", "hampalyzer_steam_ids", hStatus === "ok", true);
    const gold = identity(raw, "tfcstats_gold", "tfcstats_gold_steam_id", ["ok", "partial"].includes(tStatus));
    const silver = identity(raw, "tfcstats_silver", "tfcstats_silver_steam_id", ["ok", "partial"].includes(tStatus));
    const bronze = identity(raw, "tfcstats_bronze", "tfcstats_bronze_steam_id", ["ok", "partial"].includes(tStatus));
    const nn = identity(raw, "noname_mvp", "noname_steam_id", nStatus === "available");
    const pairs = { ht: compare(h, gold), hn: compare(h, nn), tn: compare(gold, nn) };
    const values = Object.values(pairs);
    const common = values.every(value => value !== null);
    const same = values.filter(Boolean).length;
    const pattern = !common ? "unknown" : same === 3 ? "unanimous" : same === 0 ? "split" : same === 2 ? "overlap" : Object.keys(pairs).find(key => pairs[key]);
    let podium = "unknown";
    if (nn.complete) {
      const hits = [["gold", gold], ["silver", silver], ["bronze", bronze]].filter(([, award]) => compare(nn, award) === true);
      if (hits.length === 1) podium = hits[0][0];
      else if (!hits.length && [gold, silver, bronze].every(a => a.complete)) podium = "off";
    }
    const awards = { h, gold, silver, bronze, nn };
    const search = [raw.match_id, raw.map_name, ...Object.values(awards).flatMap(a => [a.name, ...a.ids])].join(" ").toLowerCase();
    return { raw, date, day: date.toISOString().slice(0, 10), map: raw.map_name.trim() || "(unknown map)", awards, pairs, common, pattern, podium, search, awardSearch: Object.values(awards).flatMap(a => [a.name, ...a.ids]).join(" ").toLowerCase() };
  }

  function message(text, kind = "") { $("message").textContent = text; $("message").className = `mva-message ${kind}`; }
  function optionList(values, label) { return `<option value="">${label}</option>${values.map(v => `<option value="${escape(v)}">${escape(v)}</option>`).join("")}`; }
  function install(parsed, label) {
    const byMatch = new Map();
    const headers = new Set();
    let inputCount = 0, skipped = 0;
    for (const file of parsed) { file.headers.forEach(h => headers.add(h)); skipped += file.skipped; inputCount += file.rows.length; file.rows.forEach(row => byMatch.set(row.raw.match_id, row)); }
    state.rows = [...byMatch.values()].sort((a, b) => b.date - a.date);
    state.headers = [...headers]; state.label = label; state.page = 0; state.allPlayers = false;
    state.importNote = `${number(inputCount - state.rows.length)} duplicate rows replaced; ${number(skipped)} malformed rows skipped.`;
    $("filters").reset();
    $("map").innerHTML = optionList([...new Set(state.rows.map(r => r.map))].sort(), "All maps");
    $("formula").innerHTML = optionList([...new Set(state.rows.map(r => r.raw.noname_formula || "(not recorded)"))].sort(), "All formulas");
    const players = playerRows(state.rows);
    $("player-list").innerHTML = players.map(p => `<option value="${escape(p.id)}">${escape(p.name)}</option>`).join("");
    $("dataset-name").textContent = label;
    const days = state.rows.map(r => r.day).sort();
    $("dataset-info").textContent = `${number(state.rows.length)} unique matches · ${days[0]} to ${days.at(-1)} UTC · ${state.importNote}`;
    $("import").hidden = true; $("workspace").hidden = false;
    message(`Loaded ${label}. ${state.importNote}${state.rows.length < 10 ? " Small sample: percentages may change substantially with more games." : ""}`);
    update();
  }
  async function importFiles(files) {
    const list = [...files];
    if (!list.length) return;
    const generation = ++state.generation;
    message("Reading CSV files…", "is-loading");
    try {
      if (list.reduce((n, f) => n + f.size, 0) > LIMIT) throw new Error("Choose files totaling 25 MB or less. Split larger exports before opening them.");
      const parsed = [];
      for (const file of list) { try { parsed.push(parseCsv(await file.text())); } catch (e) { throw new Error(`${file.name}: ${e.message}`); } }
      if (generation !== state.generation) return;
      install(parsed, list.map(f => f.name).join(" + "));
    } catch (error) { if (generation === state.generation) message(error.message, "is-error"); }
    finally { $("file").value = ""; }
  }
  async function published(initial = false) {
    const generation = ++state.generation;
    message("Loading published CSV…", "is-loading");
    $("published").disabled = true;
    try {
      const response = await fetch(PUBLISHED, { cache: "no-store", signal: AbortSignal.timeout(20000) });
      if (!response.ok) throw new Error(`Published CSV returned HTTP ${response.status}.`);
      if (Number(response.headers.get("content-length")) > LIMIT) throw new Error("Published CSV is larger than 25 MB.");
      const reader = response.body.getReader(), chunks = [];
      let size = 0;
      for (;;) { const { done, value } = await reader.read(); if (done) break; size += value.byteLength; if (size > LIMIT) { await reader.cancel(); throw new Error("Published CSV is larger than 25 MB."); } chunks.push(value); }
      const text = await new Blob(chunks).text();
      if (generation !== state.generation) return;
      install([parseCsv(text)], "Published MVP comparison");
    } catch (error) {
      if (generation === state.generation) message(initial ? "No published dataset loaded. Open your CSV below to start exploring." : `${error.message} Open a local CSV, or publish data/mvp-comparison.csv and try again.`, initial ? "" : "is-error");
    } finally { $("published").disabled = false; }
  }

  function filterValues() {
    return Object.fromEntries(["map", "player", "from", "to", "formula", "outcome", "search"].map(id => [id, $(id).value.trim()]));
  }
  function update() {
    const f = filterValues();
    const playerId = steam(f.player);
    if (f.from && f.to && f.from > f.to) { $("filter-count").textContent = "The From date must be on or before the To date."; state.filtered = []; }
    else {
      state.filtered = state.rows.filter(r => {
        if (f.map && r.map !== f.map || f.formula && (r.raw.noname_formula || "(not recorded)") !== f.formula) return false;
        if (f.from && r.day < f.from || f.to && r.day > f.to) return false;
        if (f.player && (playerId ? !Object.values(r.awards).some(a => a.ids.includes(playerId)) : !r.awardSearch.includes(f.player.toLowerCase()))) return false;
        if (f.search && !r.search.includes(f.search.toLowerCase())) return false;
        if (f.outcome === "unanimous" && r.pattern !== "unanimous" || f.outcome === "split" && r.pattern !== "split" || f.outcome === "unknown" && r.common) return false;
        if (f.outcome === "disagree" && !Object.values(r.pairs).includes(false)) return false;
        if (["ht", "hn", "tn"].includes(f.outcome) && r.pairs[f.outcome] !== false) return false;
        if (f.outcome === "onpodium" && !["gold", "silver", "bronze"].includes(r.podium) || f.outcome === "offpodium" && r.podium !== "off") return false;
        if (f.outcome === "errors" && ![r.raw.hampalyzer_status, r.raw.tfcstats_status, r.raw.noname_status].some(s => ["error", "partial", "unavailable"].includes(s))) return false;
        return true;
      });
      $("filter-count").innerHTML = `<strong>${number(state.filtered.length)}</strong> of ${number(state.rows.length)} matches${Object.values(f).some(Boolean) ? " · filters active" : " · entire imported history"}. All sections below use this selection.`;
    }
    state.page = 0;
    renderOverview(); renderTrend(); renderMaps(); renderPlayers(); renderMatches(); renderCoverage();
    $("export").disabled = !state.filtered.length; $("summary-export").disabled = !state.filtered.length;
  }

  function renderOverview() {
    const rows = state.filtered, common = rows.filter(r => r.common), agreed = rows.filter(r => r.pattern === "unanimous").length;
    const ids = new Set(rows.flatMap(r => Object.values(r.awards).flatMap(a => a.ids)));
    const kpis = [["Matches selected", number(rows.length), `${number(new Set(rows.map(r => r.map)).size)} maps in this selection`], ["All three agree", percent(agreed, common.length), `${number(agreed)} / ${number(common.length)} fully comparable matches`], ["Awarded players", number(ids.size), "Unique confirmed Steam IDs"], ["Incomplete comparison", number(rows.length - common.length), "Excluded from the all-three agreement rate"]];
    $("kpis").innerHTML = kpis.map(([title, value, note]) => `<div class="mva-kpi"><span>${title}</span><strong>${value}</strong><small>${note}</small></div>`).join("");
    $("pairs").innerHTML = Object.entries(PAIRS).map(([key, pair]) => {
      const m = metric(rows, key);
      return `<article class="mva-pair" style="--pair-color:${pair.color}"><h3>${pair.label}</h3><div class="mva-pair-value"><strong>${percent(m.same, m.total)}</strong><span>${number(m.same)} / ${number(m.total)} agree</span></div><div class="mva-track" aria-hidden="true"><span style="--bar-width:${m.total ? 100 * m.same / m.total : 0}%"></span></div><p>${number(m.total - m.same)} different · ${number(rows.length - m.total)} unresolved${m.total && m.total < 10 ? " · small sample" : ""}</p></article>`;
    }).join("");
    const podium = [["gold", "Gold", "#edc77f"], ["silver", "Silver", "#c9d7e9"], ["bronze", "Bronze", "#cf9977"], ["off", "Off podium", "#8196b5"]].map(([key, label, color]) => ({ label, color, count: rows.filter(r => r.podium === key).length }));
    $("podium").innerHTML = distribution(podium) + `<p class="mva-caption">${number(rows.filter(r => r.podium !== "unknown").length)} resolved placements · ${number(rows.filter(r => r.podium === "unknown").length)} unresolved.</p>`;
    const patterns = [["unanimous", "All three agree", "#59d7bc"], ["ht", "Hampalyzer + TFC gold", "#7dbbff"], ["hn", "Hampalyzer + NoName", "#c2a4ff"], ["tn", "TFC gold + NoName", "#edc77f"], ["split", "All three differ", "#f4a58c"], ["overlap", "Multiple-star overlap", "#e3b7d3"], ["unknown", "Incomplete", "#667c9b"]].map(([key, label, color]) => ({ label, color, count: rows.filter(r => r.pattern === key).length }));
    $("consensus").innerHTML = distribution(patterns, true);
  }
  function distribution(groups, hideZero = false) {
    const total = groups.reduce((n, g) => n + g.count, 0);
    return `<div class="mva-distribution" aria-hidden="true">${groups.map(g => `<span style="width:${total ? 100 * g.count / total : 0}%;background:${g.color}"></span>`).join("")}</div><div class="mva-distribution-list">${groups.filter(g => !hideZero || g.count).map(g => `<div class="mva-distribution-row"><span><i class="mva-dot" style="background:${g.color}" aria-hidden="true"></i>${g.label}</span><b>${number(g.count)} <span class="mva-muted">(${percent(g.count, total)})</span></b></div>`).join("") || '<p class="mva-muted">No matches in this selection.</p>'}</div>`;
  }
  function groupsBy(rows, keyFn) {
    const groups = new Map();
    for (const row of rows) { const key = keyFn(row); if (!groups.has(key)) groups.set(key, []); groups.get(key).push(row); }
    return groups;
  }
  function periodKey(row) {
    if ($("period").value === "day") return row.day;
    if ($("period").value === "month") return row.day.slice(0, 7);
    const d = new Date(`${row.day}T00:00:00Z`); d.setUTCDate(d.getUTCDate() - (d.getUTCDay() + 6) % 7); return d.toISOString().slice(0, 10);
  }
  function renderTrend() {
    const groups = [...groupsBy(state.filtered, periodKey)].sort(([a], [b]) => a.localeCompare(b));
    const visible = groups.slice(-52);
    const metrics = visible.map(([label, rows]) => ({ label, ...Object.fromEntries(Object.keys(PAIRS).map(key => [key, metric(rows, key)])) }));
    if (!visible.length) { $("trend").innerHTML = '<div class="mva-chart-empty">No matches to chart. Adjust your filters.</div>'; $("trend-table").innerHTML = ""; return; }
    const width = 680, height = 260, left = 42, right = 16, top = 15, bottom = 42;
    const x = i => visible.length === 1 ? width / 2 : left + i * (width - left - right) / (visible.length - 1);
    const y = value => top + (100 - value) / 100 * (height - top - bottom);
    let chart = `<svg class="mva-chart" viewBox="0 0 ${width} ${height}" role="img" aria-label="Agreement percentages by ${escape($("period").value)}. Exact counts are available in View trend numbers.">`;
    for (const n of [0, 25, 50, 75, 100]) chart += `<line class="mva-gridline" x1="${left}" x2="${width - right}" y1="${y(n)}" y2="${y(n)}"/><text x="${left - 8}" y="${y(n) + 4}" text-anchor="end">${n}%</text>`;
    for (const [key, pair] of Object.entries(PAIRS)) {
      let segment = [];
      const segments = [];
      metrics.forEach((m, i) => { if (m[key].total) segment.push(`${x(i)},${y(100 * m[key].same / m[key].total)}`); else if (segment.length) { segments.push(segment); segment = []; } });
      if (segment.length) segments.push(segment);
      chart += segments.map(s => `<polyline stroke="${pair.color}" points="${s.join(" ")}"/>`).join("");
      chart += metrics.map((m, i) => m[key].total ? `<circle cx="${x(i)}" cy="${y(100 * m[key].same / m[key].total)}" r="4.5" fill="${pair.color}"><title>${escape(`${m.label}: ${pair.label} — ${percent(m[key].same, m[key].total)} (${m[key].same}/${m[key].total})`)}</title></circle>` : "").join("");
    }
    const indices = [...new Set([0, Math.floor((visible.length - 1) / 3), Math.floor(2 * (visible.length - 1) / 3), visible.length - 1])];
    chart += indices.map(i => `<text x="${x(i)}" y="${height - 15}" text-anchor="middle">${escape(visible[i][0])}</text>`).join("") + "</svg>";
    $("trend").innerHTML = chart + (groups.length > 52 ? '<p class="mva-caption">Showing the latest 52 periods. Other analytics include the entire selection.</p>' : "");
    $("trend-table").innerHTML = `<table><thead><tr><th>Period (UTC)</th>${Object.values(PAIRS).map(p => `<th>${p.label}</th>`).join("")}</tr></thead><tbody>${metrics.map(m => `<tr><td>${escape(m.label)}</td>${Object.keys(PAIRS).map(k => `<td>${percent(m[k].same, m[k].total)}<small>${m[k].same} / ${m[k].total}</small></td>`).join("")}</tr>`).join("")}</tbody></table>`;
  }

  function mapRows(rows) {
    return [...groupsBy(rows, r => r.map)].map(([map, games]) => ({ map, count: games.length, ht: metric(games, "ht"), hn: metric(games, "hn"), tn: metric(games, "tn"), all: games.filter(g => g.pattern === "unanimous").length, eligible: games.filter(g => g.common).length }));
  }
  function mapSample() { return Math.max(1, Math.trunc(Number($("min-games").value) || 1)); }
  function renderMaps() {
    const pair = $("map-pair").value, min = mapSample();
    const rows = mapRows(state.filtered).filter(r => r[pair].total >= min).sort((a, b) => b[pair].total - a[pair].total || a.map.localeCompare(b.map));
    const top = rows.slice(0, 12);
    $("map-chart").innerHTML = top.length ? `<div class="mva-map-bars">${top.map(r => `<div class="mva-map-row"><button type="button" data-map="${escape(r.map)}">${escape(r.map)}</button><div class="mva-track" style="--pair-color:${PAIRS[pair].color}"><span style="--bar-width:${100 * r[pair].same / r[pair].total}%"></span></div><span>${percent(r[pair].same, r[pair].total)} <small>${r[pair].same}/${r[pair].total} agree</small></span></div>`).join("")}</div><p class="mva-muted">${PAIRS[pair].label} · ${number(rows.length)} maps meet the sample threshold. Chart shows up to 12 maps with the most comparable games. Select a map to filter.</p>` : '<div class="mva-chart-empty">No maps meet this sample threshold. Lower the minimum or adjust the filters.</div>';
    $("map-table").innerHTML = `<table><thead><tr><th>Map</th><th class="num">Matches</th><th class="num">Hamp / TFC gold</th><th class="num">Hamp / NN</th><th class="num">TFC gold / NN</th><th class="num">All three</th></tr></thead><tbody>${rows.map(r => `<tr><td><button type="button" class="mva-text-button" data-map="${escape(r.map)}">${escape(r.map)}</button></td><td class="num">${r.count}</td>${["ht", "hn", "tn"].map(k => `<td class="num">${percent(r[k].same, r[k].total)}<small>${r[k].same}/${r[k].total}</small></td>`).join("")}<td class="num">${percent(r.all, r.eligible)}<small>${r.all}/${r.eligible}</small></td></tr>`).join("") || '<tr><td colspan="6" class="mva-empty-row">No eligible maps.</td></tr>'}</tbody></table>`;
  }
  function playerRows(rows) {
    const players = new Map();
    const sorted = [...rows].sort((a, b) => a.date - b.date);
    for (const row of sorted) {
      for (const [key, award] of Object.entries(row.awards)) {
        for (const id of award.ids) {
          const p = players.get(id) || { id, name: id, aliases: new Set(), h: 0, gold: 0, silver: 0, bronze: 0, nn: 0, shared: 0, all: 0, podium: 0 };
          // NN uses the current canonical display name; multiple Hamp stars may have several names.
          const name = award.nameById[id];
          if (name) { p.aliases.add(name); if (key === "nn" || p.name === p.id) p.name = name; }
          p[key]++;
          if (["gold", "silver", "bronze"].includes(key)) p.podium++;
          players.set(id, p);
        }
      }
      if (row.pairs.tn === true) for (const id of row.awards.nn.ids) if (players.has(id)) players.get(id).shared++;
      if (row.pattern === "unanimous") for (const id of row.awards.nn.ids) if (players.has(id)) players.get(id).all++;
    }
    return [...players.values()];
  }
  function renderPlayers() {
    const key = $("player-sort").value;
    const players = playerRows(state.filtered).sort((a, b) => b[key] - a[key] || b.nn - a.nn || a.name.localeCompare(b.name));
    const visible = state.allPlayers ? players : players.slice(0, 30);
    $("player-table").innerHTML = `<table><thead><tr><th>Player / Steam ID</th><th class="num">Hamp stars</th><th class="num">TFC gold</th><th class="num">Silver</th><th class="num">Bronze</th><th class="num">NoName</th><th class="num">Shared gold + NN</th><th class="num">All three</th></tr></thead><tbody>${visible.map(p => `<tr><td><button type="button" class="mva-text-button" data-player="${escape(p.id)}" title="${escape([...p.aliases].join(" / "))}">${escape(p.name)}</button><small>${escape(p.id)}${p.aliases.size > 1 ? ` · ${p.aliases.size} aliases` : ""}</small></td>${["h", "gold", "silver", "bronze", "nn", "shared", "all"].map(k => `<td class="num">${number(p[k])}</td>`).join("")}</tr>`).join("") || '<tr><td colspan="8" class="mva-empty-row">No confirmed awarded-player identities in this selection.</td></tr>'}</tbody></table><p class="mva-table-note">Showing ${visible.length} of ${players.length} awarded players. Select a player to filter matches where they received any listed award.</p>`;
    $("player-more").hidden = state.allPlayers || players.length <= 30;
  }

  const patternNames = { unanimous: "All three agree", ht: "Hamp + TFC gold", hn: "Hamp + NN", tn: "TFC gold + NN", split: "All three differ", overlap: "Star overlap", unknown: "Incomplete" };
  function sourceLink(value, source) {
    try { const u = new URL(value); const hosts = source === "Hampalyzer" ? ["app.hampalyzer.com"] : ["www.tfcstats.com", "tfcstats.com"]; return u.protocol === "https:" && hosts.includes(u.hostname) && !u.username && !u.password ? `<a href="${escape(u.href)}" target="_blank" rel="noopener noreferrer">Open ${source}</a>` : ""; } catch { return ""; }
  }
  function awardText(award) { return award.name ? escape(award.name) : '<span class="mva-muted">Not available</span>'; }
  function renderMatches() {
    const sort = $("match-sort").value, size = Number($("page-size").value);
    const rows = [...state.filtered].sort((a, b) => sort === "oldest" ? a.date - b.date : sort === "map" ? a.map.localeCompare(b.map) || b.date - a.date : sort === "score" ? (Number(b.raw.noname_raw_score) || 0) - (Number(a.raw.noname_raw_score) || 0) || b.date - a.date : b.date - a.date);
    const pages = Math.max(1, Math.ceil(rows.length / size)); state.page = Math.min(state.page, pages - 1);
    const visible = rows.slice(state.page * size, (state.page + 1) * size);
    $("match-table").innerHTML = `<table><thead><tr><th>Match / UTC date</th><th>Map</th><th>Hampalyzer star</th><th>TFC gold</th><th>TFC silver</th><th>TFC bronze</th><th>NoName MVP</th><th>Agreement</th></tr></thead><tbody>${visible.map(r => {
      const raw = r.raw;
      const details = ["hampalyzer_status", "tfcstats_status", "noname_status", "noname_formula", "hampalyzer_error", "tfcstats_error", "noname_reason", "hampalyzer_note", "tfcstats_note", "hampalyzer_fetched_at", "tfcstats_fetched_at"].filter(k => raw[k]).map(k => `<p><strong>${escape(k.replaceAll("_", " "))}:</strong> ${escape(raw[k])}</p>`).join("");
      const ids = Object.entries(r.awards).filter(([, a]) => a.name || a.ids.length).map(([k, a]) => `<p>${escape(k === "h" ? "Hampalyzer" : k === "nn" ? "NoName" : k)}: ${escape(a.ids.join(" | ") || "identity unconfirmed")}</p>`).join("");
      const badge = r.pattern === "unanimous" ? "unanimous" : r.pattern === "unknown" ? "unknown" : r.pattern === "split" ? "split" : "disagree";
      return `<tr><td><a href="match.html?id=${encodeURIComponent(raw.match_id)}">${escape(raw.match_id)}</a><small>${escape(r.day)} ${r.date.toISOString().slice(11, 16)}</small><details class="mva-row-details"><summary>Sources &amp; details</summary>${sourceLink(raw.hampalyzer_url, "Hampalyzer")}${sourceLink(raw.tfcstats_url, "TFCStats")}${ids}${details}</details></td><td><button class="mva-text-button" type="button" data-map="${escape(r.map)}">${escape(r.map)}</button></td><td>${awardText(r.awards.h)}</td><td class="mva-gold">${awardText(r.awards.gold)}</td><td class="mva-silver">${awardText(r.awards.silver)}</td><td class="mva-bronze">${awardText(r.awards.bronze)}</td><td>${awardText(r.awards.nn)}${raw.noname_display_score && r.awards.nn.ids.length ? `<small>${escape(raw.noname_display_score)} / 100 · raw ${escape(raw.noname_raw_score)}</small>` : ""}</td><td><span class="mva-result ${badge}">${patternNames[r.pattern]}</span></td></tr>`;
    }).join("") || '<tr><td colspan="8" class="mva-empty-row">No matches fit these filters. Try Reset filters.</td></tr>'}</tbody></table>`;
    $("page-label").textContent = rows.length ? `${state.page * size + 1}–${Math.min((state.page + 1) * size, rows.length)} of ${number(rows.length)}` : "0 matches";
    $("prev").disabled = state.page === 0; $("next").disabled = state.page >= pages - 1;
  }
  function renderCoverage() {
    const rows = state.filtered;
    $("coverage-data").innerHTML = `<div class="mva-coverage-grid">${[["hampalyzer", "Hampalyzer", "h"], ["tfcstats", "TFCStats gold", "gold"], ["noname", "NoName", "nn"]].map(([prefix, title, key]) => {
      const statuses = new Map(); rows.forEach(r => { const s = r.raw[`${prefix}_status`] || "not recorded"; statuses.set(s, (statuses.get(s) || 0) + 1); });
      return `<div class="mva-coverage-source"><strong>${title}</strong><p><b>${number(rows.filter(r => r.awards[key].complete).length)} / ${number(rows.length)}</b> complete winner identities</p>${[...statuses].sort(([a], [b]) => a.localeCompare(b)).map(([s, n]) => `<p>${escape(s)}: <b>${number(n)}</b></p>`).join("") || '<p>No matches selected.</p>'}</div>`;
    }).join("")}</div>`;
  }

  function download(text, type, filename) {
    const url = URL.createObjectURL(new Blob([text], { type }));
    const a = document.createElement("a"); a.href = url; a.download = filename; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  function csvCell(value) {
    let text = String(value ?? "");
    if (/^[\s]*[=+@-]/.test(text) && !/^-?\d+(\.\d+)?$/.test(text)) text = `'${text}`;
    return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
  }
  $("export").addEventListener("click", () => {
    const pairs = { ht: "hampalyzer_equals_tfcstats_gold", hn: "hampalyzer_equals_noname", tn: "tfcstats_gold_equals_noname" };
    const headers = [...new Set([...state.headers, ...Object.values(pairs)])];
    const lines = [headers.map(csvCell).join(","), ...state.filtered.map(r => { const raw = { ...r.raw }; Object.entries(pairs).forEach(([k, column]) => { raw[column] = r.pairs[k] === null ? "unknown" : r.pairs[k] ? "yes" : "no"; }); return headers.map(h => csvCell(raw[h])).join(","); })];
    download("\uFEFF" + lines.join("\r\n") + "\r\n", "text/csv;charset=utf-8", "mvp-comparison-filtered.csv");
  });
  $("summary-export").addEventListener("click", () => {
    const rows = state.filtered;
    const summary = { generated_at: new Date().toISOString(), dataset: state.label, filters: filterValues(), method: "Exact Steam ID agreement; unresolved identities excluded from each denominator", matches: rows.length, all_three: { agree: rows.filter(r => r.pattern === "unanimous").length, comparable: rows.filter(r => r.common).length }, pairs: Object.fromEntries(Object.keys(PAIRS).map(k => [k, { label: PAIRS[k].label, ...metric(rows, k) }])), maps: mapRows(rows), players: playerRows(rows).map(p => ({ ...p, aliases: [...p.aliases] })), podium: Object.fromEntries(["gold", "silver", "bronze", "off", "unknown"].map(k => [k, rows.filter(r => r.podium === k).length])), import_note: state.importNote };
    download(JSON.stringify(summary, null, 2) + "\n", "application/json", "mvp-analytics.json");
  });

  $("file").addEventListener("change", event => importFiles(event.target.files));
  $("published").addEventListener("click", () => published());
  let filterTimer;
  $("filters").addEventListener("input", () => { clearTimeout(filterTimer); filterTimer = setTimeout(update, 160); });
  $("filters").addEventListener("submit", event => { event.preventDefault(); clearTimeout(filterTimer); update(); });
  $("filters").addEventListener("reset", () => { clearTimeout(filterTimer); setTimeout(update, 0); });
  $("period").addEventListener("change", renderTrend);
  $("map-pair").addEventListener("change", renderMaps);
  $("min-games").addEventListener("input", renderMaps);
  $("player-sort").addEventListener("change", renderPlayers);
  $("player-more").addEventListener("click", () => { state.allPlayers = true; renderPlayers(); });
  $("match-sort").addEventListener("change", () => { state.page = 0; renderMatches(); });
  $("page-size").addEventListener("change", () => { state.page = 0; renderMatches(); });
  $("prev").addEventListener("click", () => { state.page--; renderMatches(); });
  $("next").addEventListener("click", () => { state.page++; renderMatches(); });
  $("workspace").addEventListener("click", event => {
    const map = event.target.closest("[data-map]"), player = event.target.closest("[data-player]");
    if (map) { $("map").value = map.dataset.map; update(); $("filters").scrollIntoView({ block: "start", behavior: "instant" }); }
    if (player) { $("player").value = player.dataset.player; update(); $("filters").scrollIntoView({ block: "start", behavior: "instant" }); }
  });
  document.addEventListener("dragover", event => { if ([...event.dataTransfer.types].includes("Files")) { event.preventDefault(); document.body.classList.add("is-dragging"); } });
  document.addEventListener("dragleave", event => { if (!event.relatedTarget) document.body.classList.remove("is-dragging"); });
  document.addEventListener("drop", event => { event.preventDefault(); document.body.classList.remove("is-dragging"); if (event.dataTransfer.files.length) importFiles(event.dataTransfer.files); });
  $("example").addEventListener("click", () => {
    state.generation++;
    const raw = {
      match_id: "ETPPTF", played_utc: "2026-12-01T02:39:03.000Z", map_name: "fry_baked_lg", hampalyzer_mvp: "cole", hampalyzer_steam_ids: "STEAM_0:0:426568628",
      tfcstats_gold: "cole", tfcstats_gold_steam_id: "STEAM_0:0:426568628", tfcstats_silver: "-FOOC- MightyMouse", tfcstats_silver_steam_id: "STEAM_0:0:84622", tfcstats_bronze: "Emilio!.ar", tfcstats_bronze_steam_id: "STEAM_0:1:160553225",
      noname_mvp: "MightyMouse", noname_steam_id: "STEAM_0:0:84622", noname_raw_score: "193.1", noname_display_score: "71.7", noname_formula: "nn-mvp-v2", hampalyzer_status: "ok", tfcstats_status: "ok", noname_status: "available",
      hampalyzer_url: "https://app.hampalyzer.com/parsedlogs/fun-2026-Nov-30-21-42/", tfcstats_url: "https://www.tfcstats.com/pickup/fun-stuff-east-fry-baked-lg-nov-30-2026"
    };
    install([{ rows: [normalize(raw, new Date(raw.played_utc))], headers: Object.keys(raw), skipped: 0 }], "Supplied example · 1 match (not the full dataset)");
  });
  published(true);
})();
