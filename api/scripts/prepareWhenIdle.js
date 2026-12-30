"use strict";

require("dotenv").config({ quiet: true });
const { spawn } = require("node:child_process");
const background = require("../src/lib/background");

// Deployment prewarming is optional. The running API can refresh caches later.
async function prepare() {
  background.lowPriority();
  const release = background.acquire();
  if (!release) return console.log("[prepare] live pickup or background worker busy; skipping prewarm");
  try {
    const ratings = "../src/workers/cacheRounds";
    for (const script of [ratings, "./prepareV3", "./preparePages"]) {
      if (background.live()) return;
      const child = spawn(process.execPath, [require.resolve(script)], {
        detached: process.platform === "linux", stdio: "inherit",
        env: { ...process.env, NONAME_PREPARING_PAGES: "1" }
      });
      background.watch(child, true);
      const [code, signal] = await require("node:events").once(child, "close");
      if (signal === "SIGTERM" && background.live()) return;
      if (script === ratings && code !== 0) {
        console.warn("[prepare] round cache unavailable; API will retry");
        continue;
      }
      if (code !== 0) throw new Error(script + " failed: " + (signal || code));
    }
  } finally { release(); }
}

prepare().catch(error => { console.error(error); process.exitCode = 1; });
