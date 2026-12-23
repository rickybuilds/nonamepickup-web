"use strict";

const { summarize } = require("./metrics");

// Do not import the bot's PredictionStore: its constructor performs schema writes.
function createPredictionRepository(db) {
  const required = ["prediction_accounts", "prediction_markets", "prediction_bets", "prediction_transactions", "prediction_meta"];
  for (const name of required) {
    if (!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?").get(name)) {
      throw new Error("Prediction schema unavailable");
    }
  }
  if (db.prepare("SELECT value FROM prediction_meta WHERE key='schema_version'").get()?.value !== "2") {
    throw new Error("Prediction schema version 2 required");
  }
  const hasDiscordNames = Boolean(db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='discord_names'").get());
  const accounts = db.prepare(hasDiscordNames ? `
    SELECT a.discord_id, COALESCE(NULLIF(TRIM(r.display_name),''), NULLIF(TRIM(d.display_name),''),
      NULLIF(TRIM(d.global_name),''), NULLIF(TRIM(d.username),''), 'Unknown player') AS display_name
    FROM prediction_accounts a LEFT JOIN ratings r ON r.player_id=a.discord_id
    LEFT JOIN discord_names d ON d.discord_id=a.discord_id ORDER BY a.discord_id` : `
    SELECT a.discord_id, COALESCE(NULLIF(TRIM(r.display_name),''),'Unknown player') AS display_name
    FROM prediction_accounts a LEFT JOIN ratings r ON r.player_id=a.discord_id ORDER BY a.discord_id`);
  // Read each table once per consistent snapshot. Only return public metrics.
  const bets = db.prepare("SELECT discord_id, market_id, status, stake, pick FROM prediction_bets");
  const markets = db.prepare("SELECT id, match_id, settlement_version, state, result, allocation FROM prediction_markets");
  const credits = db.prepare(`SELECT account_id, market_id, amount FROM prediction_transactions
    WHERE kind IN ('settlement','correction')`);
  function group(rows, key) {
    const groups = new Map();
    for (const row of rows) {
      const id = String(row[key]);
      if (!groups.has(id)) groups.set(id, []);
      groups.get(id).push(row);
    }
    return groups;
  }
  return {
    publicRows: db.transaction(() => {
      const byAccount = group(bets.all(), "discord_id");
      const payments = group(credits.all(), "account_id");
      const byMarket = new Map(markets.all().map(m => [m.id, m]));
      return accounts.all().map(account => {
        const id = String(account.discord_id);
        const wagers = byAccount.get(id) || [];
        const relevant = [...new Set(wagers.map(b => b.market_id))].map(key => byMarket.get(key)).filter(Boolean);
        const metrics = summarize(wagers, relevant, payments.get(id) || []);
        return { displayName: account.display_name, netProfit: metrics.netProfit,
          settledGames: metrics.settledGames, winRate: metrics.winRate };
      }).filter(row => row.settledGames > 0);
    })
  };
}

module.exports = { createPredictionRepository };
