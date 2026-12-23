"use strict";

// Run immediately before a restart. Only read SQLite. Publish snapshots by
// atomic rename, so the existing API can continue serving during preparation.
const { ELO_DB } = require("../src/config");
const { storeFor } = require("../src/lib/reportStore");
const { runReport } = require("../src/lib/reportCache");
const { buildStartupPages } = require("../src/lib/pageSnapshots");

async function prepare() {
  const store = storeFor(ELO_DB);
  for (const kind of ["analytics", "defense"]) {
    const saved = await store.load(kind);
    if (!saved || Date.now() - saved.generatedAt > 60000) {
      const bodies = await runReport(ELO_DB, kind);
      await store.save(kind, { generatedAt: Date.now(), bodies });
      if (!await store.load(kind)) throw new Error("Cannot restore " + kind);
    }
    console.log("[prepared]", kind);
  }
  if (process.env.API_PAGE_SNAPSHOTS === "0") return;
  const pages = await buildStartupPages(ELO_DB);
  if (pages.some(page => Date.now() - page.started > 12000)) {
    throw new Error("Startup snapshots already nearing expiration");
  }
  await store.savePages(pages);
  console.log("[prepared]", pages.length, "page snapshots");
}

prepare().catch(error => { console.error(error.message); process.exitCode = 1; });
