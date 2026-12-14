import { defineConfig } from "vite";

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
  build: {
    rollupOptions: {
      input: [
        "index.html",
        "leaderboard.html",
        "player.html",
        "compare.html",
        "matches.html",
        "match.html",
        "map.html",
        "analytics.html",
        "mvp-breakdown.html",
      ],
    },
  },
  server: {
    fs: { allow: [".", "../../assets/images"] },
    proxy: {
      "^/assets/(js/map-flag-deaths[.]js|tfc/overviews/[-a-zA-Z0-9_]+[.](webp|json|txt))$":
        feed,
      "^/api/(analytics|leaderboard|compare|supporters|player/[^/?]+/(v3|recent|granular|granular/events)|queue|match/[^/?]+|map/[^/?]+/(players|matches|flag-deaths|kills)|pickup-replays/viewer/[^/?]+/[12]/availability|matches|home|stats/(capture-ratings|defense-ratings|players|streaks|mostGamesAndTies|mvps)|topplayers|mapaverages)([?]|$)":
        feed,
    },
  },
});
