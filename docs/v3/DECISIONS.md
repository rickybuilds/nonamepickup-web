# Decisions · December 13, 2026

1. Keep main independently deployable. V3 gets a separate worktree. Git reserves the v3 ref, so any supporting branches use names like codex/v3-players.
2. Start with a read-only homepage to learn from actual payloads. The old index.js requests ten summary feeds plus queue and matches. The preview uses two and defers the other sections. This reduces scope on the first screen and leaves editorial parity open.
3. Preserve player IDs as strings throughout. Large Discord IDs can lose precision as JavaScript numbers. Never merge accounts by display name.
4. Keep calculations and data writes in existing services. A future TypeScript API migration requires an inventory of external callers first. Defer chart and replay dependencies until their pages need them.
