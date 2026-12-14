# Runtime boundaries

The first browser app lives in apps/web with its own package lock. Vite bundles existing artwork from assets/images. React owns rendering, CSS Modules own layout, and TanStack Query owns network state. The search term and selected match ID stay local. A refresh resolves the selection against the latest rows.

- src/main.tsx mounts navigation, queue and results. Queue failure leaves the match list usable.
- src/feeds.ts keeps request paths, polling, cancellation and response types together. Types describe expected JSON. They do not validate every field at runtime.
- src/Results.tsx uses the roster already in the list payload. Selecting a row adds no network request. The desktop view pins details alongside the list. Narrow screens place them below the selection.
- vite.config.js forwards only the homepage feed paths and removes cookies and authorization. Keep authenticated workflows separate from this public preview.

The existing Express service stays under api. Its server.js initializes storage and ingestion, app.js wires middleware and optional routers, and routes/index.js registers common routes. Keep these entry points stable while moving one feature at a time. Extract shared packages when a second consumer needs the same contract.

LiveBoard.tsx combines the queue snapshot and pending results. Results.tsx keeps the completed archive independent of this more volatile list. Community.tsx presents aggregate data from communityFeeds.ts. Query keys deduplicate shared consumers. Polling stops in background tabs under the query defaults. The preview is rooted at / and links to the original site until each destination is migrated.
