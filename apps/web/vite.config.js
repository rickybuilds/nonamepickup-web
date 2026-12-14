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
      input: ["index.html", "leaderboard.html", "player.html", "compare.html"],
    },
  },
  server: {
    fs: { allow: [".", "../../assets/images"] },
    proxy: {
      "^/api/(leaderboard|compare|supporters|player/[^/?]+/(v3|recent|granular|granular/events)|queue|matches|home|stats/(players|streaks|mostGamesAndTies|mvps)|topplayers|mapaverages)([?]|$)":
        feed,
    },
  },
});
