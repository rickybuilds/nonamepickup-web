import "../../../assets/css/speedrun-replay.css";
import "./speedReplay.css";
import "../../../assets/js/speedrun-replay.js";

// Keep the same live rows when rotating a phone. The compact HUD only fits the clock.
const compact = window.matchMedia("(max-width: 760px)");
const timing = document.querySelector<HTMLElement>(".replay-timing-mini")!;
const mobileSplits = document.getElementById("mobile-splits")!;
const splits = timing.querySelectorAll(".replay-timing-mini-heading, .replay-mini-splits-table");

function placeSplits() {
  mobileSplits.hidden = !compact.matches;
  const target = compact.matches ? mobileSplits : timing;
  splits.forEach((element) => target.append(element));
}

compact.addEventListener("change", placeSplits);
placeSplits();
