import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { MapImage } from "./Results";
import { date, signed, type Standing } from "./players";
import s from "./players.module.css";

type Game = Standing["recent_form"][number];
export function RecentGames({ name, games }: { name: string; games: Game[] }) {
  const [preview, show] = useState<{ game: Game; rect: DOMRect } | null>(null);
  useEffect(() => {
    if (!preview) return;
    const close = () => show(null);
    const escape = (e: KeyboardEvent) => {
      if (e.key === "Escape") close();
    };
    window.addEventListener("scroll", close, true);
    window.addEventListener("resize", close);
    window.addEventListener("keydown", escape);
    return () => {
      window.removeEventListener("scroll", close, true);
      window.removeEventListener("resize", close);
      window.removeEventListener("keydown", escape);
    };
  }, [preview]);
  const game = preview?.game;
  return (
    <div className={s.form}>
      {games.map((f, i) => {
        const content = <>{f.result}{f.is_mvp && <sup>★</sup>}</>;
        if (!f.match_id) return <span key={i} data-result={f.result}>{content}</span>;
        const open = (el: HTMLElement) => show({ game: f, rect: el.getBoundingClientRect() });
        return (
          <a key={f.match_id} data-result={f.result}
            href={"match.html?id=" + encodeURIComponent(f.match_id)}
            aria-label={[
              name, f.result, f.map_name, f.match_id,
              f.score_blue != null && f.score_red != null && `Blue ${f.score_blue} Red ${f.score_red}`,
              f.created_at && date(f.created_at),
              f.delta != null && signed(f.delta) + " Elo",
              f.is_mvp && "MVP",
            ].filter(Boolean).join(", ")}
            onPointerEnter={e => { if (e.pointerType !== "touch") open(e.currentTarget); }}
            onPointerLeave={() => show(null)}
            onFocus={e => open(e.currentTarget)} onBlur={() => show(null)}
          >{content}</a>
        );
      })}
      {preview && game && createPortal(
        <div className={s.gamePreview} aria-hidden="true" style={{
          left: Math.max(8, Math.min(preview.rect.left - 106, window.innerWidth - 244)),
          ...(preview.rect.top > window.innerHeight / 2
            ? { bottom: window.innerHeight - preview.rect.top + 10 }
            : { top: preview.rect.bottom + 10 }),
        }}>
          {game.map_name && <MapImage name={game.map_name} />}
          <b>{game.map_name} · #{game.match_id}</b>
          {game.score_blue != null && game.score_red != null &&
            <span>Blue {game.score_blue} – {game.score_red} Red</span>}
          <span>{game.created_at && date(game.created_at)} {game.delta != null && " · " + signed(game.delta) + " Elo"} {game.is_mvp && "★ MVP"}</span>
        </div>, document.body
      )}
    </div>
  );
}
