// =============================================
// NoName TFC Pickups main.js
// Path: /assets/js/main.js
// =============================================

(() => {
  const storageKey = "nn-effects-disabled";
  const root = document.documentElement;

  let effectsDisabled = false;
  try {
    effectsDisabled = localStorage.getItem(storageKey) === "true";
  } catch {}

  const applyPreference = disabled => {
    effectsDisabled = disabled;
    root.classList.toggle("effects-off", disabled);
    document.querySelectorAll(".site-effects-toggle").forEach(button => {
      button.setAttribute("aria-pressed", String(disabled));
      button.setAttribute("aria-label", disabled ? "Turn site glow and motion on" : "Turn site glow and motion off");
      button.title = disabled ? "Turn glow and motion on" : "Turn glow and motion off";
    });
  };

  applyPreference(effectsDisabled);

  document.querySelectorAll(".nn-logo").forEach(logo => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "site-effects-toggle";
    button.innerHTML = '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M10 2.2 11.6 7l4.8 1.5-4.8 1.6-1.6 4.7-1.5-4.7-4.8-1.6L8.5 7 10 2.2Z"/><path class="effects-off-mark" d="m4 16 12-12"/></svg>';
    button.addEventListener("click", () => {
      const next = !effectsDisabled;
      applyPreference(next);
      try {
        localStorage.setItem(storageKey, String(next));
      } catch {}
    });

    const brand = document.createElement("div");
    brand.className = "site-brand-control";
    logo.parentNode.insertBefore(brand, logo);
    brand.append(logo, button);
  });

  applyPreference(effectsDisabled);

  window.addEventListener("storage", event => {
    if (event.key === storageKey) applyPreference(event.newValue === "true");
  });
})();

document.querySelectorAll(".site-nav .nav-more").forEach(menu => {
  document.addEventListener("pointerdown", event => {
    if (!menu.contains(event.target)) menu.open = false;
  });
  menu.addEventListener("keydown", event => {
    if (event.key === "Escape" && menu.open) {
      event.preventDefault();
      menu.open = false;
      menu.querySelector("summary").focus();
    }
  });
  // Safari can blur the summary without focusing a clicked link. Closing on
  // focusout would hide that link before its click can finish.
  document.addEventListener("focusin", event => {
    if (!menu.contains(event.target)) menu.open = false;
  });
  menu.addEventListener("click", event => {
    if (event.target.closest("a")) menu.open = false;
  });
});

async function fetchJSON(url) {
  try {
    const report = /^\/api\/(?:analytics|stats\/defense-ratings)(?:\?|$)/.test(url);
    for (let attempt = 0; attempt < 4; attempt++) {
      const res = await fetch(url, { cache: "no-store" });
      if (res.ok) {
        const payload = await res.json();
        if (report) payload._report = reportMeta(res, url);
        return payload;
      }
      if (report && res.status === 503 && attempt < 3) {
        const payload = await res.json();
        if (["analytics_warming", "defense_ratings_warming"].includes(payload.error)) {
          const seconds = Math.min(120, Math.max(5, Number(res.headers.get("Retry-After")) || 60));
          await new Promise(resolve => setTimeout(resolve, seconds * 1000));
          continue;
        }
      }
      throw new Error(`HTTP ${res.status}`);
    }
  } catch (e) {
    console.error(`Failed: ${url}`, e);
    return { ok: false, data: [] };
  }
}

function watchReport(url, reload, initial, onStatus = () => {}) {
  let etag = initial?._report?.etag, busy = false, stopped = false, timer;
  const schedule = () => { clearTimeout(timer); if (!stopped) timer = setTimeout(check, 15000); };
  async function check() {
    if (busy || stopped) return;
    busy = true;
    try {
      if (document.hidden) return;
      const response = await fetch(url, { method: "HEAD", cache: "no-store" });
      if (!response.ok) throw new Error("Report check unavailable");
      const status = reportMeta(response, url);
      onStatus(status);
      if (!etag || status.etag !== etag) {
        const payload = await reload();
        if (payload?._report?.etag) etag = payload._report.etag;
      }
    } catch { onStatus({ cache: "ERROR" }); }
    finally { busy = false; schedule(); }
  }
  document.addEventListener("visibilitychange", check);
  window.addEventListener("focus", check);
  schedule();
  return () => {
    stopped = true; clearTimeout(timer);
    document.removeEventListener("visibilitychange", check);
    window.removeEventListener("focus", check);
  };
}

function reportMeta(response, url) {
  const prefix = url.startsWith("/api/analytics") ? "Analytics" : "Defense";
  const header = name => response.headers?.get?.(name);
  return { etag: header("ETag"), cache: header(`X-${prefix}-Cache`),
    refresh: header(`X-${prefix}-Refresh`),
    validatedAt: Number(header(`X-${prefix}-Validated-At`)) || null };
}

function escapeHtml(str) {
  return String(str ?? "").replace(/[&<>"']/g, m => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  }[m]));
}

function escapeAttr(value) {
  return escapeHtml(
    String(value ?? "").replace(/[\r\n]/g, "")
  );
}

function renderLastTenMarker(result, isMvp = false) {
  const value = ["W", "L", "T"].includes(String(result || "").toUpperCase()) ? String(result).toUpperCase() : "?";
  const label = { W: "Win", L: "Loss", T: "Tie", "?": "Unknown" }[value] + (isMvp ? " and MVP" : "");
  const mvpFace = isMvp && (value === "L" || value === "T");
  const mvpClass = isMvp && value !== "?" ? ` last10-mvp-${value.toLowerCase()}` : "";
  const mouth = value === "L" ? "M5.5 13c.8-1.7 2-2.5 3.5-2.5s2.7.8 3.5 2.5" : "M5.8 12h6.4";
  const face = mvpFace
    ? `<svg viewBox="0 0 18 18" aria-hidden="true" focusable="false"><circle cx="9" cy="9" r="8"/><path class="face-eyes" d="M6.2 7h.01M11.8 7h.01"/><path class="face-mouth" d="${mouth}"/></svg>`
    : "";
  return `<i class="last10-${value === "?" ? "unknown" : value.toLowerCase()}${mvpClass}${mvpFace ? " last10-mvp-face" : ""}" role="img" aria-label="${escapeAttr(label)}" title="${escapeAttr(label)}">${face}</i>`;
}

function avatarInitial(name) {
  return String(name || "?").trim().charAt(0).toUpperCase() || "?";
}

function avatarHtml(name, avatarUrl, sizeClass = "nn-avatar-sm") {
  const fallback = `<span class="nn-avatar-fallback">${escapeHtml(avatarInitial(name))}</span>`;
  const image = avatarUrl
    ? `<img src="${escapeHtml(avatarUrl)}" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="this.remove()">`
    : "";
  return `<span class="nn-avatar ${sizeClass}" aria-hidden="true">${fallback}${image}</span>`;
}

function formatDate(ts) {
  if (!ts) return "—";
  return new Date(Number(ts) * 1000).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit"
  });
}

function calcWinPct(record) {
  const [w, l, t] = String(record || "0-0-0").split("-").map(n => Number(n) || 0);
  const decided = w + l;
  return decided ? `${Math.round((w / decided) * 100)}%` : "0%";
}

function winnerRowClass(winner) {
  const w = String(winner || "").toUpperCase();
  if (w === "BLUE") return "winner-blue";
  if (w === "RED") return "winner-red";
  if (w === "TIE") return "winner-tie";
  return "";
}

function formatSeconds(sec) {
  const s = Math.max(0, Number(sec || 0));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = s % 60;

  if (h) return `${h}h ${m}m ${r}s`;
  if (m) return `${m}m ${r}s`;
  return `${r}s`;
}

function normName(value) {
  return String(value || "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
}

const WEAPON_NAMES = {
  "weapon-1": "Grenade",
  "weapon-2": "Nailgren",
  "weapon-3": "MIRV",
  "weapon-4": "EMP",
  "weapon-5": "Super Nailgun",
  "weapon-6": "Nails",
  "weapon-7": "Crowbar",
  "weapon-8": "Spanner",
  "weapon-9": "Medkit",
  "weapon-10": "Single Shotgun",
  "weapon-11": "Super Shotgun",
  "weapon-12": "Rocket Launcher",
  "weapon-13": "Assault Cannon",
  "weapon-14": "Railgun",
  "weapon-15": "Sentry Gun",
  "weapon-16": "Dispenser",
  "weapon-18": "Yellow Gren Launcher",
  "weapon-19": "Blue Gren Launcher",
  "weapon-20": "DetPack",
  "weapon-21": "Flamethrower",
  "weapon-22": "Napalm Grenade",
  "weapon-24": "Hallucination Grenade",
  "weapon-25": "Knife",
  "weapon-26": "Headshot Sniper Rifle",
  "weapon-27": "Sniper Rifle",
  "weapon-28": "Auto Sniper Rifle",
  "weapon-29": "Infection"
};

function weaponName(id) {
  return WEAPON_NAMES[id] || id;
}

// Classic pages don't have Vite's image glob. Keep the latest available beta per map here.
const betaPreviews = new Map([
  ["2trof", 4], ["breakout_ost", 2], ["brutalist", 8], ["castra", 6],
  ["demolish2", 6], ["foundry", 3], ["hammer2", 6], ["massive2", 9],
  ["mm_chateau", 6], ["mm_crossfaded2", 9], ["nexus", 4], ["stormz3", 5],
  ["toasted", 16], ["turbo", 10], ["welldown", 7]
]);

function mapImageSources(mapName, options = {}) {
  const encoded = encodeURIComponent(String(mapName || "").trim());
  const localBase = options.localBase || "assets/images/maps";
  const remoteBase = options.remoteBase || "https://tfcmaps.net/images/maps/source";
  const name = encoded.toLowerCase();
  const base = name.replace(/_b\d+[a-z0-9_-]*$/, "");
  const candidates = new Set([encoded]);
  if (base !== name) {
    candidates.add(name);
    if (betaPreviews.has(base)) candidates.add(base + "_b" + betaPreviews.get(base));
    candidates.add(base);
  }

  return [
    ...Array.from(candidates, candidate => `${localBase}/${candidate}.webp`),
    `${localBase}/${encoded}.jpg`,
    `${remoteBase}/${encoded}.jpg`
  ];
}

function setMapImageFromName(el, mapName, options = {}) {
  const img = typeof el === "string" ? document.querySelector(el) : el;
  if (!img) return null;

  const clean = String(mapName || "").trim();
  const container = options.container
    || (options.containerSelector ? img.closest(options.containerSelector) : img.parentElement);
  const noImageClass = options.noImageClass || "no-image";
  const requestKey = encodeURIComponent(clean);

  if (!clean) {
    delete img.dataset.currentMap;
    container?.classList.add(noImageClass);
    return null;
  }

  if (img.dataset.currentMap === requestKey) return clean;

  img.dataset.currentMap = requestKey;
  img.alt = options.alt || `${clean} map preview`;
  container?.classList.remove(noImageClass);

  const sources = mapImageSources(clean, options);
  if (options.fallbackSrc) sources.push(options.fallbackSrc);
  let sourceIndex = 0;

  img.onerror = () => {
    if (img.dataset.currentMap !== requestKey) return;
    sourceIndex += 1;

    if (sourceIndex < sources.length) {
      img.src = sources[sourceIndex];
      return;
    }

    container?.classList.add(noImageClass);
    options.onError?.(clean);
  };

  img.onload = () => {
    if (img.dataset.currentMap !== requestKey) return;
    container?.classList.remove(noImageClass);
    options.onLoad?.(clean, img.src);
  };

  img.src = sources[sourceIndex];
  return clean;
}

// Decorative cards only. Specific-map UI must use setMapImageFromName.
function applyRandomMapBackground(el, options = {}) {
  const target = typeof el === "string" ? document.querySelector(el) : el;
  if (!target) return null;

  const playedMaps = options.playedMaps || window.nnPlayedMaps || [];
  const mapNames = playedMaps
    .map(map => typeof map === "string" ? map : map?.map_name || map?.map || map?.name)
    .map(map => String(map || "").trim())
    .filter(Boolean);

  if (!mapNames.length) {
    target.classList.add(options.noImageClass || "no-image");
    return null;
  }

  const random = typeof options.random === "function" ? options.random : Math.random;
  const randomIndex = Math.min(mapNames.length - 1, Math.floor(random() * mapNames.length));
  const mapName = mapNames[Math.max(0, randomIndex)];
  const loader = new Image();

  setMapImageFromName(loader, mapName, {
    ...options,
    container: target,
    alt: "",
    onLoad: (_loadedMap, src) => {
      target.style.removeProperty("background-image");
      target.style.setProperty("--nn-map-bg-image", `url("${src}")`);
      target.dataset.backgroundMap = mapName;
      options.onLoad?.(mapName, src);
    }
  });

  return mapName;
}

async function initRandomPageHero() {
  const heroPages = [
    "matches-page",
    "leaderboard-page",
    "analytics-page",
    "speedruns-page",
    "kicked-page",
    "compare-page",
    "live2-page",
    "live-page",
    "player-v3-page",
    "map-v2-page",
    "map-page"
  ];
  if (!heroPages.some(className => document.body.classList.contains(className))) return;

  try {
    const res = await fetch("assets/images/headers/manifest.json", { cache: "no-store" });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const files = await res.json();
    const headers = Array.isArray(files)
      ? files.map(file => String(file || "").trim()).filter(file => file && !/[\\/]/.test(file))
      : [];
    if (!headers.length) return;

    const picked = headers[Math.floor(Math.random() * headers.length)];
    const cacheKey = Date.now().toString(36);
    const heroImageUrl = `url("/assets/images/headers/${picked}?v=${cacheKey}")`;
      document.documentElement.style.setProperty("--page-hero-image", heroImageUrl);
      document.body.style.setProperty("--page-hero-image", heroImageUrl);
  } catch {
    // Keep the CSS fallback header if the manifest is unavailable.
  }
}

window.nnHelpers = {
  ...(window.nnHelpers || {}),
  fetchJSON,
  watchReport,
  escapeHtml,
  escapeAttr,
  supporterBadge,
  loadSupporters,
  formatDate,
  winnerRowClass,
  formatSeconds,
  normName,
  WEAPON_NAMES,
  weaponName,
  avatarHtml,
  setMapImageFromName,
  applyRandomMapBackground,
  initRandomPageHero
};
window.setMapImageFromName = setMapImageFromName;
window.applyRandomMapBackground = applyRandomMapBackground;

// ==================== GLOBAL SEARCH ====================
function initGlobalSearch() {
  const input = document.getElementById("global-search");
  if (!input) return;

  let matches = [];
  let activeIndex = -1;
  let searchTimer = null;
  let searchController = null;

  const wrap = document.createElement("div");
  wrap.className = "search-wrap";
  input.parentNode.insertBefore(wrap, input);
  wrap.appendChild(input);

  const dropdown = document.createElement("div");
  dropdown.id = "search-dropdown";
  wrap.appendChild(dropdown);

  async function searchPlayers(query) {
    searchController?.abort();
    searchController = new AbortController();
    try {
      const res = await fetch(
        `/api/players/search?q=${encodeURIComponent(query)}&limit=8`,
        { cache: "no-store", signal: searchController.signal }
      );
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const j = await res.json();
        return (j.data || []).map(r=>({
        id:String(r.id||r.player_id),
        name:String(r.player||r.name||r.display_name||r.id),
        elo:r.elo??null,
        hidden:!!r.hidden,
        record:r.record||`${r.wins||0}-${r.losses||0}-${r.ties||0}`,
        win_pct:r.win_pct??r.winPct??null,
        avatar:r.avatarmedium||r.avatar||null,
        profileurl:r.profileurl||null
      }));
    } catch (error) {
      if (error.name !== "AbortError") console.error("Player search failed", error);
      return [];
    }
  }

  function goToPlayer(p) {
    if (!p) return;
    window.location.href = `player.html?id=${encodeURIComponent(p.id)}`;
  }

  function renderDropdown() {
    if (!matches.length) {
      dropdown.innerHTML = `<div class="search-empty">No players found</div>`;
      dropdown.classList.add("show");
      activeIndex = -1;
      return;
    }

    dropdown.innerHTML = matches.map((p,i)=>{
    return `
    <div class="search-result ${i===activeIndex?"active":""}" data-id="${escapeHtml(p.id)}">
    <div class="search-result-player">
      ${avatarHtml(p.name,p.avatar)}
      <div>
        <strong>${escapeHtml(p.name)}${supporterBadge(p.id)}</strong>
        <small>
        ${p.hidden
        ? "Elo Hidden"
        : (p.record || "0-0-0")
        }
        </small>
      </div>
    </div>
    <span>${p.elo??"—"}</span>
    </div>
    `;
    }).join("");

    dropdown.classList.add("show");

    dropdown.querySelectorAll(".search-result").forEach((el, i) => {
      el.addEventListener("mousedown", e => {
        e.preventDefault();
        goToPlayer(matches[i]);
      });
    });
  }

  async function runSearch() {
    const q = input.value.trim();
    if (!q) {
      matches = [];
      dropdown.classList.remove("show");
      dropdown.innerHTML = "";
      activeIndex = -1;
      return;
    }
    matches = await searchPlayers(q);
    activeIndex = -1;
    renderDropdown();
  }

  input.addEventListener("focus", () => {
    if (input.value.trim()) runSearch();
  });

  input.addEventListener("input", () => {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(runSearch, 180);
  });

  input.addEventListener("keydown", e => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      activeIndex = Math.min(activeIndex + 1, matches.length - 1);
      renderDropdown();
    }

    if (e.key === "ArrowUp") {
      e.preventDefault();
      activeIndex = Math.max(activeIndex - 1, 0);
      renderDropdown();
    }

    if (e.key === "Enter") {
      e.preventDefault();

      const selected = matches[activeIndex] || matches[0];
      if (selected) goToPlayer(selected);
      else if (input.value.trim()) {
        window.location.href = `player.html?id=${encodeURIComponent(input.value.trim())}`;
      }
    }

    if (e.key === "Escape") {
      dropdown.classList.remove("show");
    }
  });

  document.addEventListener("click", e => {
    if (!wrap.contains(e.target)) {
      dropdown.classList.remove("show");
    }
  });
}

//supporters
let SUPPORTERS = new Set();
let supportersPromise = null;

async function loadSupporters(){
  if(supportersPromise)return supportersPromise;
  supportersPromise=(async()=>{
    try{
      const res = await fetch("/api/supporters");
      const json = await res.json();
      SUPPORTERS = new Set((json.supporters || []).map(String));
    }catch{
      SUPPORTERS = new Set();
    }
  })();
  return supportersPromise;
}

function supporterBadge(id){
  return SUPPORTERS.has(String(id))
    ? '<span class="supporter-badge supporter-inline" title="Server Supporter">💎</span>'
    : "";
}

// ==================== LEADERBOARD PAGE ====================
async function loadLeaderboard() {
  const body = document.getElementById("leaderboard-body");
  if (!body) return;

  const filter = document.getElementById("leaderboard-filter");
  const visibleCount = document.getElementById("leaderboard-visible-count");
  const podium = document.getElementById("leaderboard-podium");
  const highlights = document.getElementById("leaderboard-highlights");
	const MIN_GAMES = 10;

	const j = await fetchJSON(`/api/leaderboard?limit=2000&days=0`);
	const ranked = (j.data || [])
	  .filter(row => !row.hidden && row.elo != null)
	  .map(row => ({
		...row,
		games: Number(row.games || 0)
	  }))
	  .filter(row => row.games >= MIN_GAMES)
	  .sort((a, b) => Number(b.elo) - Number(a.elo))
	  .map((row, index) => ({
		...row,
		rank: index + 1,
    winPct: row.is_active ? calcWinPct(row.record) : "Inactive"
	  }));

  const winPctNumber = row => Number(String(row.winPct || "0").replace("%", "")) || 0;
  const playerCardLink = row => `player.html?id=${encodeURIComponent(row.id)}`;

  function renderEloTrend(row) {
    const delta = Number(row.elo_delta_recent || 0);
    const values = Array.isArray(row.elo_trend) ? row.elo_trend.map(Number).filter(Number.isFinite) : [];
    const cls = delta > 0 ? "trend-up" : delta < 0 ? "trend-down" : "trend-flat";
    const deltaText = delta > 0 ? `▲ +${delta}` : delta < 0 ? `▼ ${delta}` : "— 0";
    let path = "";

    if (values.length > 1) {
      const min = Math.min(...values);
      const max = Math.max(...values);
      const range = Math.max(1, max - min);
      path = values.map((value, index) => {
        const x = values.length === 1 ? 0 : (index / (values.length - 1)) * 72;
        const y = 26 - ((value - min) / range) * 22;
        return `${index ? "L" : "M"}${x.toFixed(1)} ${y.toFixed(1)}`;
      }).join(" ");
    }

    return `
      <span class="leaderboard-trend ${cls}">
        <span class="trend-delta">${escapeHtml(deltaText)}</span>
        <svg viewBox="0 0 72 30" aria-hidden="true" focusable="false">
          ${path ? `<path d="${path}"></path>` : `<path d="M0 15 L72 15"></path>`}
        </svg>
      </span>
    `;
  }

  function renderLastTen(row) {
    if (!row.is_active) return '<span class="leaderboard-inactive">Inactive</span>';
    const raw = Array.isArray(row.recent_form) ? row.recent_form.slice(-10).reverse()
      : Array.isArray(row.recent_results) ? row.recent_results.slice(-10).reverse() : [];
    const results = raw.filter(entry => ["W", "L", "T"].includes(entry?.result ?? entry));
    return `
      <span class="leaderboard-last10" aria-label="Last 10 results">
        ${results.map(entry => renderLastTenMarker(entry?.result ?? entry, !!entry?.is_mvp)).join("")}
      </span>
    `;
  }

  function renderPodium() {
    if (!podium) return;
    const top = ranked.slice(0, 3);
    podium.innerHTML = top.map((row, index) => {
      const place = index + 1;
      const orderClass = place === 1 ? "first" : place === 2 ? "second" : "third";
      return `
        <article class="leaderboard-podium-card ${orderClass}">
          <img class="podium-rank" src="assets/images/icons/webp/nn-rank-${place}.webp" alt="Rank ${place}" loading="lazy">
          <a href="${playerCardLink(row)}" class="podium-avatar-link">
            ${avatarHtml(row.player, row.avatarfull || row.avatarmedium || row.avatar, "nn-avatar-lg")}
          </a>
          <a class="podium-name" href="${playerCardLink(row)}">${escapeHtml(row.player)}${supporterBadge(row.id)}</a>
          <strong>${Number(row.elo)} Elo</strong>
          <div class="podium-stats">
            <span><b>${row.winPct}</b><small>Win Rate</small></span>
            <span><b>${row.games.toLocaleString()}</b><small>Games</small></span>
          </div>
        </article>
      `;
    }).join("") || `<div class="leaderboard-empty">No ranked players found.</div>`;
  }

  function renderHighlights() {
    if (!highlights) return;
    const activeRanked = ranked.filter(row => row.is_active);
    const bestWinRate = [...activeRanked].sort((a, b) => winPctNumber(b) - winPctNumber(a) || b.games - a.games)[0];
    const mostGames = [...ranked].sort((a, b) => b.games - a.games)[0];
    const highestElo = ranked[0];
    const strongestRecord = [...activeRanked].sort((a, b) => Number(b.wins || 0) - Number(a.wins || 0))[0];
    const rows = [
      ["Highest Elo", highestElo, highestElo ? `${Number(highestElo.elo)} Elo` : "—"],
      ["Best Win Rate", bestWinRate, bestWinRate?.winPct || "—"],
      ["Most Games", mostGames, mostGames ? `${mostGames.games.toLocaleString()} games` : "—"],
      ["Most Wins", strongestRecord, strongestRecord ? `${Number(strongestRecord.wins || 0).toLocaleString()} wins` : "—"]
    ];
    highlights.innerHTML = rows.map(([label, row, value]) => `
      <div class="leaderboard-highlight-row">
        <span>${escapeHtml(label)}</span>
        <div>
          ${row ? avatarHtml(row.player, row.avatarmedium || row.avatar) : ""}
          <a href="${row ? playerCardLink(row) : "#"}">${escapeHtml(row?.player || "—")}</a>
        </div>
        <strong>${escapeHtml(value)}</strong>
      </div>
    `).join("");
  }

  function render() {
    const query = filter?.value.trim().toLowerCase() || "";
    const rows = query
      ? ranked.filter(row =>
          String(row.player || "").toLowerCase().includes(query) ||
          String(row.id || "").toLowerCase().includes(query)
        )
      : ranked;

    body.innerHTML = rows.map(row => `
      <tr>
        <td class="leaderboard-rank">#${row.rank}</td>
        <td>
          <a class="leaderboard-player-link" href="player.html?id=${encodeURIComponent(row.id)}">
            ${avatarHtml(row.player,row.avatarmedium||row.avatar)}
            <span><b>${escapeHtml(row.player)}${supporterBadge(row.id)}</b></span>
          </a>
        </td>
        <td class="leaderboard-elo">${Number(row.elo)}</td>
        <td>${renderEloTrend(row)}</td>
        <td>${row.games.toLocaleString()}</td>
        <td>${row.is_active ? escapeHtml(row.winPct) : '<span class="leaderboard-inactive">Inactive</span>'}</td>
        <td>${renderLastTen(row)}</td>
        <td>${row.is_active ? escapeHtml(row.record || "0-0-0") : '<span class="leaderboard-inactive">Inactive</span>'}</td>
      </tr>
    `).join("") || `<tr><td colspan="8" class="leaderboard-empty">No ranked players found.</td></tr>`;

    if (visibleCount) {
      visibleCount.textContent = query
        ? `${rows.length} of ${ranked.length} ranked players`
        : `${ranked.length} ranked players`;
    }
  }

  const totalGames = Number(j.summary?.games_played || 0);
  document.getElementById("leaderboard-player-count").textContent =
    ranked.length.toLocaleString();
  document.getElementById("leaderboard-top-elo").textContent =
  ranked[0]
    ? Number(ranked[0].elo)
    : "—";
  document.getElementById("leaderboard-total-games").textContent =
    totalGames.toLocaleString();
  renderPodium();
  renderHighlights();
  filter?.addEventListener("input", render);
  render();
}

// ==================== GLOBAL QUEUE TOAST ====================
function initQueueToast(){
  if(document.getElementById("queue-toast"))return;

  const isLivePage=window.location.pathname.includes("live.html");

  const toast=document.createElement("a");
  toast.id="queue-toast";
  toast.href="live.html";
  toast.innerHTML=`
    <strong>🔥 Queue heating up</strong>
    <span id="queue-toast-text">5/8 players ready</span>
  `;

  document.body.appendChild(toast);

	function getActivePlayerIds(queue){
	  const ids=new Set();
	  (queue?.liveMatches||[]).forEach(live=>{
		[
		  live.blue,live.red,live.team1,live.team2,
		  live.blueTeam,live.redTeam,live.players,
		  live.rosters?.blue,live.rosters?.red
		].flat(Infinity).filter(Boolean).forEach(p=>{
		  if(p?.id)ids.add(String(p.id));
		  if(p?.discord_id)ids.add(String(p.discord_id));
		  if(p?.player_id)ids.add(String(p.player_id));
		});
	  });
	  return ids;
	}

  function renderQueueToast(queue,activeIds=new Set()){
    const players=(queue?.players||[]).filter(
      player=>!activeIds.has(String(player.id))
    );

    const count=players.length;
    const max=Number(queue?.max||8);

    const text=document.getElementById("queue-toast-text");
    if(text)text.textContent=`${count}/${max} players ready`;

    toast.classList.toggle("show",count>=5);
  }

  window.addEventListener("tfcbot:live-snapshot",event=>{
    const queue=event.detail?.queue||{};
    const activeIds=new Set(event.detail?.activePlayerIds||[]);
    renderQueueToast(queue,activeIds);
  });

  if(isLivePage)return;

  let pollTimer=null;
  let requestInFlight=false;

  async function checkQueue(){
    if(requestInFlight||document.hidden)return;

    requestInFlight=true;

    try{
      const queue=await fetchJSON("/api/queue");
      renderQueueToast(queue,getActivePlayerIds(queue));
    }finally{
      requestInFlight=false;
    }
  }

  function scheduleQueuePoll(){
    clearTimeout(pollTimer);

    pollTimer=setTimeout(async()=>{
      await checkQueue();
      scheduleQueuePoll();
    },5000);
  }

  document.addEventListener("visibilitychange",()=>{
    if(!document.hidden)checkQueue();
  });

  checkQueue();
  scheduleQueuePoll();
}
// ==================== COMPARE PAGE ====================
async function loadCompare() {
  const p1Input = document.getElementById("compare-player-1");
  const p2Input = document.getElementById("compare-player-2");
  const runBtn = document.getElementById("compare-run");
  const swapBtn = document.getElementById("compare-swap");
  const resetBtn = document.getElementById("compare-reset");
  if (!p1Input || !p2Input || !runBtn) return;

  let selectedP1 = null;
  let selectedP2 = null;
  const p1SelectedEl = document.getElementById("compare-player-1-selected");
  const p2SelectedEl = document.getElementById("compare-player-2-selected");
  const emptyEl = document.getElementById("compare-empty");
  const resultsEl = document.getElementById("compare-results");
  const statusEl = document.getElementById("compare-status");

  async function searchPlayers(query, limit = 12) {
    const q = String(query || "").trim();
    if (!q) return [];
    const j = await fetchJSON(
      `/api/players/search?q=${encodeURIComponent(q)}&limit=${limit}`
    );
    return (j.data || []).map(r => ({
      id: String(r.id || r.player_id),
      name: String(r.player || r.name || r.display_name || r.id)
    }));
  }

  function setupBox(input, resultsEl, selectedEl, onSelect) {
    let searchTimer = null;
    let requestNumber = 0;
    let currentMatches = [];

    async function render() {
      const q = input.value.trim();
      if (!q) {
        currentMatches = [];
        resultsEl.classList.remove("show");
        resultsEl.innerHTML = "";
        return;
      }

      const thisRequest = ++requestNumber;
      const matches = await searchPlayers(q);
      if (thisRequest !== requestNumber) return;
      currentMatches = matches;
      resultsEl.innerHTML = currentMatches.map(p => `
        <div class="compare-result-item" data-id="${escapeHtml(p.id)}" data-name="${escapeHtml(p.name)}">
          ${escapeHtml(p.name)}${supporterBadge(p.id)}
        </div>
      `).join("") || `<div class="compare-result-item">No players found</div>`;

      resultsEl.classList.add("show");
    }

    function choose(player) {
      input.value = player.name;
      selectedEl.innerHTML = `Selected: ${escapeHtml(player.name)}${supporterBadge(player.id)}`;
      resultsEl.classList.remove("show");
      onSelect(player);
    }

    input.addEventListener("focus", () => {
      if (input.value.trim()) render();
    });

    input.addEventListener("input", () => {
      onSelect(null);
      selectedEl.innerHTML = "No player selected";
      clearTimeout(searchTimer);
      searchTimer = setTimeout(render, 180);
    });

    input.addEventListener("keydown", async e => {
      if (e.key !== "Enter") return;
      e.preventDefault();

      const q = input.value.trim().toLowerCase();
      const players = currentMatches.length
        ? currentMatches
        : await searchPlayers(q);
      const match =
        players.find(p => p.name.toLowerCase() === q) ||
        players.find(p => p.id === q) ||
        players.find(p => p.name.toLowerCase().includes(q));

      if (match) {
        choose(match);
        if (p1Input.value.trim() && p2Input.value.trim()) await runCompare();
      }
    });

    resultsEl.addEventListener("mousedown", e => {
      const item = e.target.closest(".compare-result-item");
      if (!item || !item.dataset.id) return;

      choose({
        id: item.dataset.id,
        name: item.dataset.name
      });
    });

    document.addEventListener("click", e => {
      if (!input.contains(e.target) && !resultsEl.contains(e.target)) {
        resultsEl.classList.remove("show");
      }
    });
  }

  setupBox(
    p1Input,
    document.getElementById("compare-player-1-results"),
    p1SelectedEl,
    p => selectedP1 = p
  );

  setupBox(
    p2Input,
    document.getElementById("compare-player-2-results"),
    p2SelectedEl,
    p => selectedP2 = p
  );

  async function resolveTyped(input, selected) {
    if (selected) return selected;

    const q = input.value.trim().toLowerCase();
    if (!q) return null;

    const players = await searchPlayers(q);
    return players.find(p => p.name.toLowerCase() === q) ||
           players.find(p => p.id === q) ||
           players.find(p => p.name.toLowerCase().includes(q)) ||
           null;
  }

  async function runCompare() {
    runBtn.disabled = true;
    const p1 = await resolveTyped(p1Input, selectedP1);
    const p2 = await resolveTyped(p2Input, selectedP2);

    if (!p1 || !p2) {
      emptyEl.textContent = "Pick two valid players first.";
      emptyEl.classList.remove("hidden");
      resultsEl.classList.add("hidden");
      statusEl.textContent = "Pick two players";
      runBtn.disabled = false;
      return;
    }

    if (p1.id === p2.id) {
      emptyEl.textContent = "Pick two different players.";
      emptyEl.classList.remove("hidden");
      resultsEl.classList.add("hidden");
      statusEl.textContent = "Choose a rival";
      runBtn.disabled = false;
      return;
    }

    selectedP1 = p1;
    selectedP2 = p2;
    p1Input.value = p1.name;
    p2Input.value = p2.name;
    p1SelectedEl.innerHTML = `Selected: ${escapeHtml(p1.name)}${supporterBadge(p1.id)}`;
    p2SelectedEl.innerHTML = `Selected: ${escapeHtml(p2.name)}${supporterBadge(p2.id)}`;

    window.history.replaceState(null, "", `compare.html?p1=${encodeURIComponent(p1.id)}&p2=${encodeURIComponent(p2.id)}`);

    emptyEl.textContent = "Loading comparison...";
    emptyEl.classList.remove("hidden");
    resultsEl.classList.add("hidden");
    statusEl.textContent = "Loading rivalry";

    try {
      const j = await fetchJSON(`/api/compare?p1=${encodeURIComponent(p1.id)}&p2=${encodeURIComponent(p2.id)}`);

      if (!j.ok || !j.data) {
        emptyEl.textContent = j.error || "Comparison failed.";
        statusEl.textContent = "Comparison unavailable";
        return;
      }

      renderCompare(j.data);
      statusEl.textContent = "Rivalry loaded";
    } catch (error) {
      emptyEl.textContent = "Comparison failed.";
      statusEl.textContent = "Comparison unavailable";
      console.error("[compare]", error);
    } finally {
      runBtn.disabled = false;
    }
  }

  runBtn.addEventListener("click", runCompare);
  swapBtn?.addEventListener("click", async () => {
    const oldP1 = selectedP1;
    const oldP2 = selectedP2;
    const oldP1Value = p1Input.value;
    selectedP1 = oldP2;
    selectedP2 = oldP1;
    p1Input.value = p2Input.value;
    p2Input.value = oldP1Value;
    p1SelectedEl.innerHTML = selectedP1
      ? `Selected: ${escapeHtml(selectedP1.name)}${supporterBadge(selectedP1.id)}`
      : "No player selected";
    p2SelectedEl.innerHTML = selectedP2
      ? `Selected: ${escapeHtml(selectedP2.name)}${supporterBadge(selectedP2.id)}`
      : "No player selected";
    if (selectedP1 && selectedP2) await runCompare();
  });

  resetBtn?.addEventListener("click", () => {
    selectedP1 = null;
    selectedP2 = null;
    p1Input.value = "";
    p2Input.value = "";
    p1SelectedEl.textContent = "No player selected";
    p2SelectedEl.textContent = "No player selected";
    document.getElementById("compare-player-1-results").classList.remove("show");
    document.getElementById("compare-player-2-results").classList.remove("show");
    resultsEl.classList.add("hidden");
    emptyEl.textContent = "Pick two players to load teammate and opponent stats.";
    emptyEl.classList.remove("hidden");
    statusEl.textContent = "Pick two players";
    window.history.replaceState(null, "", "compare.html");
    p1Input.focus();
  });

  const params = new URLSearchParams(window.location.search);
  const urlP1 = params.get("p1");
  const urlP2 = params.get("p2");

  if (urlP1 && urlP2) {
    const [p1Matches, p2Matches] = await Promise.all([
      searchPlayers(urlP1),
      searchPlayers(urlP2)
    ]);

    selectedP1 = p1Matches.find(p => p.id === urlP1) || null;
    selectedP2 = p2Matches.find(p => p.id === urlP2) || null;

    p1Input.value = selectedP1?.name || urlP1;
    p2Input.value = selectedP2?.name || urlP2;

    p1SelectedEl.innerHTML = selectedP1
      ? `Selected: ${escapeHtml(selectedP1.name)}${supporterBadge(selectedP1.id)}`
      : "No valid player selected";
    p2SelectedEl.innerHTML = selectedP2
      ? `Selected: ${escapeHtml(selectedP2.name)}${supporterBadge(selectedP2.id)}`
      : "No valid player selected";
    await runCompare();
  }
}

function renderCompare(data) {
  const p1 = data.players?.p1 || {};
  const p2 = data.players?.p2 || {};
  const teammate = data.stats?.teammate || {};
  const opponent = data.stats?.opponent || {};
  const matches = data.matches || [];

  document.getElementById("compare-empty").classList.add("hidden");
  document.getElementById("compare-results").classList.remove("hidden");

  document.getElementById("compare-name-1").innerHTML =
    `${escapeHtml(p1.name || "Player One")}${supporterBadge(p1.id)}`;

  document.getElementById("compare-name-2").innerHTML =
    `${escapeHtml(p2.name || "Player Two")}${supporterBadge(p2.id)}`;

  document.getElementById("compare-elo-1").textContent = p1.hidden ? "Elo Hidden" : `${p1.elo ?? "—"} Elo`;
  document.getElementById("compare-elo-2").textContent = p2.hidden ? "Elo Hidden" : `${p2.elo ?? "—"} Elo`;
  document.getElementById("compare-profile-1").href = `player.html?id=${encodeURIComponent(p1.id || "")}`;
  document.getElementById("compare-profile-2").href = `player.html?id=${encodeURIComponent(p2.id || "")}`;

  document.getElementById("compare-together-gp").textContent = teammate.gp ?? 0;
  document.getElementById("compare-together-record").textContent =
    `${teammate.w || 0}-${teammate.l || 0}-${teammate.t || 0} · ${teammate.win_pct || 0}% win rate`;
  document.getElementById("compare-together-win-pct").textContent = `${teammate.win_pct || 0}%`;

  document.getElementById("compare-h2h-gp").textContent = opponent.gp ?? 0;
  document.getElementById("compare-h2h-record").textContent =
    `${p1.name || "P1"} ${opponent.p1_w || 0} · ${p2.name || "P2"} ${opponent.p2_w || 0} · Ties ${opponent.t || 0}`;

  const p1Wins = Number(opponent.p1_w || 0);
  const p2Wins = Number(opponent.p2_w || 0);
  const h2hLeader = p1Wins === p2Wins ? (opponent.gp ? "Tied" : "—") : (p1Wins > p2Wins ? p1.name : p2.name);
  const h2hDetail = opponent.gp
    ? `${p1Wins}-${p2Wins}${opponent.t ? `, ${opponent.t} tie${opponent.t === 1 ? "" : "s"}` : ""}`
    : "no meetings yet";
  document.getElementById("compare-h2h-leader").textContent = h2hLeader || "—";
  document.getElementById("compare-h2h-leader-detail").textContent = h2hDetail;

  let verdictTitle = "No shared completed matches yet";
  let verdictText = "These players do not have completed teammate or opponent history yet.";
  if (opponent.gp > 0) {
    verdictTitle = p1Wins === p2Wins ? "The head-to-head is tied" : `${p1Wins > p2Wins ? p1.name : p2.name} leads head-to-head`;
    verdictText = `${p1.name || "Player One"} has ${p1Wins} win${p1Wins === 1 ? "" : "s"} and ${p2.name || "Player Two"} has ${p2Wins}, with ${opponent.t || 0} tie${opponent.t === 1 ? "" : "s"}.`;
    if (teammate.gp > 0) verdictText += ` As teammates, they win ${teammate.win_pct || 0}% of their games.`;
  } else if (teammate.gp > 0) {
    verdictTitle = `${teammate.win_pct || 0}% win rate as teammates`;
    verdictText = `They are ${teammate.w || 0}-${teammate.l || 0}-${teammate.t || 0} across ${teammate.gp} completed game${teammate.gp === 1 ? "" : "s"} together, with no head-to-head meetings yet.`;
  }
  document.getElementById("compare-verdict-title").textContent = verdictTitle;
  document.getElementById("compare-verdict-text").textContent = verdictText;

  document.getElementById("compare-teammate-summary").textContent = `${teammate.gp || 0} games`;
  document.getElementById("compare-opponent-summary").textContent = `${opponent.gp || 0} games`;
  document.getElementById("compare-teammate-body").innerHTML = `
    <div class="compare-stat-row"><span>Games as teammates</span><strong>${teammate.gp || 0}</strong></div>
    <div class="compare-stat-row good"><span>Wins together</span><strong>${teammate.w || 0}</strong></div>
    <div class="compare-stat-row bad"><span>Losses together</span><strong>${teammate.l || 0}</strong></div>
    <div class="compare-stat-row"><span>Ties together</span><strong>${teammate.t || 0}</strong></div>
    <div class="compare-stat-row good"><span>Team win rate</span><strong>${teammate.win_pct || 0}%</strong></div>
  `;

  document.getElementById("compare-opponent-body").innerHTML = `
    <div class="compare-stat-row"><span>Games as opponents</span><strong>${opponent.gp || 0}</strong></div>
    <div class="compare-stat-row blue"><span>${escapeHtml(p1.name || "Player One")} wins</span><strong>${p1Wins}</strong></div>
    <div class="compare-stat-row red"><span>${escapeHtml(p2.name || "Player Two")} wins</span><strong>${p2Wins}</strong></div>
    <div class="compare-stat-row"><span>Ties</span><strong>${opponent.t || 0}</strong></div>
    <div class="compare-stat-row blue"><span>${escapeHtml(p1.name || "P1")} win rate</span><strong>${opponent.p1_win_pct || 0}%</strong></div>
    <div class="compare-stat-row red"><span>${escapeHtml(p2.name || "P2")} win rate</span><strong>${opponent.p2_win_pct || 0}%</strong></div>
  `;

  const body = document.getElementById("compare-matches-body");

  body.innerHTML = matches.map(m => {
    const winner = String(m.winner || "").toUpperCase();
    const relationText = m.relation === "teammate" ? "Teammates" : "Opponents";
    const relationClass = m.relation === "teammate" ? "relation-team" : "relation-opponent";
    const matchId = m.id ?? m.match_id;
    const actionLinks = [
      matchId != null && String(matchId) !== ""
        ? `<a class="match-action-pill noname" href="match.html?id=${encodeURIComponent(matchId)}">NoName</a>`
        : "",
      m.hampalyzer_url
        ? `<a class="match-action-pill hampalyzer" href="${escapeHtml(m.hampalyzer_url)}" target="_blank" rel="noopener noreferrer">Hampalyzer</a>`
        : "",
      m.tfcstats_url
        ? `<a class="match-action-pill tfcstats" href="${escapeHtml(m.tfcstats_url)}" target="_blank" rel="noopener noreferrer">TFCStats</a>`
        : ""
    ].filter(Boolean).join("");

    return `
      <tr class="${winnerRowClass(winner)}">
        <td data-label="Date">${escapeHtml(formatDate(m.created_at))}</td>
        <td data-label="Map"><a href="map.html?map=${encodeURIComponent(m.map_name || "")}">${escapeHtml(m.map_name || "Unknown")}</a></td>
        <td data-label="Relation"><span class="relation-pill ${relationClass}">${relationText}</span></td>
        <td data-label="Blue Team" class="blue-team team-links">${(m.blueTeam || []).map(x => `<a href="player.html?id=${encodeURIComponent(x.id)}">${escapeHtml(x.name)}${supporterBadge(x.id)}</a>`).join(" • ") || "—"}</td>
        <td data-label="Red Team" class="red-team team-links">${(m.redTeam || []).map(x => `<a href="player.html?id=${encodeURIComponent(x.id)}">${escapeHtml(x.name)}${supporterBadge(x.id)}</a>`).join(" • ") || "—"}</td>
        <td data-label="Score" class="match-score">${escapeHtml(m.score_blue ?? "?")} - ${escapeHtml(m.score_red ?? "?")}</td>
        <td data-label="Winner"><strong>${escapeHtml(winner || "—")}</strong></td>
        <td data-label="Result"><strong>${escapeHtml(m.result || "—")}</strong></td>
        <td data-label="Links"><div class="match-action-links">${actionLinks || "—"}</div></td>
      </tr>
    `;
  }).join("") || `<tr><td colspan="9" class="empty-match-row">These two players have no shared completed matches.</td></tr>`;
}

window.fetchJSON=fetchJSON;
window.escapeHtml=escapeHtml;
window.formatDate=formatDate;
window.calcWinPct=calcWinPct;
window.winnerRowClass=winnerRowClass;
window.loadSupporters=loadSupporters;
window.supporterBadge=supporterBadge;
window.setMapImageFromName=setMapImageFromName;

function initSiteHeaderOffset(){
  const header=document.querySelector(".site-header");
  if(!header)return;
  const update=()=>document.documentElement.style.setProperty("--site-header-height",`${Math.ceil(header.getBoundingClientRect().height)}px`);
  update();
  if("ResizeObserver" in window)new ResizeObserver(update).observe(header);
  else window.addEventListener("resize",update);
}

// ==================== INIT ====================
document.addEventListener("DOMContentLoaded",async()=>{
  // loadSupporters once, before any page-specific loaders
  initSiteHeaderOffset();
  initRandomPageHero();
  await loadSupporters();
  initQueueToast();
  initGlobalSearch();

  const path=window.location.pathname;

  if(path.includes("leaderboard.html")) loadLeaderboard();
  else if(path.includes("compare.html")) loadCompare();  // only here, no duplicate top-level call
});
