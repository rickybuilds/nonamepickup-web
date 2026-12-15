import { defineConfig } from "vite";
import { readFileSync } from "node:fs";
import { basename } from "node:path";
import { fileURLToPath } from "node:url";
const speedPages = [
  "speedruns.html",
  "speedrun-map.html",
  "speedrun-maps.html",
  "speedrun-player.html",
  "speedrun-replay.html",
];

// Only forward the public feeds used by this preview.
const feed = {
  target: "https://nonamepickup.servehalflife.com",
  changeOrigin: true,
  configure(proxy) {
    proxy.on("proxyReq", (request) => {
      request.removeHeader("cookie");
      request.removeHeader("authorization");
    });
  },
};
export default defineConfig({
  resolve: { dedupe: ["three"] },
  plugins: [
    {
      name: "speedrun-pages",
      // Keep the IDs used by the timer and replay scripts in one shared template.
      transformIndexHtml(html, ctx) {
        const page = basename(ctx.filename);
        if (!speedPages.includes(page)) return html;
        const source = readFileSync(
          new URL("../../" + page, import.meta.url),
          "utf8",
        );
        const body = source.match(/<main\b[^>]*>[\s\S]*?<\/main>/)?.[0];
        if (!body) throw Error("Missing speedrun markup in " + page);
        return html.replace('<main id="speedrun-content"></main>', () =>
          body.replaceAll('src="assets/', 'src="/assets/'),
        );
      },
      // The classic viewer loads its matching Three.js loader from a CDN.
      // Bundle the same loader locally so the viewer uses one Three.js instance.
      resolveId(id) {
        if (
          id ===
          "https://cdn.jsdelivr.net/npm/three@0.165.0/examples/jsm/loaders/GLTFLoader.js"
        )
          return fileURLToPath(
            new URL(
              "./node_modules/three/examples/jsm/loaders/GLTFLoader.js",
              import.meta.url,
            ),
          );
      },
      enforce: "pre",
    },
  ],
  build: {
    rollupOptions: {
      input: [
        ...speedPages,
        "index.html",
        "leaderboard.html",
        "player.html",
        "compare.html",
        "matches.html",
        "match.html",
        "map.html",
        "live.html",
        "round-playback.html",
        "analytics.html",
        "mvp-breakdown.html",
      ],
    },
  },
  server: {
    fs: {
      allow: [
        ".",
        "../../assets/images",
        "../../assets/js",
        "../../assets/css",
      ],
    },
    proxy: {
      // The public site redirects these requests to the map worker. Forward
      // the local fallback there directly so previews can display the geometry.
      "^/assets/maps/[a-zA-Z0-9_.-]+/[a-zA-Z0-9_.-]+[.]glb([?]|$)": {
        ...feed,
        target: "https://noname-replay-maps.nnpugs.workers.dev",
      },
      "^/api/(steam/profile/[0-9]+|speedruns/(summary|server-maps|maps(/[^/?]+(/progression)?)?|players/[^/?]+|comparisons/(maps/[^/?]+|leaderboard)|replay/(run/[0-9]+|[^/?]+/[0-9]+/[^/?]+)))([?]|$)":
        feed,
      "^/assets/(images/(maps|headers)/[-a-zA-Z0-9_.%]+[.](webp|jpg)|tfc/models/player/variants/[a-zA-Z0-9_-]+/[a-zA-Z0-9_-]+[.]glb|(models|sprites)/[a-zA-Z0-9_-]+[.](glb|spr|webp))([?]|$)":
        feed,
      "^/assets/(images/(classes|icons|icons/webp)/[-a-zA-Z0-9_]+[.](webp|svg)|js/map-flag-deaths[.]js|tfc/overviews/[-a-zA-Z0-9_]+[.](webp|json|txt))$":
        feed,
      "^/api/(analytics|leaderboard|compare|supporters|player/[^/?]+/(v3|recent|granular|granular/events)|queue|match/[^/?]+(/round/[12]/replay-clock)?|map/[^/?]+/(players|matches|flag-deaths|kills)|pickup-replays/viewer/[^/?]+/[12]/(availability|tactical)|matches|home|stats/(capture-ratings|defense-ratings|players|streaks|mostGamesAndTies|mvps)|topplayers|mapaverages)([?]|$)":
        feed,
    },
  },
});
