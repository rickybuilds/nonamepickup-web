import playerStyles from "./players.module.css";
import { mapScreenshot } from "./mapPreview";
// Provide only the helpers used by the shared timer UI.
const supporters = new Set<string>();
Object.assign(window, {
  nnHelpers: {
    async loadSupporters() {
      try {
        const response = await fetch("/api/supporters", {
          credentials: "omit",
          signal: AbortSignal.timeout(3500),
        });
        if (response.ok)
          for (const id of (await response.json()).supporters ?? [])
            supporters.add(String(id));
      } catch {
        /* Badges are optional. */
      }
    },
    supporterBadge: (id: string) =>
      supporters.has(String(id))
        ? `<span role="img" aria-label="Server supporter" class="supporter-badge ${playerStyles.gem}" title="Server supporter"></span>`
        : "",
  },
  setMapImageFromName(
    img: HTMLImageElement,
    map: string,
    options: { fallbackSrc?: string; onError?: () => void; alt?: string } = {},
  ) {
    const name = encodeURIComponent(map.trim());
    if (img.dataset.currentMap === name) return;
    img.dataset.currentMap = name;
    img.dataset.mapPreview = map;
    img.alt = options.alt ?? map + " map preview";
    const sources = [
      mapScreenshot(map) ?? "/assets/images/maps/" + name + ".webp",
      "/assets/images/maps/" + name + ".jpg",
      "https://tfcmaps.net/images/maps/source/" + name + ".jpg",
    ];
    if (options.fallbackSrc) sources.push("/assets/images/maps/NoMap.webp");
    const next = () => {
      if (img.dataset.currentMap !== name) return;
      const src = sources.shift();
      if (src) img.src = src;
      else {
        img.onerror = null;
        options.onError?.();
      }
    };
    img.onerror = next;
    next();
  },
});
export {};
