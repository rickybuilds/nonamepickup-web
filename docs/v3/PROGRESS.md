# NoName Pickup V3

Start here. Branch `v3` starts at `568c8cd` on main. Production still uses the root HTML pages.

From the V3 checkout with Node 24 and npm, run

```sh
cd apps/web
npm ci
npm run dev
```

For a local production bundle run `npm run build` then `npm run preview`. Both servers use the public site for queue and match reads. No local database or bot credentials required. The build alone needs a host with those same /api paths.

## December 13, 2026

- Created the isolated app, [design system](DESIGN-SYSTEM.md) and [architecture](ARCHITECTURE.md).
- Built the first homepage with queue, active match count, twenty recent pickups, local filtering, selected rosters and links to the current site.
- Recorded a static [feature inventory](FEATURE-INVENTORY.md), [API index](API.md) and [storage map](DATABASE.md). These describe source at the branch point. Dynamic routes and external databases still need review.
- TypeScript and Vite built successfully. Desktop preview displayed real matches and queue. Mobile visual review and detailed behavior checks remain open. No tests run under repository instructions.

Next work follows the [roadmap](ROADMAP.md). Record changes of direction in [decisions](DECISIONS.md).
