"use strict";

document.addEventListener("DOMContentLoaded", () => {
  const { fetchJSON, escapeHtml } = window.nnHelpers;
  const panel = document.getElementById("analytics-panel-rounds");
  const field = name => document.getElementById("rc-" + name);
  const map = field("map"), group = field("group"), search = field("search");
  const round = field("round"), status = field("status"), output = field("output");
  const fmt = new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 });
  const metrics = {
    kills: "Kills", deaths: "Deaths", kdr: "K/D", enemy_damage: "Enemy damage",
    flag_captures: "Captures", flag_touches: "Flag touches", initial_touches: "Initial touches",
    flag_time_seconds: "Flag time (s)", flag_carrier_kills: "Carrier kills",
    sentry_kills: "Sentry kills", conced_kills: "Conced kills", team_kills: "Team kills",
    team_damage: "Team damage", suicides: "Suicides"
  };
  let groups = [], rows = [], averages = {}, opponent, version = 0, unique = false;
  const label = r => r.name + " · #" + r.match + " R" + r.round;
  const link = r => '<a href="match.html?id=' + encodeURIComponent(r.match) + '">#' +
    escapeHtml(r.match) + ' · R' + Number(r.round) + '</a>';

  function render() {
    const selected = rows[Number(round.value)];
    const seen = new Set();
    const leaders = [];
    for (const r of rows) {
      if (unique && seen.has(r.id)) continue;
      seen.add(r.id);
      leaders.push(r);
      if (leaders.length === 100) break;
    }
    const percentile = selected.percentile;
    output.innerHTML = `
      <div class="rc-hero">
        <div><small>Selected round</small><h3>${escapeHtml(selected.name)}</h3>${link(selected)}</div>
        <div><small>NN rating</small><strong>${selected.rating} / 10</strong></div>
        <div><small>Round rank</small><strong>#${selected.rank} of ${fmt.format(rows.length)}</strong></div>
        <div><small>Percentile</small><strong>${fmt.format(percentile)}%</strong>
          <meter min="0" max="100" value="${percentile}" aria-label="Percentile"></meter></div>
      </div>
      <div class="rc-grid">
        <section><h3>Round breakdown</h3>
          <p>Comparing with ${escapeHtml(opponent.name)} · ${link(opponent)} · NN ${opponent.rating}</p>
          <div class="rc-scroll"><table><thead><tr><th>Stat</th><th>Selected</th><th>Average</th><th>Rival</th></tr></thead>
          <tbody>${Object.entries(metrics).map(([key,title]) => `
            <tr><th>${title}</th><td>${fmt.format(selected[key])}</td>
            <td>${fmt.format(averages[key])}</td><td>${fmt.format(opponent[key])}</td></tr>`).join("")}
          </tbody></table></div>
        </section>
        <section><h3>Top ${leaders.length} · ${unique ? "Best per player" : "All rounds"}</h3>
          <p><label><input type="checkbox" id="rc-unique" ${unique ? "checked" : ""}> Best round per player</label> · Pick a rival below</p>
          <div class="rc-scroll"><table><thead><tr><th>Rank</th><th>Player</th><th>Match</th><th>NN / 10</th></tr></thead>
          <tbody>${leaders.map(r => `
            <tr class="${r === selected ? "rc-selected" : r === opponent ? "rc-rival" : ""}">
              <td>#${r.rank}</td><td><button type="button" data-rank="${r.rank}" aria-pressed="${r === opponent}">${escapeHtml(r.name)}</button></td>
              <td>${link(r)}</td><td>${r.rating}</td>
            </tr>`).join("")}</tbody></table></div>
        </section>
      </div>`;
    field("unique").onchange = event => {
      unique = event.target.checked;
      render();
      field("unique").focus();
    };
  }

  output.onclick = event => {
    const button = event.target.closest("[data-rank]");
    if (!button) return;
    const scroll = button.closest(".rc-scroll").scrollTop;
    opponent = rows[Number(button.dataset.rank) - 1];
    render();
    const next = output.querySelector('[data-rank="' + opponent.rank + '"]');
    next.closest(".rc-scroll").scrollTop = scroll;
    next.focus({ preventScroll: true });
  };

  function selectRound() {
    const current = rows[Number(round.value)];
    opponent = rows.find(r => r.id !== current.id) || rows.find(r => r !== current);
    render();
  }

  function filter() {
    const term = search.value.trim().toLowerCase();
    const matches = rows.filter(r => label(r).toLowerCase().includes(term)).sort((a,b) => b.date - a.date);
    round.replaceChildren(...matches.map(r => new Option(label(r) + " · " +
      new Date(r.date * 1000).toLocaleDateString(), r.rank - 1)));
    status.textContent = matches.length ? "" : "No matching rounds. Try a different name or match ID.";
    if (matches.length) selectRound();
    else output.replaceChildren();
  }

  function selectGroup() {
    rows = groups[group.selectedIndex].rounds;
    averages = Object.fromEntries(Object.keys(metrics).map(key =>
      [key, rows.reduce((sum,r) => sum + r[key], 0) / rows.length]));
    filter();
  }

  function retry(callback) {
    status.innerHTML = 'Comparison unavailable. <button type="button">Try again</button>';
    status.querySelector("button").onclick = callback;
  }

  async function loadMap() {
    const request = ++version;
    group.replaceChildren();
    round.replaceChildren();
    output.replaceChildren();
    search.disabled = true;
    status.textContent = "Scoring historical rounds…";
    const data = await fetchJSON("/api/analytics/rounds?map=" + encodeURIComponent(map.value));
    if (request !== version) return;
    if (!Array.isArray(data)) return retry(loadMap);
    if (!data.length) {
      status.textContent = "No class and side have four qualifying rounds on this map.";
      return;
    }
    groups = data.sort((a,b) => b.rounds.length - a.rounds.length);
    group.replaceChildren(...groups.map(g => new Option(g.class + " · " + g.side + " (" + g.rounds.length + ")")));
    search.disabled = false;
    selectGroup();
  }

  async function start() {
    status.textContent = "Loading maps…";
    const maps = await fetchJSON("/api/analytics/rounds");
    if (!Array.isArray(maps)) return retry(start);
    if (!maps.length) {
      status.textContent = "No completed maps with class history yet.";
      return;
    }
    map.replaceChildren(...maps.map(name => new Option(name, name)));
    map.value = maps.find(name => name.toLowerCase() === "phantom") || maps[0];
    loadMap();
  }

  map.onchange = loadMap;
  group.onchange = selectGroup;
  search.oninput = filter;
  round.onchange = selectRound;
  const observer = new MutationObserver(open);
  function open() {
    if (panel.hidden) return;
    observer.disconnect();
    start();
  }
  observer.observe(panel, { attributes: true, attributeFilter: ["hidden"] });
  open();
});
