import { soundtrack, credits } from "./soundtrack";

// Keep the replay renderer in charge of coordinates, timing and player selection.
export function prepareVision(
  host: HTMLElement,
  compare: HTMLAnchorElement,
  scroll = true,
) {
  const find = (selector: string) => host.querySelector<HTMLElement>(selector)!;
  const toolbar = find(".playback-toolbar");
  const layers = find(".stage-tools");
  const frame = find(".map-frame");
  const score = find("#scoreboard");
  const sidebar = find("aside");
  const controls = document.createElement("div");
  controls.className = "vision-controls";
  controls.innerHTML = `<button type="button" id="zoom-out" aria-label="Zoom out">−</button><button type="button" id="zoom-in" aria-label="Zoom in">+</button><button type="button" data-settings aria-expanded="false" aria-controls="vision-settings">Layers</button><button type="button" data-full>Full screen</button>`;
  const settings = document.createElement("div");
  settings.id = "vision-settings";
  settings.hidden = true;
  const dock = document.createElement("button");
  dock.type = "button";
  dock.textContent = "Float scoreboard";
  dock.onclick = () => {
    const floating = score.parentElement === frame;
    if (floating) sidebar.prepend(score);
    else frame.append(score);
    dock.textContent = floating ? "Float scoreboard" : "Dock scoreboard";
  };
  sidebar.prepend(score);
  controls.prepend(find("#reset-view"));
  controls.querySelector("#zoom-in")!.before(find("#zoom-level"));
  settings.append(layers, dock, find(".playback-reload"), compare);
  const button = document.createElement("button");
  button.type = "button";
  controls.insertBefore(button, controls.querySelector("[data-full]"));
  const info = document.createElement("small");
  info.innerHTML = credits;
  settings.append(info);
  toolbar.after(settings);
  toolbar.append(controls);
  const toggle = find("[data-settings]");
  toggle.onclick = () => {
    settings.hidden = !settings.hidden;
    toggle.setAttribute("aria-expanded", String(!settings.hidden));
  };
  const full = find("[data-full]");
  const update = () => {
    full.textContent =
      document.fullscreenElement === host ||
      host.classList.contains("vision-focus")
        ? "Exit full screen"
        : "Full screen";
  };
  host.onfullscreenchange = update;
  full.onclick = async () => {
    if (document.fullscreenElement === host) await document.exitFullscreen();
    else if (host.classList.contains("vision-focus"))
      host.classList.remove("vision-focus");
    else {
      try {
        await host.requestFullscreen();
      } catch {
        host.classList.add("vision-focus");
      }
    }
    update();
  };
  host.onkeydown = (e) => {
    if (e.key === "Escape") {
      host.classList.remove("vision-focus");
      update();
    }
  };
  if (scroll) host.scrollIntoView({ block: "start" });
  return soundtrack(button, "replay");
}
