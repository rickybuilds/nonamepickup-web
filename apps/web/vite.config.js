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
      "^/assets/(images/(classes|icons|icons/webp)/[-a-zA-Z0-9_]+[.](webp|svg)|js/map-flag-deaths[.]js|tfc/overviews/[-a-zA-Z0-9_]+[.](webp|json|txt))$":
        feed,
      "^/api/(analytics|leaderboard|compare|supporters|player/[^/?]+/(v3|recent|granular|granular/events)|queue|match/[^/?]+(/round/[12]/replay-clock)?|map/[^/?]+/(players|matches|flag-deaths|kills)|pickup-replays/viewer/[^/?]+/[12]/(availability|tactical)|matches|home|stats/(capture-ratings|defense-ratings|players|streaks|mostGamesAndTies|mvps)|topplayers|mapaverages)([?]|$)":
        feed,
    },
  },
});
