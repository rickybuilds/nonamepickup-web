import { useEffect, useMemo, useRef, useState } from "react";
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

import { profile } from "./players";
import {
  archiveRoot,
  enabled,
  readWrapped,
  recapPath,
  useYears,
} from "./WrappedLaunch";
import { story, fortress, type Recap } from "./wrappedStory";
import h from "./home.module.css";
import s from "./wrapped.module.css";

const query = new URLSearchParams(location.search);
const requested = query.get("id") || "community";
const id = /^\d{1,20}$/.test(requested) ? requested : "community";
const community = id === "community";
const from = query.get("from") || "";
const player = community ? (/^\d{1,20}$/.test(from) ? from : "") : id;
const back = player ? profile(player) : "./";
const backLabel = player ? "Player profile" : "Home";

export default function Wrapped() {
  const years = useYears(id);
  const choices = years.data?.years || [];
  const year = query.get("year") || choices[0];
  const active = choices.includes(year);
  const path = archiveRoot + year + "/" + id;
  const { data, isPending, isError } = useQuery({
    queryKey: ["wrapped", year, id],
    enabled: active,
    retry: false,
    gcTime: 0,
    queryFn: ({ signal }) =>
      readWrapped<{ data: Recap }>(path + ".json", signal),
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
      {active && data && !isError ? (
        <Player
          key={String(data.data.elo.length > 0)}
          recap={data.data}
          card={path + ".png"}
          preview={!!years.data?.preview}
        />
      ) : (
        <section className={s.empty}>
          <h1>
            {loading
              ? "Loading the match tape…"
              : "This recap isn’t available."}
          </h1>
          {!loading && <a href={back}>Return to {backLabel.toLowerCase()}</a>}
        </section>
      )}
    </main>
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
  const { slides, period } = useMemo(() => story(recap, community), [recap]);
  const [i, set] = useState(0);
  const [playing, play] = useState(
    () => !matchMedia("(prefers-reduced-motion: reduce)").matches,
  );
  const [full, setFull] = useState(false);
  const [message, setMessage] = useState("");
  const stage = useRef<HTMLElement>(null),
    dialog = useRef<HTMLDialogElement>(null);
  const touch = useRef<{ x: number; y: number } | null>(null);
  const slide = slides[i],
    last = i === slides.length - 1;
  const duration = Math.max(
    8800,
    (slide.text.length + slide.detail.length) * 65,
  );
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
      setFull(!!document.fullscreenElement);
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
        dialog.current?.open ||
        e.altKey ||
        e.ctrlKey ||
        e.metaKey ||
        (e.target as HTMLElement).closest(
          "select,input,textarea,[contenteditable=true]",
        )
      )
        return;
      if (e.key === "ArrowRight") go(i + 1);
      if (e.key === "ArrowLeft") go(i - 1);
      if (e.key === "Home") go(0);
      if (e.key === "End") go(slides.length - 1);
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
    <section ref={stage} className={s.stage} aria-label="NoName Wrapped">
      <div className={s.track} key={i} aria-hidden="true">
        {slides.map((_, n) => (
          <span key={n}>
            {n <= i && (
              <b
                className={n === i && !last ? s.progress : ""}
                style={
                  {
                    "--duration": duration + "ms",
                    animationDuration: duration + "ms",
                    animationPlayState: playing ? "running" : "paused",
                  } as React.CSSProperties
                }
                onAnimationEnd={() => {
                  if (n === i && !last) go(i + 1);
                }}
              />
            )}
          </span>
        ))}
      </div>
      <div className={s.top}>
        <span>
          NN <em>//</em> WRAPPED {recap.period.year}
        </span>
        {preview && <small>Private preview</small>}
        {document.fullscreenEnabled && (
          <button
            aria-label="Toggle fullscreen"
            onClick={() =>
              full
                ? document.exitFullscreen()
                : stage.current?.requestFullscreen()
            }
          >
            {full ? <Minimize /> : <Maximize />}
          </button>
        )}
        <a href={back} aria-label={"Exit to " + backLabel}>
          <X />
        </a>
      </div>
      <div
        key={i}
        className={s.scene}
        data-cover={i === 0 || last}
        data-theme={i % 4}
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
            go(i + (dx < 0 ? 1 : -1));
        }}
      >
        <div
          className={s.art}
          data-paused={!playing}
          dangerouslySetInnerHTML={{ __html: fortress(i) }}
        />
        <article aria-live="polite">
          <span className={h.label}>{slide.tag}</span>
          <h1
            className={String(slide.headline).length > 12 ? s.long : undefined}
          >
            <Count value={String(slide.headline)} playing={playing} />
          </h1>
          <h2>{slide.subtitle}</h2>
          <p>{slide.text}</p>
          {slide.detail && <p>{slide.detail}</p>}
          {slide.extra && (
            <div
              className={s.extra}
              dangerouslySetInnerHTML={{ __html: slide.extra }}
            />
          )}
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
            aria-label={last ? "Replay" : "Next slide"}
            onClick={() => go(i + 1)}
          >
            {last ? <RotateCcw /> : <ChevronRight />}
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
