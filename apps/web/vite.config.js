import { directPages } from "./direct-pages.mjs";
import { defineConfig } from "vite";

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
  bypass(req) {
    if (req.method === "GET" || req.method === "HEAD") return;
    return false;
  },
  configure(proxy) {
    proxy.on("proxyReq", (request) => {
      request.removeHeader("cookie");
      request.removeHeader("authorization");
    });
  },
};
const apiFeed = {
  ...feed,
  target: process.env.NONAME_PREVIEW_API || feed.target,
};
export default defineConfig({
  resolve: { dedupe: ["three"] },
  plugins: [
    directPages(),
    {
      name: "public-page-previews",
      transformIndexHtml(html) {
        const title = html.match(/<title>(.*?)<\/title>/i)?.[1];
        if (!title) return html;
        return html.replace("</head>", `  <meta property="og:title" content="${title}" />
    <meta property="og:type" content="website" />
    <meta property="og:image" content="https://nonamepickup.servehalflife.com/assets/images/headers/header-amber-04.webp" />
    <meta name="description" content="${title} · Team Fortress Classic 4v4 pickups, match reports and community records." />
  </head>`);
      },
    },
    {
      name: "speedrun-replay-loader",
      // The classic viewer loads its matching Three.js loader from a CDN.
      // Bundle the same loader locally so the viewer uses one Three.js instance.
      enforce: "pre",
      // Vite dev skips resolveId for absolute URLs. Rewrite before import analysis.
      transform(code, id) {
        if (!id.endsWith("/assets/js/speedrun-replay.js")) return;
        return code.replace(
          "https://cdn.jsdelivr.net/npm/three@0.165.0/examples/jsm/loaders/GLTFLoader.js",
          "three/addons/loaders/GLTFLoader.js",
        );
      },
    },
  ],
  build: {
    rollupOptions: {
      input: [
        ...speedPages,
        "defense-iq.html",
        ...(process.env.VITE_WRAPPED === "false" ? [] : ["wrapped.html"]),
        "tracker.html",
        "kicked.html",
        "coolest-dude.html",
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
        "../../assets/tfc/models",
        "../../assets/js",
        "../../assets/css",
      ],
    },
    proxy: {
      "^/api/(pickup-updates|defense-iq(/options)?|kicked|steals|coolest-dude/tags|player-identities(/[^/?]+|/ip/[^/?]+/[^/?]+)?)([?]|$)":
        apiFeed,
      // The public site redirects these requests to the map worker. Forward
      // the local fallback there directly so previews can display the geometry.
      "^/assets/maps/[a-zA-Z0-9_.-]+/[a-zA-Z0-9_.-]+[.]glb([?]|$)": {
        ...feed,
        target: "https://noname-replay-maps.nnpugs.workers.dev",
      },
      "^/api/(steam/profile/[0-9]+|speedruns/(summary|server-maps|maps(/[^/?]+(/progression)?)?|players/[^/?]+|comparisons/(maps/[^/?]+|leaderboard)|replay/(run/[0-9]+|[^/?]+/[0-9]+/[^/?]+)))([?]|$)":
        apiFeed,
      "^/assets/(images/(maps|headers)/[-a-zA-Z0-9_.%]+[.](webp|jpg)|tfc/models/player/variants/[a-zA-Z0-9_-]+/[a-zA-Z0-9_-]+[.]glb|(models|sprites)/[a-zA-Z0-9_-]+[.](glb|spr|webp))([?]|$)":
        feed,
      "^/assets/(images/(classes|icons|icons/webp)/[-a-zA-Z0-9_]+[.](webp|svg)|js/map-flag-deaths[.]js|tfc/overviews/[-a-zA-Z0-9_]+[.](webp|json|txt))$":
        feed,
      "^/api/(players/search|analytics(/rounds)?|leaderboard|compare|supporters|player/[^/?]+/(v3|recent|granular|granular/events)|queue|match/[^/?]+/(preview|round/[12]/replay-clock)|map/[^/?]+/(players|matches|flag-deaths|kills)|pickup-replays/viewer/[^/?]+/[12]/(availability|tactical)|matches|home|stats/(capture-ratings|defense-ratings|players|streaks|mostGamesAndTies|mvps)|topplayers|mapaverages)([?]|$)":
        apiFeed,
    },
  },
});
