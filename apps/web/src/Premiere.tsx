import { useEffect, useRef, useState } from "react";
import { Heart } from "lucide-react";
import s from "./premiere.module.css";

export const review = import.meta.env.VITE_WRAPPED === "review";
export const publicSeason = import.meta.env.VITE_WRAPPED === "true";
export const premiere = review || publicSeason;
export const support = "https://ko-fi.com/nonamepickups";

export function memory(key: string, value?: string) {
  try {
    if (value !== undefined) localStorage.setItem("nn26." + key, value);
    return localStorage.getItem("nn26." + key);
  } catch {
    return null;
  }
}
export function invitation(id: string) {
  return "wrapped.html?year=2026&id=" + id + "&journey=1";
}
type InviteRecap = {
  name: string;
  stats: {
    games: number;
    wins?: number;
    losses?: number;
    ties?: number;
    seconds?: number;
  };
  social?: { mapsgames?: [string, ...number[]] };
};

export function MessagePreview({
  recap,
  id,
}: {
  recap: InviteRecap;
  id: string;
}) {
  const { games, wins = 0, losses = 0, ties = 0, seconds = 0 } = recap.stats;
  return (
    <section className={s.panel}>
      <small>PRIVATE REHEARSAL // MESSAGE PREVIEW ONLY · NOTHING SENT</small>
      {games > 0 && games === wins + losses + ties ? (
        <>
          <h1>{recap.name}, your 2026 Wrapped is here!</h1>
          <p>
            You played the pickups. You captured the flags. You blamed the bot.
            We kept the receipts.
          </p>
          <p>
            <strong>
              {games} {games === 1 ? "pickup" : "pickups"}
            </strong>{" "}
            · {wins} W / {losses} L / {ties} T
            {!!seconds && " · " + (seconds / 3600).toFixed(1) + " hours logged"}
          </p>
          {recap.social?.mapsgames?.[0] && (
            <p>Most played map · {recap.social.mapsgames[0]}</p>
          )}
          <p>
            Thanks for making NoName what it is. See you in the flag room in
            2027. ❤️
          </p>
          <div className={s.actions}>
            <a href={invitation(id)}>Watch my Wrapped</a>
          </div>
        </>
      ) : (
        <p role="alert">
          The record does not reconcile. Delivery would be held.
        </p>
      )}
      <details>
        <summary>Launch announcement preview</summary>
        <p>
          <strong>NoName Wrapped 2026 is here.</strong> We said we were keeping
          track. Here are the receipts.
        </p>
        <p>
          Relive the records, rivalries and late nights on the new site. Use
          !wrapped for your own recap. Thanks for another year of pickups. ❤️
        </p>
      </details>
      <p>
        <a href="wrapped.html?rehearse=1">Back to rehearsal desk</a>
      </p>
    </section>
  );
}

export function ReviewDesk() {
  const [id, setId] = useState("");
  return (
    <section className={s.panel}>
      <small>PRIVATE REHEARSAL // 2026</small>
      <h1>Rehearse the premiere</h1>
      <p>
        Use your Discord user ID to preview the message and open the invitation.
        Reset only clears this browser’s saved journey for that ID and the
        profile shortcut.
      </p>
      <form
        className={s.actions}
        onSubmit={(event) => {
          event.preventDefault();
          location.assign(invitation(id) + "&invite=1");
        }}
      >
        <input
          aria-label="Discord user ID"
          placeholder="Discord user ID"
          inputMode="numeric"
          pattern="[0-9]{15,20}"
          required
          value={id}
          onChange={(e) => setId(e.target.value.trim())}
        />
        <button>Preview invitation</button>
        <button
          type="button"
          disabled={!/^\d{15,20}$/.test(id)}
          onClick={() => {
            for (const key of ["community", "personal", "server"])
              memory(id + "." + key, "");
            memory("explore", "");
            location.assign(invitation(id) + "&invite=1");
          }}
        >
          Reset and start over
        </button>
      </form>
      <p>
        <a href="./">Preview homepage and countdown →</a>
      </p>
      <p>
        Use the private Discord channel to preview your delivery. This screen
        never sends messages. Ko-fi is a real payment service.
      </p>
      <Support />
    </section>
  );
}

export function Welcome({
  name,
  id,
  start,
}: {
  name: string;
  id: string;
  start: () => void;
}) {
  const completed = memory(id + ".community") === "done";
  const personal = memory(id + ".personal");
  const done = personal === "done";
  const community =
    "wrapped.html?year=2026&id=community&from=" + id + "&journey=1";
  return (
    <section className={s.panel}>
      <small>
        {review ? "PRIVATE REHEARSAL  //  " : ""}NONAME PUGS // 2026
      </small>
      <h1>
        {done ? "Welcome back, " : "This one's yours, "}
        <em>{name}</em>
      </h1>
      <p>You played the pickups. You captured the flags. You blamed the bot.</p>
      <p>
        {done
          ? "Replay your year or explore the other players’ recaps."
          : personal
            ? "Pick up where you left off in your personal recap."
            : completed
              ? "You’ve seen the server’s year. Now it’s your turn."
              : "Start with the whole server’s year, then see your own records and rivalries."}{" "}
        Music plays at 15%. You can mute it any time.
      </p>
      <div className={s.actions}>
        {completed || personal ? (
          <>
            <button onClick={start}>
              {done
                ? "Replay my Wrapped"
                : personal
                  ? "Resume my Wrapped"
                  : "Play my Wrapped"}
            </button>
            <a href={community}>Watch the community recap</a>
          </>
        ) : (
          <>
            <a href={community}>
              {memory(id + ".server") ? "Resume" : "Start"} NoName Wrapped →
            </a>
            <button onClick={start}>Skip to my Wrapped</button>
          </>
        )}
        {done && <a href="leaderboard.html">Explore player recaps</a>}
      </div>
    </section>
  );
}

export function Support({ floating = false }: { floating?: boolean }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);
  const [loadWidget, setLoadWidget] = useState(!review);
  useEffect(() => {
    if (open) dialog.current?.showModal();
  }, [open]);
  return (
    <>
      <button
        type="button"
        className={floating ? s.float : s.support}
        aria-label="Support NoName on Ko-fi"
        onClick={() => setOpen(true)}
      >
        <Heart size={18} aria-hidden="true" /> <span>Support NoName</span>
      </button>
      {open && (
        <dialog
          className={s.dialog}
          ref={dialog}
          onClose={() => {
            setOpen(false);
            setLoadWidget(!review);
          }}
          aria-label="Support NoName"
        >
          <button onClick={() => dialog.current?.close()}>Close ×</button>
          <h2>Keep NoName running in 2027</h2>
          <p>Help cover servers and development. Playing is always free.</p>
          <p>
            Check your choice of one-time or monthly support before paying.
            Ko-fi may preselect monthly.
          </p>
          {review && !loadWidget && (
            <button type="button" onClick={() => setLoadWidget(true)}>
              Show real Ko-fi form
            </button>
          )}
          <a href={support} target="_blank" rel="noopener noreferrer">
            Open Ko-fi in a new tab ↗
          </a>
          {loadWidget && (
            <iframe
              title="NoName Pickups Ko-fi donation widget"
              referrerPolicy="no-referrer"
              src="https://ko-fi.com/nonamepickups/?hidefeed=true&widget=true&embed=true"
            />
          )}
        </dialog>
      )}
    </>
  );
}

export function SeasonBanner() {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    if (!review) return;
    const timer = window.setInterval(() => setNow(Date.now()), 60000);
    return () => clearInterval(timer);
  }, []);
  const minutes = Math.ceil(
    (Date.parse("2027-01-01T00:00:00-05:00") - now) / 60000,
  );
  const countdown =
    minutes > 0
      ? Math.floor(minutes / 1440) +
        "d " +
        (Math.floor(minutes / 60) % 24) +
        "h " +
        (minutes % 60) +
        "m until the season closes"
      : "Season closed · final stats pending";
  if (!premiere) return null;
  return (
    <aside className={s.band}>
      <div>
        <strong>
          {review
            ? "Wrapped 2026 · " + countdown
            : "Keep NoName running in 2027"}
        </strong>
        <p>
          {review
            ? "Watch for the premiere in Discord."
            : "Optional contributions help cover servers and development."}
        </p>
      </div>
      <Support />
    </aside>
  );
}
