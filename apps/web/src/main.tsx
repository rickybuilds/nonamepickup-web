import { createRoot } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ArrowUpRight, Radio, UsersRound } from "lucide-react";
import "@fontsource/barlow-condensed/latin-700.css";
import "@fontsource-variable/ibm-plex-sans";
import { site, useQueue } from "./feeds";
import { Results } from "./Results";
import s from "./home.module.css";

const client = new QueryClient({ defaultOptions: { queries: { retry: 1 } } });

function Navigation() {
  return (
    <header>
      <div className={s.wrap}>
        <a href="/" className={s.brand} aria-label="NoName Pickups home">
          <svg width="55" height="32" viewBox="0 0 55 32" aria-hidden="true">
            <path
              fill="currentColor"
              d="M0 30 6 2h8l6 15 3-15h8l-6 28h-8l-6-15-3 15zm26 0 6-28h8l5 15 3-15h7l-6 28h-8l-5-15-3 15z"
            />
          </svg>
          NoName
        </a>
        <nav aria-label="Primary">
          <a href="/" aria-current="page">
            Home
          </a>
          {["Matches", "Players", "Analytics", "Speedruns", "Predictions"].map(
            (label) => (
              <a
                key={label}
                href={
                  site +
                  "/" +
                  (label === "Players" ? "leaderboard" : label.toLowerCase()) +
                  ".html"
                }
              >
                {label}
              </a>
            ),
          )}
        </nav>
        <a href={site + "/live.html"} className={s.live}>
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
          "Waiting for players on Discord"}
      </p>
      {data.liveMatches.length > 0 && (
        <a className={s.action} href={site + "/live.html"}>
          Watch live ({data.liveMatches.length}) <ArrowUpRight size={18} />
        </a>
      )}
    </>
  );
}

function Home() {
  return (
    <>
      <Navigation />
      <main>
        <section className={s.hero}>
          <div className={s.wrap}>
            <div className={s.label}>
              Team Fortress Classic &nbsp; / &nbsp; 4v4
            </div>
            <h1>
              NoName <em>Pickups</em>
            </h1>
            <PickupQueue />
          </div>
        </section>
        <Results />
      </main>
    </>
  );
}

createRoot(document.getElementById("root")!).render(
  <QueryClientProvider client={client}>
    <Home />
  </QueryClientProvider>,
);
