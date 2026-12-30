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

function pickupState() {
  if (!linux) return false;
  try {
    return fs.readdirSync(directory).some(name =>
      /^live_[a-z0-9_-]+\.json$/i.test(name) && name !== "live_state.json" &&
      JSON.parse(fs.readFileSync(path.join(directory, name), "utf8")).active);
  } catch (error) {
    // A live file may be halfway through replacement. Retry next poll.
    warn(error);
    return null;
  }
}

function live() { return pickupState() !== false; }

// Use short CPU intervals, not load average (which also counts I/O waits).
// Count steal and iowait against capacity. Guest ticks are already in user/nice.
let last, quietSince, sampling, pressure = 0;
function sample() {
  try {
    const at = performance.now();
    const ticks = fs.readFileSync("/proc/stat", "utf8").split("\n", 1)[0]
      .trim().split(/\s+/).slice(1, 9).map(Number);
    if (ticks.length !== 8 || !ticks.every(Number.isFinite)) throw new Error("invalid CPU counters");
    const current = { at, total: ticks.reduce((a,b) => a+b, 0), idle: ticks[3], nice: ticks[1] };
    const prev = last;
    last = current;
    if (!prev || at - prev.at > 4000 || current.total <= prev.total) {
      quietSince = null;
      pressure = 0;
      return;
    }
    const total = current.total - prev.total;
    const busy = total - (current.idle - prev.idle);
    quietSince = busy < total * 0.4 ? (quietSince ?? prev.at) : null;
    // The report itself runs at nice 19. Don't count its work as foreground load.
    pressure = busy - (current.nice - prev.nice) >= total * 0.6 ? pressure + 1 : 0;
  } catch (error) {
    last = quietSince = null;
    pressure = 2;
    warn(error);
  }
}

function monitorCpu() {
  if (!linux || sampling) return;
  sample();
  sampling = setInterval(sample, 2000);
  sampling.unref();
}

function acquire(kind) {
  if (kind === "analytics") monitorCpu();
  const active = pickupState();
  if (active === null) return null;
  if (active && (kind !== "analytics" || quietSince == null ||
      last.at - quietSince < 30000 || performance.now() - last.at > 4000)) return null;
  return trySlot();
}

function analyticsBusy() {
  return linux && live() && (pressure >= 2 || !last || performance.now() - last.at > 4000);
}

// Discard partial output on sustained foreground pressure. A fresh process on
// retry avoids holding a SQLite read transaction or the slot while waiting.
function watchAnalytics(child, defer) {
  if (!linux) return;
  monitorCpu();
  const timer = setInterval(() => {
    if (child.exitCode !== null || child.signalCode !== null) return;
    if (analyticsBusy()) {
      clearInterval(timer);
      defer();
      child.kill("SIGTERM");
    }
  }, 1000);
  timer.unref();
  child.once("close", () => clearInterval(timer));
}

// flock locks the open file description shared with the short-lived helper.
// Keep our descriptor until completion. Kernel close also covers crashes.
function trySlot() {
  if (!linux) return () => {};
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

module.exports = { acquire, live, lowPriority, watch, watchAnalytics, analyticsBusy, trySlot };
