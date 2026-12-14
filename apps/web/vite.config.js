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
  server: {
    fs: { allow: [".", "../../assets/images"] },
    proxy: {
      "^/api/(queue|matches|home|stats/(players|streaks|mostGamesAndTies|mvps)|topplayers|mapaverages)([?]|$)":
        feed,
    },
  },
});
