import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  Download,
  Maximize,
  Minimize,
  Pause,
  Play,
  RotateCcw,
  Share2,
  X,
} from "lucide-react";

import { Welcome, Support, memory, ReviewDesk, MessagePreview, review } from "./Premiere";
import launch from "./premiere.module.css";
import { soundtrack, credits } from "./soundtrack";
import { profile, useData, type Identity } from "./players";
import { Avatar, SupporterGem } from "./PlayerUI";
import {
  archiveRoot,
  enabled,
  readWrapped,
  recapPath,
  useYears,
} from "./WrappedLaunch";
import { names as weaponNames } from "./weaponNames";
import { served, story, fortress, personalCover, type Recap } from "./wrappedStory";
import h from "./home.module.css";
import s from "./wrapped.module.css";

const query = new URLSearchParams(location.search);
const requested = query.get("id") || "community";
const id = /^\d{1,20}$/.test(requested) ? requested : "community";
const community = id === "community";
const from = query.get("from") || "";
const player = community ? (/^\d{1,20}$/.test(from) ? from : "") : id;
const journey = query.get("journey") === "1" && query.get("year") === "2026" && !!player;
const nextRecap = recapPath(player, "2026") + "&journey=1&personal=1";
const back = player ? profile(player) : "./";
const backLabel = player ? "Player profile" : "Home";

export default function Wrapped() {
  const [welcome, setWelcome] = useState(journey && !community && !query.has("personal"));
  const years = useYears(id);
  const choices = years.data?.years || [];
  const year = query.get("year") || choices[0];
  const active = choices.includes(year);
  const path = archiveRoot + year + "/" + id;
  const { data, isPending, isError } = useQuery({
    queryKey: ["wrapped", year, id],
    enabled: active,
    refetchInterval: years.data?.preview ? 45000 : false,
    retry: false,
    gcTime: 0,
    queryFn: ({ signal }) =>
      readWrapped<{ data: Recap; version?: string }>(path + ".json", signal),
  });
  const loading = enabled && (years.isPending || (active && isPending));
  return (
    <main className={h.wrap}>
      <div className={s.archive}>
        <a href={back}>
          <ArrowLeft size={17} />
          {backLabel}
        </a>
        {choices.length > 0 && (
          <>
            {!community && (
              <a
                href={
                  recapPath("community", active ? year : choices[0]) +
                  "&from=" +
                  id
                }
              >
                Community
              </a>
            )}
            <label>
              Archive{" "}
              <select
                aria-label="Wrapped year"
                value={active ? year : ""}
                onChange={(e) =>
                  location.assign(
                    recapPath(id, e.target.value) +
                      (community && player ? "&from=" + player : ""),
                  )
                }
              >
                {!active && (
                  <option disabled value="">
                    Choose year
                  </option>
                )}
                {choices.map((y) => (
                  <option key={y}>{y}</option>
                ))}
              </select>
            </label>
          </>
        )}
      </div>
      {review && query.has("rehearse") && years.data?.preview ? <ReviewDesk /> : active && data && !isError ? (
        review && journey && !community && query.has("invite") && years.data?.preview ? <MessagePreview id={player} recap={data.data} /> :
        welcome ? <Welcome name={data.data.name} id={player} start={() => setWelcome(false)} /> :
        <Player
          key={String(data.data.elo.length > 0)}
          recap={data.data}
          card={path + ".png" + (data.version ? "?v=" + data.version : "")}
          preview={!!years.data?.preview}
        />
      ) : (
        <section className={s.empty}>
          <h1>
            {loading
              ? "Loading the match tape…"
              : "This recap isn’t available."}
          </h1>
          {!loading && journey && !community && <p><a href="wrapped.html?year=2026">Watch the community recap instead →</a></p>}
          {!loading && <a href={back}>Return to {backLabel.toLowerCase()}</a>}
        </section>
      )}
    </main>
  );
}

function PlayerCover({ name, playing }: { name: string; playing: boolean }) {
  const { data } = useData<Pick<Identity, "avatarfull" | "avatarmedium">>(
    "steam/profile/" + encodeURIComponent(id),
  );
  return (
    <div className={s.playerCover}>
      <div className={s.portrait}>
        <Avatar person={{ id, ...data }} name={name} />
      </div>
      <Headline value={name} playing={playing} playerId={id} />
    </div>
  );
}

function Headline({ value, playing, playerId }: { value: string; playing: boolean; playerId?: string }) {
  const [prefix, map] = value.split("\n");
  const main = map || value;
  const heading = useRef<HTMLHeadingElement>(null);
  const measure = useRef<HTMLSpanElement>(null);

  useLayoutEffect(() => {
    const box = heading.current!;
    const sample = measure.current!;
    // Measure the final value at full size so animated counts stay steady.
    function fit() {
      const scale = Math.min(
        1,
        (box.clientWidth - 4) / Math.max(1, sample.scrollWidth),
      );
      if (scale > 0) box.style.setProperty("--headline-scale", String(scale));
    }
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(box);
    observer.observe(sample);
    document.fonts.addEventListener("loadingdone", fit);
    return () => {
      observer.disconnect();
      document.fonts.removeEventListener("loadingdone", fit);
    };
  }, [value]);

  return (
    <h1 ref={heading} className={map ? s.scoreTitle : undefined}>
      {map && <span>{prefix} </span>}
      <span ref={measure} className={s.measure} aria-hidden="true">
        {main}{playerId && <SupporterGem id={playerId} />}
      </span>
      <span className={s.fitted}>
        <Count value={main} playing={playing} />{playerId && <SupporterGem id={playerId} />}
      </span>
    </h1>
  );
}

function StreakTable({ rows, wins, pause }: {
  rows: NonNullable<Recap["streakGames"]>["wins"];
  wins: boolean;
  pause: () => void;
}) {
  if (!rows?.length) return null;
  return (
    <div className={s.streaks}>
      <div>{rows.length > 5 ? "Scroll for all " + rows.length + " games · " : ""}Your score first</div>
      <div className={s.streakList} tabIndex={0}
        onScroll={pause} onFocus={pause}>
        <table aria-label={wins ? "Longest winning streak" : "Longest losing streak"}>
          <tbody>{rows.map(([id, day, map, own, other], index) => (
            <tr key={id}>
              <td>{index + 1}</td>
              <td><time dateTime={day}>{day.slice(5).replace("-", "/")}</time></td>
              <th scope="row"><a target="_blank" rel="noopener"
                href={"match.html?id=" + encodeURIComponent(id)}>{map} ↗</a></th>
              <td>{own == null || other == null ? "—" : own + "–" + other}</td>
            </tr>
          ))}</tbody>
        </table>
      </div>
    </div>
  );
}

function Count({ value, playing }: { value: string; playing: boolean }) {
  const [text, change] = useState(value);
  useEffect(() => {
    if (
      !playing ||
      !/^\d[0-9,]*$/.test(value) ||
      matchMedia("(prefers-reduced-motion: reduce)").matches
    ) {
      change(value);
      return;
    }
    const start = performance.now(),
      total = Number(value.replaceAll(",", ""));
    let frame = 0;
    function tick(now: number) {
      const fraction = Math.min(1, (now - start) / 760);
      change(
        Math.round(total * (1 - (1 - fraction) ** 3)).toLocaleString("en-US"),
      );
      if (fraction < 1) frame = requestAnimationFrame(tick);
    }
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [value, playing]);
  return <>{text}</>;
}

function Player({
  recap,
  card,
  preview,
}: {
  recap: Recap;
  card: string;
  preview: boolean;
}) {
  const { slides, period } = useMemo(
    () => story(recap, community, weaponNames),
    [recap],
  );
  const bookmark = player + (community ? ".server" : ".personal");
  const [position, set] = useState(() => {
    const saved = journey ? Number(memory(bookmark)) : 0;
    return Number.isInteger(saved) && saved > 0 && saved < slides.length ? saved : 0;
  });
  const i = Math.min(position, slides.length - 1);
  if (position !== i) set(i);
  const [playing, play] = useState(
    () => !matchMedia("(prefers-reduced-motion: reduce)").matches,
  );
  const [full, setFull] = useState(false);
  const [expanded, setExpanded] = useState(false);

  const stage = useRef<HTMLElement>(null),
    dialog = useRef<HTMLDialogElement>(null);

  async function toggleScreen() {
    const viewer = stage.current;
    if (!viewer) return;
    if (expanded) {
      setExpanded(false);
    } else if (document.fullscreenElement === viewer) {
      await document.exitFullscreen();
    } else {
      // Embedded browsers can advertise fullscreen support but deny the request.
      try {
        await viewer.requestFullscreen();
      } catch {
        setExpanded(true);
      }
    }
  }
  const [message, setMessage] = useState("");
  const touch = useRef<{ x: number; y: number } | null>(null);
  const slide = slides[i],
    last = i === slides.length - 1;
  const streak = slide.tag === "Momentum" ? "wins" :
    slide.tag === "The streak breaker" || slide.tag === "Tough stretch" ? "losses" : null;
  useEffect(() => {
    if (Number(recap.period.year) !== 2026) return;
    if (last && !community) memory("explore", "yes");
    if (!journey) return;
    if (last && community) memory(player + ".community", "done");
    if (memory(bookmark) !== "done") memory(bookmark, last ? "done" : String(i));
  }, [i, last, bookmark, recap.period.year]);
  const musicButton = useRef<HTMLButtonElement>(null);
  const music = useRef<ReturnType<typeof soundtrack> | null>(null);
  useEffect(() => {
    const player = soundtrack(musicButton.current!);
    music.current = player;
    return () => player.destroy();
  }, []);
  useEffect(() => music.current?.setPlaying(playing && !last, last), [playing, last]);
  const finePrint = slide.headline === "The fine print";
  const duration = Math.max(
    8800,
    (slide.subtitle.length + slide.text.length + slide.detail.length +
      slide.extra.replace(/<[^>]+>/g, " ").trim().length) * 65 + (finePrint ? 5000 : 0),
  );
  // One clock owns both the fill and the transition. Retire it before
  // the next slide paints, including when the viewer moves backwards.
  const fill = useRef<HTMLElement>(null);
  const clock = useRef<Animation | null>(null);
  useLayoutEffect(() => {
    if (last || !fill.current) return;
    const timer = fill.current.animate(
      [{ transform: "scaleX(0)" }, { transform: "scaleX(1)" }],
      { duration, fill: "both" },
    );
    clock.current = timer;
    timer.onfinish = () => {
      if (clock.current !== timer || timer.playState !== "finished") return;
      touch.current = null;
      set((current) => (current === i ? i + 1 : current));
      if (i + 1 === slides.length - 1) play(false);
    };
    return () => {
      clock.current = null;
      timer.onfinish = null;
      timer.cancel();
    };
  }, [i, duration, last, slides.length]);
  useLayoutEffect(() => {
    if (playing) clock.current?.play();
    else clock.current?.pause();
  }, [playing, i, duration, last, slides.length]);
  const canonical = new URL(
    recapPath(id, String(recap.period.year)),
    location.href,
  ).href;
  function go(n: number) {
    if (n >= slides.length) {
      set(0);
      play(true);
      return;
    }
    touch.current = null;
    set(Math.max(0, n));
    if (n === slides.length - 1) play(false);
  }
  function toggle() {
    if (last) go(slides.length);
    else play((v) => !v);
  }
  useEffect(() => {
    document.title =
      recap.name + " · Wrapped " + recap.period.year + " · NoName";
    function visibility() {
      if (document.hidden) play(false);
    }
    function screen() {
      setFull(document.fullscreenElement === stage.current);
    }
    document.addEventListener("visibilitychange", visibility);
    document.addEventListener("fullscreenchange", screen);
    return () => {
      document.removeEventListener("visibilitychange", visibility);
      document.removeEventListener("fullscreenchange", screen);
    };
  }, [recap]);
  useEffect(() => {
    function keys(e: KeyboardEvent) {
      if (
        document.querySelector("dialog[open]") ||
        e.defaultPrevented ||
        (e.target !== document.body && !stage.current?.contains(e.target as Node)) ||
        e.altKey ||
        e.ctrlKey ||
        e.metaKey ||
        (e.target as HTMLElement).closest(
          "select,input,textarea,[contenteditable=true]",
        )
      )
        return;
      if (e.key === "Escape") setExpanded(false);
      if (e.key === "ArrowRight" && !last) go(i + 1);
      if (e.key === "ArrowLeft") go(i - 1);
      if (e.key === "Home") {
        e.preventDefault();
        go(0);
      }
      if (e.key === "End") {
        e.preventDefault();
        go(slides.length - 1);
      }
      if (e.key === " " && !(e.target as HTMLElement).closest("button")) {
        e.preventDefault();
        toggle();
      }
    }
    window.addEventListener("keydown", keys);
    return () => window.removeEventListener("keydown", keys);
  });
  async function share() {
    try {
      if (navigator.share) {
        await navigator.share({ title: document.title, url: canonical });
        return;
      }
      await navigator.clipboard.writeText(canonical);
      setMessage("Link copied");
    } catch {
      setMessage("Use the address bar to copy this link.");
    }
  }
  return (
    <section
      ref={stage}
      className={s.stage}
      data-expanded={expanded || undefined}
      aria-label="NoName Wrapped"
    >
      <div className={s.track} aria-hidden="true">
        {slides.map((_, n) => (
          <span key={n}>
            {n <= i && <b ref={n === i && !last ? fill : undefined} />}
          </span>
        ))}
      </div>
      <div className={s.top}>
        <span>
          NN <em>//</em> WRAPPED {recap.period.year}
        </span>
        {journey && community && !last ?
          <a href={nextRecap} aria-label="Skip to my Wrapped">Skip</a> :
          preview && <small>Private preview</small>}
        <button type="button" ref={musicButton} aria-label="Music" />
        <button
          aria-label={full || expanded ? "Exit fullscreen" : "Enter fullscreen"}
          onClick={toggleScreen}
        >
          {full || expanded ? <Minimize /> : <Maximize />}
        </button>
        <a href={back} aria-label={"Exit to " + backLabel}>
          <X />
        </a>
      </div>
      <div
        key={"scene-" + i}
        className={s.scene}
        data-cover={i === 0}
        data-streak={!!streak && !!recap.streakGames}
        data-theme={i % 4}
        onScroll={(e) => {
          // Hold the timer while reading longer slides without cutting the music.
          if (e.currentTarget.scrollTop > 0) clock.current?.pause();
          else if (playing && !last) clock.current?.play();
        }}
        onTouchCancel={() => {
          touch.current = null;
        }}
        onTouchStart={(e) => {
          const t = e.touches[0];
          touch.current = { x: t.clientX, y: t.clientY };
        }}
        onTouchEnd={(e) => {
          const t = e.changedTouches[0],
            p = touch.current;
          if (!p) return;
          touch.current = null;
          const dx = t.clientX - p.x;
          if (
            Math.abs(dx) > 50 &&
            Math.abs(dx) > 1.5 * Math.abs(t.clientY - p.y)
          )
            go(Math.min(slides.length - 1, i + (dx < 0 ? 1 : -1)));
        }}
      >
        <div
          className={s.art}
          data-dense={i > 0 && Boolean(slide.extra || streak)}
          data-paused={!playing}
          dangerouslySetInnerHTML={{
            __html: i === 0 && !community ? personalCover : fortress(
              i,
              slide.headline,
              slide.tag.startsWith("NoName Awards"),
            ),
          }}
        />
        <article aria-live="polite">
          <span className={h.label}>{slide.tag}</span>
          {i === 0 && !community ? (
            <PlayerCover name={recap.name} playing={playing} />
          ) : (
            <Headline value={String(slide.headline)} playing={playing} />
          )}
          <h2>{slide.subtitle}</h2>
          {slide.text && <p>{slide.text}</p>}
          {slide.detail && <p>{slide.detail}</p>}
          {community && slide.tag === "Time served" && recap.jailRows && (
            <div className={s.streaks}>
              {recap.jailRows.length > 4 && <div>Scroll for all {recap.jailRows.length} players</div>}
              <div className={s.streakList + " " + s.jailList} tabIndex={0}
                onScroll={() => play(false)} onFocus={() => play(false)}>
                <table aria-label="Recorded jail stays in 2026">
                  <thead><tr><th>Player</th><th>Stays</th><th>Time served</th></tr></thead>
                  <tbody>{recap.jailRows.map((row, index) => (
                    <tr key={index}>
                      <th scope="row">{row.name}</th>
                      <td>{row.stays}</td>
                      <td>{served(row.seconds)}</td>
                    </tr>
                  ))}</tbody>
                </table>
              </div>
            </div>
          )}
          {streak && (
            <StreakTable rows={recap.streakGames?.[streak]} wins={streak === "wins"} pause={() => play(false)} />
          )}
          {finePrint && (
            <small className={s.musicCredits} dangerouslySetInnerHTML={{ __html: credits }} />
          )}
          {slide.extra && (
            <div
              className={s.extra}
              dangerouslySetInnerHTML={{ __html: slide.extra }}
            />
          )}
          {last && community && journey && (
            <div className={launch.actions}><a href={nextRecap}>Play my Wrapped →</a></div>
          )}
          {last && !community && <>
            <p>Thanks for playing. See you in 2027!</p>
            <div className={launch.actions}>
              <a href="leaderboard.html">Explore player recaps</a>
              <a href="./">Explore the new site</a>
              <Support />
            </div>
          </>}
        </article>
      </div>
      <div className={s.bottom}>
        <small>{period}</small>
        <div className={s.controls}>
          <button
            disabled={!i}
            onClick={() => go(i - 1)}
            aria-label="Previous slide"
          >
            <ChevronLeft />
          </button>
          <button className={s.primary} onClick={toggle}>
            {last ? <RotateCcw /> : playing ? <Pause /> : <Play />}
            {last ? "Replay" : playing ? "Pause" : "Play"}
          </button>
          <button
            aria-label="Next slide"
            disabled={last}
            onClick={() => go(i + 1)}
          >
            <ChevronRight />
          </button>
          <span>
            {i + 1} / {slides.length}
          </span>
          <button
            onClick={() => {
              play(false);
              dialog.current?.showModal();
            }}
          >
            <Share2 />
            Card
          </button>
        </div>
      </div>
      <dialog ref={dialog} className={s.dialog}>
        <button aria-label="Close" onClick={() => dialog.current?.close()}>
          <X />
        </button>
        <img src={card} loading="lazy" alt={recap.name + " Wrapped summary"} />
        <div className={s.controls}>
          <a
            href={card}
            download={"NoName-" + recap.period.year + "-" + id + ".png"}
          >
            <Download />
            Save PNG
          </a>
          {!preview && (
            <button onClick={share}>
              <Share2 />
              Share link
            </button>
          )}
        </div>
        <small>
          {preview ? "Private preview · public sharing disabled" : message}
        </small>
      </dialog>
    </section>
  );
}
