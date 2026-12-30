const pageSize = 15;
const columns = { rank: "Rank", name: "Player", steals: "Steals", lost: "Spots Lost", net: "Net" };

class StealsBoard extends HTMLElement {
  async connectedCallback() {
    if (this.hasChildNodes()) return;
    this.textContent = "Loading steals…";
    try {
      const response = await fetch("/api/steals", { credentials: "omit" });
      if (!response.ok) throw new Error();
      const data = await response.json();
      if (!data.ok) throw new Error();
      this.renderBoard(data);
    } catch {
      this.innerHTML = 'Steals unavailable. <button type="button">Retry</button>';
      this.querySelector("button").onclick = () => {
        this.replaceChildren();
        this.connectedCallback();
      };
    }
  }

  renderBoard({ leaderboard, events }) {
    this.innerHTML = `
      <p>Use <strong>!steal</strong> in the final 30 seconds of server voting to take a non-voter’s spot.</p>
      <div class="steal-stats">
        <div><b></b>🥷 Total Steals</div>
        <div><b></b>👑 Most Steals <span></span></div>
        <div><b></b>😴 Most Spots Lost <span></span></div>
      </div>
      <input type="search" placeholder="Find a player" aria-label="Search steals and history by player">
      <div class="steal-grid">
        <section><h2>Leaderboard</h2>
          <table aria-label="Steals leaderboard"><thead><tr></tr></thead><tbody></tbody></table>
        </section>
        <section><h2>Recent Steals</h2>
          <table aria-label="Recent steals"><thead><tr><th>Date &amp; Time</th><th>Stealer</th><th>Replaced</th></tr></thead><tbody></tbody></table>
        </section>
      </div>`;
    const cards = this.querySelectorAll(".steal-stats div");
    cards[0].firstChild.textContent = events.length.toLocaleString();
    const loser = leaderboard.reduce((best, p) => !best || p.lost > best.lost ? p : best, null);
    for (const [card, player, key] of [[cards[1], leaderboard[0], "steals"], [cards[2], loser, "lost"]]) {
      card.firstChild.textContent = player?.name || "—";
      card.lastChild.textContent = "· " + (player?.[key] ?? 0).toLocaleString();
    }

    const input = this.querySelector("input");
    const [ranking, history] = this.querySelectorAll("section");
    let sort = "steals", direction = -1;
    const headers = Object.entries(columns).map(([key, label]) => {
      const th = document.createElement("th");
      const button = document.createElement("button");
      button.textContent = label;
      button.onclick = () => {
        direction = sort === key ? -direction : ["rank", "name"].includes(key) ? 1 : -1;
        sort = key;
        updateRanking();
      };
      th.append(button);
      ranking.querySelector("tr").append(th);
      return { th, key };
    });

    function paginate(section, rows, render) {
      const body = section.querySelector("tbody");
      let page = 0;
      section.querySelector("footer")?.remove();
      const footer = document.createElement("footer");
      section.append(footer);
      function draw() {
        body.replaceChildren();
        const start = page * pageSize;
        rows.slice(start, start + pageSize).forEach(item => render(body.insertRow(), item));
        if (!rows.length) {
          footer.textContent = events.length ? "No matching players." : "No steals recorded yet.";
        } else if (rows.length > pageSize) {
          footer.innerHTML = '<button>Previous</button><span></span><button>Next</button>';
          footer.children[1].textContent = (page + 1) + " / " + Math.ceil(rows.length / pageSize);
          footer.firstChild.disabled = !page;
          footer.lastChild.disabled = start + pageSize >= rows.length;
          footer.firstChild.onclick = () => { page--; draw(); };
          footer.lastChild.onclick = () => { page++; draw(); };
        }
      }
      draw();
    }

    const matches = name => name.toLowerCase().includes(input.value.trim().toLowerCase());
    function updateRanking() {
      for (const { th, key } of headers) {
        if (sort === key) th.setAttribute("aria-sort", direction > 0 ? "ascending" : "descending");
        else th.removeAttribute("aria-sort");
      }
      const rows = leaderboard.filter(p => matches(p.name));
      rows.sort((a, b) => direction * (sort === "name" ? a.name.localeCompare(b.name) : a[sort] - b[sort]) || a.rank - b.rank);
      paginate(ranking, rows, (row, p) => {
        for (const key of Object.keys(columns)) {
          const cell = row.insertCell();
          cell.textContent = p[key].toLocaleString();
          if (key === "net" && p.net) {
            cell.style.color = p.net > 0 ? "#61dba2" : "#fb7185";
            if (p.net > 0) cell.prepend("+");
          }
        }
      });
    }
    const date = new Intl.DateTimeFormat(this.closest(".kicked-page") ? "en-US" : undefined, { dateStyle: "medium", timeStyle: "short" });
    input.oninput = () => {
      updateRanking();
      paginate(history, events.filter(e => matches(e.stealer) || matches(e.replaced)), (row, event) => {
        row.insertCell().textContent = date.format(event.time);
        row.insertCell().textContent = event.stealer;
        row.insertCell().textContent = event.replaced;
      });
    };
    input.oninput();
  }
}

customElements.define("steals-board", StealsBoard);
