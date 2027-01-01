// Private Unix socket. No TCP listener or deployment actions.
import { createServer } from "node:http";
import { DatabaseSync } from "node:sqlite";
import { chmodSync, rmSync } from "node:fs";
import { execFileSync } from "node:child_process";
import routes from "../api/src/routes/wrapped.js";

const socket = "/run/noname-season/api.sock";
const db = new DatabaseSync("/root/tfcbot/elo.db", { readOnly: true });
const serve = routes.wrapped({
  db,
  jailFile: "/root/tfcbot/wrapped-jail-2026.json",
  directory: "/srv/noname-2026/private/archive",
});
rmSync(socket, { force: true });
createServer(serve).listen(socket, () => {
  chmodSync(socket, 0o660);
  execFileSync("systemd-notify", ["--ready"]);
});
