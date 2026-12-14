# Decisions · December 13, 2026

1. Keep main independently deployable. V3 gets a separate worktree. Git reserves the v3 ref, so any supporting branches use names like codex/v3-players.
2. Start with a read-only homepage to learn from actual payloads. The old index.js requests ten summary feeds plus queue and matches. The preview uses two and defers the other sections. This reduces scope on the first screen and leaves editorial parity open.
3. Preserve player IDs as strings throughout. Large Discord IDs can lose precision as JavaScript numbers. Never merge accounts by display name.
4. Keep calculations and data writes in existing services. A future TypeScript API migration requires an inventory of external callers first. Defer chart and replay dependencies until their pages need them.
5. Use ten public requests across nine paths. Completed and in-progress matches have separate caches so a busy live session cannot displace a completed result. Reuse home summary and canonical MVP data. Never request the full leaderboard to generate random attribution.
6. Use stats/streaks for both Hot Hand and spotlight, and visible topplayers for Rocket and the Elo list. The [audit](AUDIT.md) explains where legacy calculations diverge. Label daily records UTC−6. Keep all ties.
7. Keep official navigation and directory links pointed at existing production pages until the new destinations are ready. Do not expose write or private review endpoints through Vite.
