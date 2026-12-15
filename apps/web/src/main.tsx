import { createPortal } from "react-dom";
import { lazy, Suspense } from "react";
import { useState } from "react";
import { createRoot } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Radio, UsersRound, Menu, X } from "lucide-react";
import "@fontsource/barlow-condensed/latin-700.css";
import "@fontsource-variable/ibm-plex-sans";
import { site, useQueue } from "./feeds";
import { Activity, Community, Directory } from "./Community";
import { LiveBoard } from "./LiveBoard";
import { Results } from "./Results";
import s from "./home.module.css";

const LivePage = lazy(() => import("./LivePage"));
const Playback = lazy(() => import("./Playback"));
const Analytics = lazy(() => import("./Analytics"));
const Breakdown = lazy(() => import("./Breakdown"));
const Archive = lazy(() => import("./Archive"));
const MatchReport = lazy(() => import("./MatchReport"));
const Maps = lazy(() => import("./Maps"));
const Standings = lazy(() => import("./Standings"));
const Profile = lazy(() => import("./Profile"));
const Compare = lazy(() => import("./Compare"));
const page = location.pathname.split("/").pop();
const speedruns = document.body.dataset.speedrunsView;
const watching = page === "live.html" || page === "round-playback.html";
const analysis = page === "analytics.html" || page === "mvp-breakdown.html";
const matchPage = ["matches.html", "match.html", "map.html"].includes(
  page ?? "",
);
const players = ["leaderboard.html", "player.html", "compare.html"].includes(
  page ?? "",
);

const client = new QueryClient({ defaultOptions: { queries: { retry: 1 } } });

function Navigation() {
  const [open, setOpen] = useState(false);
  return (
    <header>
      <div className={s.wrap}>
        <a
          href={import.meta.env.BASE_URL}
          className={s.brand}
          aria-label="NoName Pickups home"
        >
          <svg width="55" height="32" viewBox="0 0 55 32" aria-hidden="true">
            <path
              fill="currentColor"
              d="M0 30 6 2h8l6 15 3-15h8l-6 28h-8l-6-15-3 15zm26 0 6-28h8l5 15 3-15h7l-6 28h-8l-5-15-3 15z"
            />
          </svg>
          NoName
        </a>
        <button
          className={s.menu}
          aria-label={open ? "Close menu" : "Open menu"}
          aria-controls="primary"
          aria-expanded={open}
          onClick={() => setOpen(!open)}
        >
          {open ? <X size={21} /> : <Menu size={21} />}
        </button>
        <nav
          aria-label="Primary"
          id="primary"
          data-open={open}
          onClick={() => setOpen(false)}
        >
          <a
            href={import.meta.env.BASE_URL}
            aria-current={
              speedruns || watching || analysis || players || matchPage
                ? undefined
                : "page"
            }
          >
            Home
          </a>
          {["Matches", "Players", "Analytics", "Speedruns", "Predictions"].map(
            (label) => (
              <a
                key={label}
                aria-current={
                  (speedruns && label === "Speedruns") ||
                  (analysis && label === "Analytics") ||
                  (players && label === "Players") ||
                  (matchPage && label === "Matches")
                    ? "page"
                    : undefined
                }
                href={
                  label === "Speedruns"
                    ? "speedruns.html"
                    : label === "Analytics"
                      ? "analytics.html"
                      : label === "Players"
                        ? "leaderboard.html"
                        : label === "Matches"
                          ? "matches.html"
                          : site + "/" + label.toLowerCase() + ".html"
                }
              >
                {label}
              </a>
            ),
          )}
          <a href="#directory">More ↓</a>
        </nav>
        <a
          href="live.html"
          aria-current={watching ? "page" : undefined}
          className={s.live}
        >
          <Radio size={18} /> Watch live
        </a>
      </div>
    </header>
  );
}

function PickupQueue() {
  const { data, isError, refetch } = useQueue();
  if (isError)
    return (
      <p role="status">
        Queue unavailable. <button onClick={() => refetch()}>Retry</button>
      </p>
    );
  if (!data) return <p role="status">Checking the queue…</p>;
  return (
    <>
      <div className={s.queue} role="status">
        <UsersRound size={19} /> Pickup queue
        <strong>
          {data.count} / {data.max}
        </strong>
        <span className={s.slots} aria-hidden="true">
          {Array.from({ length: data.max }, (_, i) => (
            <i key={i} data-filled={i < data.count} />
          ))}
        </span>
      </div>
      <p>
        {data.players.map((player) => player.name).join(" · ") ||
          (data.count ? "Players queued" : "Waiting for players on Discord")}
      </p>
      {data.count > 0 && (
        <small>
          {data.count >= data.max
            ? "Ready for team selection"
            : data.max - data.count + " more needed"}
        </small>
      )}
    </>
  );
}

function Home() {
  return (
    <>
      <main>
        <section className={s.hero}>
          <div className={s.wrap}>
            <div>
              <div className={s.label}>
                Team Fortress Classic &nbsp; / &nbsp; 4v4
              </div>
              <h1>
                NoName <em>Pickups</em>
              </h1>
              <PickupQueue />
            </div>
            <LiveBoard />
          </div>
        </section>
        <Activity />
        <Results />
        <Community />
      </main>
    </>
  );
}

createRoot(document.getElementById("root")!).render(
  <QueryClientProvider client={client}>
    <Navigation />
    <Suspense fallback={<p className={s.wrap}>Loading…</p>}>
      {speedruns ? null : page === "live.html" ? (
        <LivePage />
      ) : page === "round-playback.html" ? (
        <Playback />
      ) : page === "analytics.html" ? (
        <Analytics />
      ) : page === "mvp-breakdown.html" ? (
        <Breakdown />
      ) : page === "matches.html" ? (
        <Archive />
      ) : page === "match.html" ? (
        <MatchReport />
      ) : page === "map.html" ? (
        <Maps />
      ) : page === "leaderboard.html" ? (
        <Standings />
      ) : page === "player.html" ? (
        <Profile />
      ) : page === "compare.html" ? (
        <Compare />
      ) : (
        <Home />
      )}
    </Suspense>
    {speedruns ? (
      createPortal(<Directory />, document.getElementById("speedrun-footer")!)
    ) : (
      <Directory />
    )}
  </QueryClientProvider>,
);
