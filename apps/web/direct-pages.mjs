import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { createHash } from "node:crypto";

const web = fileURLToPath(new URL(".", import.meta.url));
const root = resolve(web, "../..");
const pages = ["map-vision-compare", "mvp-comparison", "pickup-live", "pickup-replay",
  "replay-v2", "prediction-rules", "predictions", "vegasodds", "ping", "admin-elo"];
const operators = ["muted"];

// Production uses a sparse checkout. Read only the named templates from HEAD
// when they are absent, without expanding the checkout or editing Classic.
function source(path) {
  try {
    return readFileSync(join(root, path), "utf8");
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
    return execFileSync("git", ["show", "HEAD:" + path], { cwd: root, encoding: "utf8" });
  }
}

function render(name, asset) {
  const html = name === "ping" ? readFileSync(join(web, "ping.template"), "utf8")
    : source(name + ".html");
  const font = path => asset(path.split("/").pop(), readFileSync(join(web, "node_modules", path)));
  const style = readFileSync(join(web, "direct-pages.css"), "utf8")
    .replace("NN_SANS", font("@fontsource-variable/ibm-plex-sans/files/ibm-plex-sans-latin-wght-normal.woff2"))
    .replace("NN_DISPLAY", font("@fontsource/barlow-condensed/files/barlow-condensed-latin-700-normal.woff2"));
  const brand = '<a class="nn-direct-brand" href="index.html"><b>NN</b> NONAME</a>';
  const home = '<div class="nn-direct-top">' + brand + '</div>';
  let page = html
    .replace(/<script[^>]*static\.cloudflareinsights\.com[^>]*><\/script>/g, "")
    .replace(/(href|src)="assets\//g, '$1="/assets/')
    .replaceAll('href="live/"', 'href="/live/"')
    .replace(/<([ad][a-z]*) class="nn-logo"[^>]*>[\s\S]*?<\/\1>/, brand)
    .replace('<a href="/">NN // TFC</a>', brand)
    .replace(/<body\b([^>]*)>/i, '<body data-nn="' + name + '"$1>');
  if (name === "admin-elo") {
    page = page.replace("Private research preview", "Elo research")
      .replace("Private NoName TFC admin Elo view.", "NoName TFC Elo replay and pool history.");
  }
  if (name === "ping") page = page.replace("<header>", '<body data-nn="ping"><header>');
  if (!page.includes('class="nn-direct-brand"')) page = page.replace(/<body[^>]*>/, "$&" + home);

  // Preserve classic DOM hooks, module ordering and import maps. Resolve
  // data and model URLs against the shared site root from either base path.
  page = page.replace(/src="\/assets\/js\/([\w-]+\.js)(?:\?[^"]*)?"/g, (_, file) => {
    const js = source("assets/js/" + file)
      .replace(/(["'`])(api|assets|data)\//g, "$1/$2/")
      .replaceAll('from "./', 'from "/assets/js/');
    return 'src="' + asset(file, js) + '"';
  });
  if (["admin-elo", "predictions", "vegasodds"].includes(name)) {
    const updates = asset("pickup-updates.js", source("assets/js/pickup-updates.js"));
    page = page.replace("</head>", '<script defer src="' + updates + '"></script></head>');
  }
  const head = '<meta name="robots" content="noindex,nofollow"><style>' + style + '</style>';
  return page.replace(/<\/head>|<body\b/i, match => head + match);
}

export function directPages() {
  let assetsDir;
  return {
    name: "noname-direct-pages",
    configResolved(config) {
      assetsDir = config.build.assetsDir;
    },
    generateBundle() {
      const files = new Map();
      const asset = (file, source) => {
        if (!files.has(file)) {
          const hash = createHash("sha256").update(source).digest("hex").slice(0, 12);
          const fileName = assetsDir + "/" + hash + "-" + file;
          this.emitFile({ type: "asset", fileName, source });
          files.set(file, fileName);
        }
        return files.get(file);
      };
      for (const page of pages) {
        this.emitFile({ type: "asset", fileName: page + ".html", source: render(page, asset) });
      }
    },
  };
}

// Operator HTML is never part of the public build or the Vite dev server.
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const out = process.argv[2] && resolve(process.argv[2]);
  if (!out || out.startsWith(root) || out.startsWith("/var/www")) {
    throw Error("Choose a new private folder outside the checkout and public web root.");
  }
  mkdirSync(out, { mode: 0o700 });
  mkdirSync(join(out, "operator-assets"), { mode: 0o700 });
  const asset = (file, js) => {
    writeFileSync(join(out, "operator-assets", file), js, { mode: 0o600 });
    return "operator-assets/" + file;
  };
  for (const page of operators) {
    writeFileSync(join(out, page + ".html"), render(page, asset), { mode: 0o600 });
  }
}
