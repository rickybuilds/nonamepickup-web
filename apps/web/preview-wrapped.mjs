// Private development only. Neither local files nor a preview mode are bundled.
import { createServer } from "vite";
import { DatabaseSync } from "node:sqlite";
import { resolve } from "node:path";
import routes from "../../api/src/routes/wrapped.js";
const [folder, snapshot] = process.argv.slice(2);
if (!folder || !snapshot)
  throw Error("Supply private archive directory and SQLite snapshot");
const db = new DatabaseSync(resolve(snapshot), { readOnly: true });
const port = 8727;
const origin = "http://127.0.0.1:" + port;
const server = await createServer({
  base: "/v3/",
  define: { "import.meta.env.VITE_WRAPPED": JSON.stringify("true") },
  server: { host: "127.0.0.1", port, strictPort: true, cors: false },
  plugins: [
    {
      name: "private-wrapped",
      configureServer(server) {
        const serve = routes.wrapped({
          db,
          directory: resolve(folder),
          preview: true,
        });
        server.middlewares.use("/api/wrapped", (req, res) => {
          if (
            req.headers.host !== "127.0.0.1:" + port ||
            (req.headers.origin && req.headers.origin !== origin) ||
            (req.headers["sec-fetch-site"] &&
              !["same-origin", "none"].includes(req.headers["sec-fetch-site"]))
          ) {
            res.statusCode = 403;
            res.end();
            return;
          }
          return serve(req, res);
        });
      },
    },
  ],
});
await server.listen();
server.printUrls();
