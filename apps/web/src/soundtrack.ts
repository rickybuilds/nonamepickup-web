import downtown from "./downtown-walk.mp3";
import vintage from "./vintage-memories.mp3";

const tracks = [downtown, vintage];

export const credits = `Music · <a href="https://www.escp.space">Downtown Walk by | e s c p |</a>
(<a href="https://escp-music.bandcamp.com">Bandcamp</a>, FSM Team,
<a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>) ·
<a href="http://www.schematistmusic.com">Vintage Memories by Schematist</a>
(<a href="https://creativecommons.org/licenses/by/3.0/">CC BY 3.0</a>) ·
Royalty Free Music by <a href="https://www.free-stock-music.com">free-stock-music.com</a>`;

// A single streaming element keeps the playlist position through pauses and seeks.
// Web Audio sets the level even on phones that ignore HTMLMediaElement.volume.
export function soundtrack(button: HTMLButtonElement, scope: "wrapped" | "replay") {
  const key = "nn-music-muted-" + scope;
  const audio = new Audio();
  const events = new AbortController();
  const { signal } = events;
  let context: AudioContext | undefined;
  let gain: GainNode | undefined;
  let muted = false, active = false, blocked = false, index = 0, attempt = 0;
  let fade: number | undefined;
  try { muted = localStorage.getItem(key) === "1"; } catch { /* private browsing */ }

  function paint() {
    const off = muted || blocked;
    button.title = blocked ? "Play music" : muted ? "Unmute music" : "Mute music";
    button.setAttribute("aria-label", button.title);
    button.innerHTML = `<svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M11 4 5 9H2v6h3l6 5z"/><path d="${off ? "M16 9l6 6m0-6-6 6" : "M15 8q4 4 0 8m3-11q7 7 0 14"}"/></svg>`;
  }
  function sync(final = false) {
    const token = ++attempt;
    clearTimeout(fade);
    if (!active || muted || document.hidden) {
      if (blocked) { blocked = false; paint(); }
      if (final && gain && context && !audio.paused) {
        gain.gain.setTargetAtTime(0, context.currentTime, 0.18);
        fade = window.setTimeout(() => audio.pause(), 1000);
      } else audio.pause();
      return;
    }
    const failed = () => {
      if (token !== attempt) return;
      audio.pause();
      blocked = true;
      paint();
    };
    try {
      if (!context) {
        context = new AudioContext();
        gain = context.createGain();
        gain.gain.value = 0.15;
        context.createMediaElementSource(audio).connect(gain).connect(context.destination);
      }
      if (!gain) return;
      gain.gain.cancelScheduledValues(context.currentTime);
      gain.gain.value = 0.15;
      if (!audio.src) audio.src = tracks[index];
      Promise.all([context.resume(), audio.play()]).then(() => {
        if (token !== attempt) return;
        blocked = false;
        paint();
      }, failed);
    } catch { failed(); }
  }
  function unlock(event: Event) {
    if (button.contains(event.target as Node) || !active || muted) return;
    if (blocked || context?.state !== "running" || audio.paused) sync();
  }
  for (const type of ["click", "keydown", "touchend"])
    document.addEventListener(type, unlock, { capture: true, signal });
  document.addEventListener("visibilitychange", () => sync(), { signal });
  window.addEventListener("pagehide", () => audio.pause(), { signal });
  window.addEventListener("pageshow", event => { if (event.persisted) sync(); }, { signal });
  button.addEventListener("click", () => {
    muted = !blocked && !muted;
    blocked = false;
    try { localStorage.setItem(key, muted ? "1" : "0"); } catch { /* session only */ }
    paint();
    sync();
  }, { signal });
  audio.onended = () => {
    index = (index + 1) % tracks.length;
    audio.src = tracks[index];
    sync();
  };
  paint();
  return {
    setPlaying(value: boolean, final = false) {
      active = value;
      sync(final);
    },
    destroy() {
      ++attempt;
      clearTimeout(fade);
      events.abort();
      audio.onended = null;
      audio.pause();
      audio.removeAttribute("src");
      audio.load();
      void context?.close();
    },
  };
}

