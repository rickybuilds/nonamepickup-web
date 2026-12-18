// Run after building V3 with --base=/v3/wrapped-preview/ and VITE_WRAPPED=true.
// Use a fresh private output directory. Never publish this through the V3 publisher.
import { DatabaseSync } from "node:sqlite";
import { cp, mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import routes from "../api/src/routes/wrapped.js";

const [archive, snapshot, output] = process.argv.slice(2);
if (!archive || !snapshot || !output)
  throw Error(
    "Supply archive, privacy snapshot and fresh private output paths",
  );
const directory = resolve(archive);
const dest = resolve(output);
const dist = fileURLToPath(new URL("../apps/web/dist-v3/", import.meta.url));
if (
  !(await readFile(join(dist, "wrapped.html"), "utf8")).includes(
    "/v3/wrapped-preview/assets/",
  )
)
  throw Error("Build the private review base first");
const db = new DatabaseSync(resolve(snapshot), { readOnly: true });
const serve = routes.wrapped({ db, directory, preview: true });
const years = JSON.parse(await readFile(join(directory, "years.json"), "utf8"));
const ids = new Set();
await mkdir(dest, { mode: 0o750 });
await cp(dist, dest, { recursive: true });
const root = join(dest, "recaps");
await mkdir(join(root, "years"), { recursive: true });
async function render(url, file) {
  let body;
  const res = {
    statusCode: 200,
    setHeader() {},
    end(value) {
      body = value;
    },
  };
  await serve({ method: "GET", url }, res);
  if (res.statusCode !== 200 || !body) throw Error("Cannot render " + url);
  await writeFile(file, body, { flag: "wx" });
}
for (const y of years) {
  if (!/^\d{4}$/.test(y)) throw Error("Invalid year");
  await mkdir(join(root, y));
  for (const file of await readdir(join(directory, y))) {
    const id = /^(community|\d{1,20})\.json$/.exec(file)?.[1];
    if (!id) continue;
    ids.add(id);
    for (const ext of ["json", "png"]) {
      const name = id + "." + ext;
      await render("/" + y + "/" + name, join(root, y, name));
    }
  }
}
for (const id of ids)
  await render("/years.json?id=" + id, join(root, "years", id + ".json"));
db.close();
console.log(
  "Private preview prepared for",
  ids.size,
  "profiles including community. Keep outside every public root.",
);
