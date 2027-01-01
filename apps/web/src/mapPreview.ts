import s from "./home.module.css";

const images = import.meta.glob<string>("../../../assets/images/maps/*.webp", {
  eager: true,
  import: "default",
});
const screenshots = new Map<string, string>();
const latestBeta = new Map<string, { version: number; src: string }>();
const betaSuffix = /_b(\d+)[a-z0-9_-]*$/;
export const noMap = images["../../../assets/images/maps/NoMap.webp"];

for (const [path, src] of Object.entries(images)) {
  if (src === noMap) continue;
  const name = path.slice(path.lastIndexOf("/") + 1, -5).toLowerCase();
  screenshots.set(name, src);
  const beta = betaSuffix.exec(name);
  if (!beta) continue;
  const base = name.slice(0, beta.index);
  const version = Number(beta[1]);
  if (version >= (latestBeta.get(base)?.version ?? 0)) latestBeta.set(base, { version, src });
}

export function mapScreenshot(map: string) {
  const name = map.trim().toLowerCase();
  const base = name.replace(betaSuffix, "");
  return screenshots.get(name) ?? (base !== name
    ? latestBeta.get(base)?.src ?? screenshots.get(base)
    : undefined);
}

// Share one floating preview across React pages and the timer's dynamic rows.
let dismiss: (() => void) | undefined;
document.addEventListener("pointerover", (event) => {
  const image = event.target;
  if (!(image instanceof HTMLImageElement) || !image.dataset.mapPreview ||
      event.pointerType === "touch" || !image.naturalWidth ||
      image.currentSrc.endsWith("/NoMap.webp")) return;

  dismiss?.();
  const rect = image.getBoundingClientRect();
  const gap = 12;
  const viewport = document.documentElement;
  const right = viewport.clientWidth - rect.right;
  const left = rect.left;
  const beside = Math.max(left, right) >= 344;
  const below = viewport.clientHeight - rect.bottom;
  const width = Math.min(420, (beside ? Math.max(left, right) : viewport.clientWidth) - 2 * gap);
  const height = (beside ? viewport.clientHeight : Math.max(rect.top, below)) - 2 * gap;
  const h = Math.min(height, width * image.naturalHeight / image.naturalWidth);
  if (width <= rect.width || h <= rect.height) return;

  const preview = document.createElement("img");
  preview.className = s.mapPreview;
  preview.alt = "";
  preview.src = image.currentSrc;
  preview.style.width = width + "px";
  preview.style.height = h + "px";
  document.body.append(preview);
  const clamp = (value: number, limit: number) => Math.max(gap, Math.min(value, limit - gap));
  const x = beside
    ? right >= left ? rect.right + gap : left - width - gap
    : clamp(left + (rect.width - width) / 2, viewport.clientWidth - width);
  const y = beside
    ? clamp(rect.top + (rect.height - h) / 2, viewport.clientHeight - h)
    : below >= rect.top ? rect.bottom + gap : rect.top - h - gap;
  preview.style.left = x + "px";
  preview.style.top = y + "px";

  const controller = new AbortController();
  const options = { signal: controller.signal, capture: true };
  const close = () => {
    controller.abort();
    preview.remove();
    dismiss = undefined;
  };
  dismiss = close;
  image.addEventListener("pointerleave", close, options);
  window.addEventListener("pointerdown", close, options);
  window.addEventListener("scroll", close, options);
  window.addEventListener("resize", close, options);
  window.addEventListener("blur", close, options);
  window.addEventListener("keydown", e => {
    if (e.key === "Escape") close();
  }, options);
});
