import { SeasonBanner, Support, publicSeason, review } from "./Premiere";
import "../../../assets/js/pickup-updates.js";
import QuickFind from "./QuickFind";
import { createPortal } from "react-dom";
import { Component, lazy, Suspense, type ReactNode } from "react";
import { useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Radio, UsersRound, Menu, X } from "lucide-react";
import "@fontsource/barlow-condensed/latin-700.css";
import "@fontsource-variable/ibm-plex-sans";
import { useQueue } from "./feeds";
import { Activity, Community, Directory, directoryGroups, jumpTo } from "./Community";
import { LiveBoard } from "./LiveBoard";
import { Results } from "./Results";
import s from "./home.module.css";

import { WrappedLaunch, enabled as wrappedEnabled } from "./WrappedLaunch";
const Wrapped = import.meta.env.VITE_WRAPPED === "false" ? null : lazy(() => import("./Wrapped"));
const Club = lazy(() => import("./Club"));
const Tracker = lazy(() => import("./Tracker"));
const LivePage = lazy(() => import("./LivePage"));
const Playback = lazy(() => import("./Playback"));
const Analytics = lazy(() => import("./Analytics"));
const Breakdown = lazy(() => import("./Breakdown"));
const Archive = lazy(() => import("./Archive"));
const MatchReport = lazy(() => import("./MatchReport"));
const Maps = lazy(() => import("./Maps"));
const Standings = lazy(() => import("./Standings"));
const Runner = lazy(() => import("./Runner"));
const Profile = lazy(() => import("./Profile"));
const Compare = lazy(() => import("./Compare"));
const page = location.pathname.split("/").pop();
const defense = page === "defense-iq.html";
const extra =
  ![
    "matches.html",
    "analytics.html",
    "speedrun-maps.html",
    "live.html",
  ].includes(page ?? "") &&
  directoryGroups.some((group) =>
    group.links.some(([, path]) => path === page),
  );
const runner = page === "speedrun-player.html";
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

// Invalidate inactive views too, but only fetch data for mounted components.
const pickupKeys = new Set([
  "completed", "queue", "recent-with-live", "community", "standings", "players",
  "archive", "legacy-archive", "award", "recentAwards", "report", "recordings",
  "recorded-game", "recorded-pickups", "round-comparison", "history-ratings",
  "identities", "identity", "directory", "missed-votes",
]);
function refreshPickup(reportsOnly: boolean) {
  const filters = {
    predicate: ({ queryKey: [key, path] }: { queryKey: readonly unknown[] }) =>
      reportsOnly ? key === "report" && String(path).startsWith("/api/") : pickupKeys.has(String(key)),
  };
  // A response already in flight can describe the previous pickup.
  void client.cancelQueries(filters).then(() => client.invalidateQueries(filters));
}
window.addEventListener("noname:pickup", () => refreshPickup(false));
window.addEventListener("noname:reports", () => refreshPickup(true));
window.addEventListener("noname:ratings", () => {
  const filters = { queryKey: ["round-comparison"] };
  void client.cancelQueries(filters).then(() => client.invalidateQueries(filters));
});

function Navigation() {
  const [fonts, setFonts] = useState(false);
  useEffect(() => {
    const ready = () => setFonts(true);
    const timeout = setTimeout(ready, 400);
    Promise.allSettled([
      document.fonts.load('700 28px "Barlow Condensed"'),
      document.fonts.load('550 15px "IBM Plex Sans Variable"'),
    ]).then(() => {
      clearTimeout(timeout);
      ready();
    });
    return () => clearTimeout(timeout);
  }, []);
  const [open, setOpen] = useState(false);
  const more = useRef<HTMLDetailsElement>(null),
    menu = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const close = (e: Event) => {
      const target = e.target as Node;
      if (more.current && !more.current.contains(target))
        more.current.open = false;
      if (
        open &&
        e.type === "focusin" &&
        !menu.current?.contains(target) &&
        !document.getElementById("primary")?.contains(target)
      ) setOpen(false);
    };
    const escape = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      if (more.current?.open) {
        more.current.open = false;
        more.current.querySelector("summary")?.focus();
      } else if (open) {
        setOpen(false);
        menu.current?.focus();
      }
    };
    document.addEventListener("pointerdown", close);
    document.addEventListener("focusin", close);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", close);
      document.removeEventListener("focusin", close);
      document.removeEventListener("keydown", escape);
    };
  }, [open]);
  return (
    <>
      <a className={s.skip} href="#content" onClick={jumpTo}>
        Skip to content
      </a>
      <header id="top" tabIndex={-1} data-fonts={fonts || undefined}>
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
            ref={menu}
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
            onClick={(event) => {
              if ((event.target as Element).closest("a")) setOpen(false);
            }}
          >
            <a
              href={import.meta.env.BASE_URL}
              aria-current={
                page === "wrapped.html" ||
                extra ||
                runner ||
                speedruns ||
                watching ||
                analysis ||
                players ||
                matchPage
                  ? undefined
                  : "page"
              }
            >
              Home
            </a>
            {[
              { label: "Matches", href: "matches.html", active: matchPage },
              { label: "Players", href: "leaderboard.html", active: players },
              { label: "Analytics", href: "analytics.html", active: analysis },
              {
                label: "Speedruns",
                href: "speedruns.html",
                active: runner || speedruns,
              },
            ].map(({ label, href, active }) => (
              <a
                key={href}
                href={href}
                aria-current={active ? "page" : undefined}
              >
                {label}
              </a>
            ))}
            <details ref={more} className={s.more}>
              <summary data-active={extra}>
                More <span aria-hidden>⌄</span>
              </summary>
              <div>
                {directoryGroups.map(({ title, links }) => (
                  <section key={title}>
                    <b>{title}</b>
                    {links.map(([label, path]) => (
                      <a
                        key={path}
                        aria-current={page === path ? "page" : undefined}
                        href={path}
                      >
                        {label}
                      </a>
                    ))}
                  </section>
                ))}
              </div>
            </details>
          </nav>
          <div className={s.actions}>
            <QuickFind />
            <a
              href="live.html"
              aria-current={watching ? "page" : undefined}
              className={s.live}
            >
              <Radio size={18} /> Watch live
            </a>
            {(publicSeason || (review && wrappedEnabled)) &&
              !watching && speedruns !== "replay" && !defense &&
              !["wrapped.html", "match.html"].includes(page || "") && (
                <Support header />
              )}
          </div>
        </div>
      </header>
      <div id="content" tabIndex={-1} />
    </>
  );
}

function QueueNotice() {
  const { data, isError } = useQueue();
  if (!data || isError || data.count < 5) return null;
  return (
    <a href="live.html" className={s.queueNotice} aria-live="polite">
      <b>🔥 Queue heating up</b>
      <span>{data.count}/{data.max} players ready</span>
    </a>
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
        <WrappedLaunch />
        <Activity />
        <Results />
        <Community />
        {(publicSeason || (review && wrappedEnabled)) && <SeasonBanner />}
      </main>
    </>
  );
}

const root = document.getElementById("root")!;

function showPage() {
  root.setAttribute("data-ready", "");
}

// Inside Suspense so the route has mounted and started its queries.
// Wait for dependent queries to mount before revealing the page once.
function InitialContent() {
  useEffect(() => {
    let frame = 0;
    const cache = client.getQueryCache();
    const pending = () =>
      client.isFetching({
        predicate: (query) =>
          !query.meta?.secondary &&
          query.state.fetchFailureCount === 0 &&
          query.state.status === "pending" &&
          query.getObserversCount() > 0,
      });
    function finish() {
      unsubscribe();
      cancelAnimationFrame(frame);
      clearTimeout(deadline);
      showPage();
    }
    function check() {
      cancelAnimationFrame(frame);
      if (pending()) return;
      frame = requestAnimationFrame(() => {
        frame = requestAnimationFrame(() => {
          if (!pending()) finish();
        });
      });
    }
    const unsubscribe = cache.subscribe((event) => {
      if (
        event.type === "updated" ||
        event.type === "observerAdded" ||
        event.type === "observerRemoved"
      )
        check();
    });
    // Keep retries and a slow feed from blocking the rest of the site.
    const deadline = window.setTimeout(finish, 5000);
    check();
    return () => {
      unsubscribe();
      cancelAnimationFrame(frame);
      clearTimeout(deadline);
    };
  }, []);
  return null;
}

if (speedruns || defense) {
  // The timer and Defense IQ own their DOM and fetch outside React Query.
  const deadline = window.setTimeout(showPage, 5000);
  document.addEventListener(
    "noname:ready",
    () => {
      clearTimeout(deadline);
      showPage();
    },
    { once: true },
  );
}

class RouteBoundary extends Component<{children: ReactNode}> {
  state = {failed: false};
  static getDerivedStateFromError() { return {failed: true}; }
  componentDidCatch() { showPage(); }
  render() {
    return this.state.failed ? <main className={s.wrap} role="alert">
      <h1>Page unavailable</h1>
      <button onClick={() => location.reload()}>Reload page</button>
    </main> : this.props.children;
  }
}

createRoot(root).render(
  <QueryClientProvider client={client}>
    <Navigation />
    {page !== "wrapped.html" && page !== "live.html" && page !== "speedrun-replay.html" &&
      <QueueNotice />}
    <RouteBoundary>
    <Suspense fallback={createPortal(<p className={s.wrap} role="status">Loading NoName…</p>, document.body)}>
      {speedruns || defense ? null : page === "wrapped.html" && Wrapped ? (
        <Wrapped />
      ) : runner ? (
        <Runner />
      ) : page === "tracker.html" ? (
        <Tracker />
      ) : page === "kicked.html" || page === "coolest-dude.html" ? (
        <Club honors={page === "coolest-dude.html"} />
      ) : page === "live.html" ? (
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
      {!speedruns && !defense && <InitialContent />}
    </Suspense>
    </RouteBoundary>
    {speedruns || defense ? (
      createPortal(
        <Directory />,
        document.getElementById(defense ? "page-footer" : "speedrun-footer")!,
      )
    ) : (
      <Directory />
    )}
  </QueryClientProvider>,
);
