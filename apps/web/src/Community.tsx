import { SupporterGem } from "./PlayerUI";
import { support, publicSeason, review } from "./Premiere";
import { useYears } from "./WrappedLaunch";
import { useState, type MouseEvent } from "react";
import {
  ArrowRight,
  CalendarDays,
  Flame,
  ChevronLeft,
  ChevronRight,
  RadioTower,
  Trophy,
} from "lucide-react";
import { type Person, useFeed } from "./communityFeeds";

import { MapImage } from "./Results";
import h from "./home.module.css";
import s from "./community.module.css";

function Player({ person }: { person: Person }) {
  return person.id ? (
    <a href={"player.html?id=" + encodeURIComponent(person.id)}>
      {person.player}<SupporterGem id={person.id} />
    </a>
  ) : (
    <span>{person.player}</span>
  );
}
const mapLink = (map: string) => "map.html?map=" + encodeURIComponent(map);
const signed = (n: number) => (n > 0 ? "+" : "") + n.toLocaleString();
const periods = {
  "1d": "24 hours",
  "7d": "7 days",
  "30d": "30 days",
  all: "All time",
} as const;

type Period = keyof typeof periods;
const periodKeys = Object.keys(periods) as Period[];

export function Activity() {
  const home = useFeed("home");
  const [period, setPeriod] = useState<Period>("7d");
  const summary = home.data?.summary;
  if (!summary)
    return (
      <div className={h.wrap}>
        {home.isError ? (
          <button onClick={() => home.refetch()}>Reload activity</button>
        ) : (
          <p>Loading activity…</p>
        )}
      </div>
    );
  const first = summary.firstMatchAt && new Date(summary.firstMatchAt * 1000);
  const totals = (field: "matches" | "uniquePlayers", all: number) =>
    periodKeys.map((key) => (
      <b key={key} aria-hidden={key !== period}>
        {(key === "all" ? all : summary[`${field}${key}`]).toLocaleString()}
      </b>
    ));
  return (
    <section className={s.strip} aria-label="Community activity">
      <div className={h.wrap}>
        <div className={s.totals} aria-live="polite" aria-atomic="true">
          <span>{totals("matches", summary.totalMatches)} matches</span>
          <span title={period === "all" ? "All-time count of rated players" : undefined}>
            {totals("uniquePlayers", summary.uniquePlayers)} players
          </span>
        </div>
        <div className={s.switches}>
          {periodKeys.map((key) => (
            <button
              key={key}
              aria-pressed={key === period}
              onClick={() => setPeriod(key)}
            >
              {periods[key]}
            </button>
          ))}
        </div>
        {first ? (
          <span className={s.since}>
            Playing since{" "}
            {first.toLocaleDateString(undefined, {
              month: "long",
              year: "numeric",
            })}
          </span>
        ) : null}
      </div>
    </section>
  );
}

function Maps() {
  const { data, isError, refetch } = useFeed("mapaverages");
  const [all, show] = useState(false);
  const [period, setPeriod] = useState<"7d" | "30d" | "all">("30d");
  const maps = (data ?? [])
    .map((row) => ({
      map: row.map,
      games: period === "all" ? row.games : row[`games${period}`],
    }))
    .filter((row) => row.map && row.games > 0)
    .sort((a, b) => b.games - a.games || a.map.localeCompare(b.map));
  return (
    <section>
      <div className={h.heading} style={{ flexWrap: "wrap" }}>
        <h2>Most played maps</h2>
        <div className={s.switches} role="group" aria-label="Map ranking period">
          {(["7d", "30d", "all"] as const).map((key) => (
            <button
              key={key}
              aria-pressed={period === key}
              onClick={() => setPeriod(key)}
            >
              {key === "all" ? "Alltime" : key === "7d" ? "Prev 7 Days" : "Prev 30 Days"}
            </button>
          ))}
        </div>
      </div>
      {isError ? (
        <button onClick={() => refetch()}>Reload maps</button>
      ) : !data ? (
        <p>Loading maps…</p>
      ) : !maps.length ? (
        <p>No maps recorded.</p>
      ) : null}
      {maps.slice(0, all ? undefined : 6).map((row, i) => (
        <a key={row.map} className={s.map} href={mapLink(row.map)}>
          <small>{String(i + 1).padStart(2, "0")}</small>
          <MapImage name={row.map} />
          <div>
            <strong>{row.map}</strong>
            <div className={s.track}>
              <div
                style={{
                  width: (100 * row.games) / Math.max(1, maps[0].games) + "%",
                }}
              />
            </div>
          </div>
          <b>
            {row.games.toLocaleString()} <small>games</small>
          </b>
        </a>
      ))}
      {maps.length > 6 && (
        <button
          className={h.expand}
          aria-expanded={all}
          onClick={() => show(!all)}
        >
          {all ? "Show fewer maps" : "Show all " + maps.length + " maps"}
        </button>
      )}
    </section>
  );
}

function Legends({ rocket }: { rocket?: Person & { delta: number } }) {
  const home = useFeed("home");
  const record = useFeed("stats/mostGamesAndTies");
  const streak = useFeed("stats/streaks").data?.currentStreakLeaders[0];
  const legends =
    home.data?.playerLegends.filter(
      (p) => p.unit !== "Elo" && p.label !== "The Hot Hand",
    ) ?? [];
  return (
    <section className={s.legends}>
      <div className={h.heading}>
        <h2>Player legends</h2>
        <Trophy size={22} color="var(--accent)" />
      </div>
      {home.isError && (
        <button onClick={() => home.refetch()}>Reload legends</button>
      )}
      {home.data && !legends.length && <p>No player records yet.</p>}
      {legends.map((row) => (
        <div key={row.label} className={s.line}>
          <small>{row.label}</small>
          <Player person={row} />
          <strong>
            {row.display || row.value.toLocaleString() + " " + row.unit}
          </strong>
        </div>
      ))}
      {streak && (
        <div className={s.line}>
          <small>The Hot Hand</small>
          <Player person={streak} />
          <strong>{streak.wins} wins</strong>
        </div>
      )}
      {rocket && rocket.delta > 0 && (
        <div className={s.line}>
          <small>The Rocket</small>
          <Player person={rocket} />
          <strong>
            {signed(rocket.delta)} Elo<small>30 days</small>
          </strong>
        </div>
      )}
      {record.isError && (
        <button onClick={() => record.refetch()}>Reload daily records</button>
      )}
      {record.data?.mostGames.map((row) => (
        <div key={row.id + row.date} className={s.line}>
          <small>Daily record</small>
          <Player person={row} />
          <strong>
            {row.count} games<small>{row.date.replace(/^(\d{4})-(\d{2})-(\d{2})$/, "$2/$3/$1")} · UTC−6</small>
          </strong>
        </div>
      ))}
    </section>
  );
}

export function Community() {
  const active = useFeed("stats/players");
  const streak = useFeed("stats/streaks");
  const elo = useFeed("topplayers?days=30");
  const mvp = useFeed("stats/mvps?limit=5");
  const maps = useFeed("mapaverages");
  const sources = [active, streak, elo, mvp, maps];
  const failed = sources.filter((feed) => feed.isError);
  const risers = elo.data?.filter((p) => !p.hidden && p.delta != null) ?? [];
  const players = active.data?.topActiveList ?? [];
  const winners = streak.data?.currentStreakLeaders ?? [];
  const leaders = mvp.data?.leaders ?? [];
  const rate = mvp.data?.rateLeader;
  const topMap = maps.data?.find((row) => row.map);
  const news = [
    players[0] && (
      <>
        <Player person={players[0]} /> played {players[0].games} matches in the
        last 30 days.
      </>
    ),
    winners[0] && (
      <>
        <Player person={winners[0]} /> has won {winners[0].wins} straight.
      </>
    ),
    risers[0] && (
      <>
        <Player person={risers[0]} /> leads public Elo changes at{" "}
        {signed(risers[0].delta)} over 30 days.
      </>
    ),
    leaders[0] && (
      <>
        <Player person={leaders[0]} /> leads with {leaders[0].mvp_games} career
        MVPs.
      </>
    ),
    rate && (
      <>
        <Player person={rate} /> earned MVP in {rate.mvp_games} of {rate.games}{" "}
        games ({rate.mvp_pct}%).
      </>
    ),
    topMap && (
      <>
        <a href={mapLink(topMap.map)}>{topMap.map}</a> tops the rotation with{" "}
        {topMap.games} games.
      </>
    ),
  ].filter(Boolean);
  const [story, setStory] = useState(0);
  const [tab, setTab] = useState(0);
  const form = [
    {
      title: "Most active",
      detail: "Last 30 days",
      Icon: CalendarDays,
      rows: players.map((p) => ({ p, value: p.games + " games" })),
    },
    {
      title: "Win streaks",
      detail: "Current",
      Icon: Flame,
      rows: winners.map((p) => ({
        p,
        value: p.wins + (p.wins === 1 ? " win" : " wins"),
      })),
    },
    {
      title: "MVP rate",
      detail: "25+ games",
      Icon: Trophy,
      rows: rate ? [{ p: rate, value: rate.mvp_pct + "%" }] : [],
    },
  ].filter(({ rows }) => rows.length);
  const groups = [
    [],
    risers
      .slice(0, 10)
      .map((p) => ({ label: p.record, p, value: signed(p.delta) + " Elo" })),
    leaders.map((p, i) => ({
      label: "#" + (i + 1),
      p,
      value: p.mvp_games + " MVPs",
    })),
  ];
  return (
    <div className={h.wrap}>
      {news.length > 0 && (
        <section aria-label="NoName Newswire" className={s.wire}>
          <b>
            <RadioTower size={18} /> Newswire
          </b>
          <div aria-live="polite">{news[story % news.length]}</div>
          {news.length > 1 && (
            <div>
              <button
                aria-label="Previous story"
                onClick={() =>
                  setStory((story + news.length - 1) % news.length)
                }
              >
                <ChevronLeft size={18} />
              </button>
              <button
                aria-label="Next story"
                onClick={() => setStory((story + 1) % news.length)}
              >
                <ChevronRight size={18} />
              </button>
            </div>
          )}
        </section>
      )}
      {failed.length > 0 && (
        <p>
          Some community stats are unavailable.{" "}
          <button onClick={() => failed.forEach((feed) => feed.refetch())}>
            Retry
          </button>
        </p>
      )}
      <div className={s.columns}>
        <section>
          <div className={h.heading}>
            <h2>Community spotlight</h2>
            <a href="leaderboard.html">
              Players <ArrowRight size={16} />
            </a>
          </div>
          <div className={s.switches}>
            {["Form", "Elo · 30 days", "Career MVPs"].map((name, i) => (
              <button
                key={name}
                aria-pressed={i === tab}
                onClick={() => setTab(i)}
              >
                {name}
              </button>
            ))}
          </div>
          {tab === 1 && <small>Wins–losses–ties · public ratings only</small>}
          {!(tab === 0 ? form : groups[tab]).length && (
            <p>
              {sources.some((f) => f.isPending)
                ? "Loading leaders…"
                : "No leaders available."}
            </p>
          )}
          {tab === 0 &&
            form.map(({ title, detail, Icon, rows }) => (
              <div className={s.category} key={title}>
                <div className={s.metric}>
                  <Icon size={20} aria-hidden="true" />
                  <b>{title}</b>
                  <small>{detail}</small>
                </div>
                <div>
                  {rows.map(({ p, value }, i) => (
                    <div className={s.result} key={p.id ?? p.player}>
                      <small>#{i + 1}</small>
                      <Player person={p} />
                      <strong>
                        {rate && p === rate && (
                          <small>{rate.mvp_games} of {rate.games} games</small>
                        )}
                        {value}
                      </strong>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          {groups[tab].map(({ label, p, value }) => (
            <div className={s.line} key={label + p.id}>
              <small>{label}</small>
              <Player person={p} />
              <strong>{value}</strong>
            </div>
          ))}
        </section>
        <Maps />
      </div>
      <Legends rocket={risers[0]} />
    </div>
  );
}

export const directoryGroups = [
  {
    title: "Competition",
    links: [
      ["Map directory", "map.html"],
      ["Compare players", "compare.html"],
      ["Defense IQ", "defense-iq.html"],
      ["MVP breakdown", "mvp-breakdown.html"],
    ],
  },
  {
    title: "Community",
    links: [
      ["Identity history", "tracker.html"],
      ["Kicks, Steals & Jail Time", "kicked.html"],
      ["Community honors", "coolest-dude.html"],
      ["Recorded pickups", "round-playback.html"],
    ],
  },
  {
    title: "Explore",
    links: [
      ["Match archive", "matches.html"],
      ["Analytics", "analytics.html"],
      ["Speedrun maps", "speedrun-maps.html"],
      ["Watch live", "live.html"],
    ],
  },
];
// In-page navigation must preserve the current report tab or replay hash.
export function jumpTo(event: MouseEvent<HTMLAnchorElement>) {
  if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
  const target = document.getElementById(event.currentTarget.hash.slice(1));
  if (!target) return;
  event.preventDefault();
  target.focus({ preventScroll: true });
  target.scrollIntoView({ block: "start" });
}

export function Directory() {
  const archive = useYears("community").data?.years;
  return (
    <footer id="directory" tabIndex={-1} className={s.footer}>
      <div className={h.wrap}>
        <div>
          {directoryGroups.map(({ title, links }) => (
            <section key={title}>
              <h2>{title}</h2>
              {title === "Community" && !!archive?.length && (
                <a href="wrapped.html">Wrapped archive</a>
              )}
              {title === "Community" && (publicSeason || (review && !!archive?.length)) && (
                <a href={support} target="_blank" rel="noopener noreferrer">Support NoName ↗</a>
              )}
              {links.map(([name, path]) => (
                <a key={path} href={path}>
                  {name}
                </a>
              ))}
            </section>
          ))}
        </div>
        <a href="#top" onClick={jumpTo}>Back to top ↑</a>
      </div>
    </footer>
  );
}
