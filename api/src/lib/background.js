"use strict";

const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");
const { spawnSync } = require("node:child_process");
const linux = process.platform === "linux";
const directory = process.env.TFCBOT_DATA_DIR || "/root/tfcbot";
let nextWarning = 0;

function warn(error) {
  if (Date.now() < nextWarning) return;
  nextWarning = Date.now() + 60000;
  console.warn("[background] deferring work:", error.message);
}

function live() {
  if (!linux) return false;
  try {
    return fs.readdirSync(directory).some(name =>
      /^live_[a-z0-9_-]+\.json$/i.test(name) && name !== "live_state.json" &&
      JSON.parse(fs.readFileSync(path.join(directory, name), "utf8")).active);
  } catch (error) {
    // A live file may be halfway through replacement. Retry next poll.
    warn(error);
    return true;
  }
}

// flock locks the open file description shared with the short-lived helper.
// Keep our descriptor until completion. Kernel close also covers crashes.
function acquire() {
  if (!linux) return () => {};
  if (live()) return null;
  let fd;
  try {
    fd = fs.openSync("/run/noname-background.lock", "a", 0o600);
    const result = spawnSync("/usr/bin/flock", ["-n", "3"], {
      stdio: ["ignore", "ignore", "ignore", fd], timeout: 1000
    });
    if (result.status === 0) {
      const held = fd;
      fd = undefined;
      return () => fs.closeSync(held);
    }
    if (result.status !== 1) warn(result.error || new Error("flock unavailable"));
  } catch (error) { warn(error); }
  finally { if (fd !== undefined) fs.closeSync(fd); }
  return null;
}

function lowPriority() {
  if (linux) os.setPriority(0, 19);
}

// Only disposable cache builders can be interrupted. Keep the lock through close.
function watch(child, group = false) {
  if (!linux) return;
  const timer = setInterval(() => {
    if (!child.pid || child.exitCode !== null || child.signalCode !== null || !live()) return;
    try {
      if (group) process.kill(-child.pid, "SIGTERM");
      else child.kill();
    } catch (error) { if (error.code !== "ESRCH") warn(error); }
  }, 1500);
  timer.unref();
  child.once("close", () => clearInterval(timer));
}

module.exports = { acquire, live, lowPriority, watch };
