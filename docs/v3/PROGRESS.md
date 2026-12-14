# NoName Pickup V3

Start here. Branch `v3` starts at `568c8cd` on main. Production still uses the root HTML pages.

From the V3 checkout with Node 24 and npm, run

```sh
cd apps/web
npm ci
npm run dev
```

For a local production bundle run `npm run build` then `npm run preview`. Both servers read the public homepage feeds listed in [API.md](API.md). No local database or bot credentials required. The build alone needs a host with those same /api paths.

See [the server preview guide](PREVIEW.md) to publish under /v3/ alongside the main site.

## December 13, 2026 · Phases 0–2

- Finished the [repository audit](AUDIT.md) across [40 HTML files](FEATURE-INVENTORY.md), [118 mounted Express paths](API.md), [database ownership](DATABASE.md), calculations, delivery and access boundaries. Deployment-specific verification is deferred to release.
- Built the isolated [web app](ARCHITECTURE.md) and [design system](DESIGN-SYSTEM.md). Added queue and live scores, activity windows, match search, team rosters, newswire, spotlight, Elo changes, MVPs, map rankings, legends, daily records and a directory. Existing pages and the backend remain in place.
- TypeScript and Vite built successfully with third-party module directive warnings. Reviewed desktop and phone layouts with public data. No automated tests run under repository instructions.

Next on the [roadmap](ROADMAP.md) is player search, rankings and profiles. Read [decisions](DECISIONS.md) before working on identity or Elo.
