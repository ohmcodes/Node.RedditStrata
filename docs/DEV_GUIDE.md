# Strata: developer guide

This guide is for people working on the code. For players, see
`docs/PLAYER_GUIDE.md`. For the feature list, see `FEATURES.md`. For release
history, see `CHANGELOG.md`.

## 1. Setup

Requirements:

- Node 24 or newer (`.nvmrc` pins 24.18.0; `package.json` requires `>=24.0.0`).
- A Reddit developer account, with the Devvit CLI logged in (`devvit login`).
- Access to the test subreddit `strata_dig_dev` (set in `devvit.json` under
  `dev.subreddit`).

```
npm install
npm run dev          # watch-build client and server
npm run build        # production bundles: public/*.js and dist/server/index.js
npm test             # types, lint, unit tests, build
```

Playtest and upload:

```
npm run playtest                 # same as: devvit playtest
npx devvit upload                # uploads a version; does not publish
devvit playtest strata_dig_dev   # playtest against the test subreddit
devvit logs                      # tail logs from the installed app
```

Do not run `devvit publish` or `npm run publish` until the app is ready to go
live. The hackathon rules forbid publishing. The current state is version
0.0.1, uploaded and not published. The app listing is at
https://developers.reddit.com/apps/strata-dig and the playtest subreddit is
r/strata_dig_dev.

`npm run publish` runs `clean`, `build` and `devvit publish` in one step, so
avoid it while the app is unpublished.

## 2. Architecture

```
devvit.json        entrypoints, permissions, scheduler, menu, triggers
public/            splash.html, game.html, and built splash.js and game.js
src/client/        splash.ts (feed card), game.ts (dig and board),
                   board.ts (renders the plate), dom.ts (UI helpers),
                   fetch.ts (typed calls to the server)
src/server/        index.ts (entry: createServer), server.ts (router),
                   game.ts (init, finish, gallery), db.ts (Redis keys and
                   helpers), post.ts (daily post creation)
src/shared/        api.ts (typed endpoints and response types),
                   strata.ts (rules: seeding, day keys, grades, flair,
                   volunteers), plate.ts (the artifact look)
src/**/*.test.ts  unit tests (node --test)
dist/              server bundle and metadata (generated)
```

Rule of thumb: anything that both sides must agree on (day numbers, grades,
volunteer schedule, plate look, endpoint names) lives in `src/shared`. The
client and the server import the same code, so they cannot drift apart.

### Build

- Client: `esbuild` bundles `src/client/splash.ts` and `src/client/game.ts`
  into `public/` as ES modules, targeting ES2023 for browsers.
- Server: `esbuild` bundles `src/server/index.ts` into `dist/server/index.js`
  (CJS, Node).
- `src/**/*.ts` runs with `node --experimental-strip-types` for tests only.

### Devvit configuration (`devvit.json`)

- `post.entrypoints.default` is `splash.html` (height `tall`), the feed card.
- `post.entrypoints.game` is `game.html`, the expanded game.
- `permissions.redis` is true. `permissions.reddit` is enabled with scope
  `user`. `permissions.journeys` is true (declared, not used by code yet).
- `scheduler.tasks.daily-post` calls `/internal/scheduler/daily-post` on the
  cron `0 0 * * *` (00:00 UTC).
- `menu.items` adds "Strata: start today's dig" to the subreddit menu.
- `triggers.onAppInstall` calls `/internal/on/app/install`.

## 3. Request flow

1. The feed shows `splash.html`. It calls `api/init?peek=1` (read-only: no
   shard is assigned).
2. "Start dig" calls `requestExpandedMode` and opens `game.html`.
3. `game.ts` calls `api/init` (assigns the viewer a shard if they have none).
4. The dig runs entirely in the browser against a soil grid generated from
   the day key and the shard index.
5. Lift calls `api/finish` once, with two fractions (`exposed`, `intact`).
   The server stores the result and returns the updated board, and the
   client shows the result card.
6. Later visits call `api/init` and receive the saved result, so the game
   goes straight to the board.

## 4. Endpoints

| Endpoint                          | Method | Caller            | Purpose                                                              |
| --------------------------------- | ------ | ----------------- | -------------------------------------------------------------------- |
| `api/init`                        | GET    | game and splash  | Day, your shard, board, diggers, streak, digs, volunteers            |
| `api/init?peek=1`                 | GET    | splash (feed)    | Same, but never assigns a shard. `myShard` may be `null`            |
| `api/finish`                      | POST   | game             | Save your one result for the day; update board, streak, flair        |
| `api/gallery`                     | GET    | game             | Last 7 days of plates: name, recovered count (volunteers included), real finds |
| `internal/scheduler/daily-post`   | POST   | Devvit scheduler | Create today's post if it does not exist                             |
| `internal/on/app/install`         | POST   | Devvit trigger   | Create today's post on install                                       |
| `internal/on/menu/new-post`       | POST   | Mod menu         | Create today's post; toast with the post ID and navigate to it       |

Notes:

- `server.ts` checks the HTTP method against `EndpointMethod` in `api.ts`.
  A wrong method returns 404.
- Logged-out `api/init` returns a stable guess shard (a hash of the logged-out
  ID and the day). Nothing is saved.
- `api/finish` returns 401 when the viewer is not logged in.
- Responses are JSON. Errors have the shape `{error, status}`.
- An unhandled exception returns HTTP 500 with the stack in the body. Check
  it with `devvit logs`.

## 5. Redis keys

All keys are scoped to the installation by Devvit.

| Key                        | Type    | Contents                                 | Written by               |
| -------------------------- | ------- | ---------------------------------------- | ------------------------ |
| `strata:post:{day}`        | string  | `{id, url}` of the day's post            | `post.ts`                |
| `strata:post:{day}:lock`   | counter | 5-minute creation lock (`expire 300`)    | `post.ts`                |
| `strata:{day}:assign`      | hash    | user -> shard index                      | `db.ts` (assign)         |
| `strata:{day}:finds`       | hash    | shard index -> first real finder `{u,g,e}` | `game.ts` (finish)     |
| `strata:{day}:results`     | hash    | user -> saved `DigResult` JSON           | `game.ts` (finish)       |
| `strata:{day}:stats`       | hash    | `diggers` counter                        | `game.ts` (finish)       |
| `strata:streak:{user}`     | string  | `{last, current, best}` JSON             | `db.ts` (record streak)  |
| `strata:digs:{user}`       | string  | lifetime saved-dig count                 | `game.ts` (finish)       |

There is no expiry on the day keys. Old days stay in Redis. The gallery reads
at most seven days.

## 6. Day keys and seeding

- A day key is a UTC date string, `YYYY-MM-DD`. `isDayKey` validates it.
- Day number 1 is `2026-11-11` (the constant `EPOCH` in `strata.ts`).
  `dayNumber(key)` gives the number shown as "Dig #N".
- Each post stores its own day key in `postData.dayKey`. The server reads it
  through `currentDayKey()`, and falls back to today's UTC date. An old post
  always shows its own day.
- Plates are deterministic. `makePlate(dayKey)` (in `plate.ts`) builds the
  artifact from `rngFor(...)` (FNV-1a hash of the parts, then mulberry32).
  Every client gets the same plate.
- The site (soil grid, crop marks, decoys, shard offset) comes from
  `rngFor('strata-site', dayKey, String(shardIndex))`. The same shard always
  has the same soil for the day. The "Dig again" practice button adds
  `Math.random()` to the seed, so practice sites differ.
- Logged-out guests get a stable shard from `hash('guest|loid|day') % 12`.

## 7. Grading

`gradeFor(q)` with `q = exposed * intact`:

- `>= 0.9` Museum piece
- `>= 0.7` Display quality
- `>= 0.4` Study collection
- otherwise Fragmentary

The client computes exposure as the share of the shard's cells that are at
glaze depth (within 0.15 of the surface). It computes intact as
`1 - cracked / shardCells`. The client sends the two fractions, not the grade.
`routeFinish` clamps each fraction to 0 to 1, rounds to three decimals and
calls `gradeFor` itself. The grade stored and shown after the save is the
server's grade.

A shard counts for the crew when `exposed >= RECOVER_THRESHOLD` (0.5). Only
then is it written to `finds`.

## 8. Shard assignment

`dbAssignShard(day, user)`:

1. Return the existing assignment if there is one.
2. Count assignments per shard.
3. Score each shard as `count + (1000 if a real find exists)`. Pick the lowest
   score. Break ties with `hash(user|day|shard)`, which is deterministic.
4. Write the choice with `hSetNX`. If another request won the race, return
   the value it stored.

Result: players spread evenly across shards, and shards that have already been
recovered rank last, so the crew's effort goes to missing shards first.

`api/init?peek=1` only reads the assignment, so the feed card never gives a
viewer a shard.

## 9. Volunteers

Volunteers are the presentation fallback. They are never players.

- `volunteerOrder(day)` is a fixed shuffle of the 12 shard indices, seeded by
  the day key.
- `volunteerShards(day, now, exclude)` takes the first `round(12 * 0.4 * f)`
  shards in that order, where `f` is the fraction of the UTC day elapsed (0 at
  midnight, 1 at 24 hours). At the end of the day that is 5 shards. Shards are
  filtered by `exclude`, so the viewer's own shard is never a volunteer.
- `buildBoard` gives a real find priority. A volunteer shows only where no real
  find exists. A volunteer is marked `volunteer: true` and has no finder or
  grade.
- Volunteers are not counted in `diggers`, streaks, digs or flair. The gallery
  shows them in `recovered` and not in `real`.

## 10. Streaks and flair

- `dbRecordStreak(user, day)` moves the streak forward only. If the day is
  after `last`, it adds 1 when `last` was the previous day, and restarts at 1
  otherwise. `best` keeps the maximum.
- `dbGetStreak` shows `current` as 0 when the last dig was before yesterday.
- Flair: `flairForDigs(digs)` gives Field Hand (1+), Surveyor (7+), Curator
  (20+). `upgradeFlair` calls `reddit.setUserFlair` only when the new count
  reaches a new tier. Errors are logged with `console.warn` and ignored.

## 11. Daily post creation

`createDailyPost(day)`:

1. If `strata:post:{day}` exists, return it with `created: false`.
2. Increment `strata:post:{day}:lock`. If the value is above 1, throw. A
   concurrent creation is already running.
3. Expire the lock after 300 seconds.
4. Call `reddit.submitCustomPost` with the title `Strata — Dig #N: <glaze> <form>`
   (from `plateLook`), `postData: {dayKey}` and a text fallback.
5. Store `{id, url}` under the day's key. On error, delete the lock so a
   later trigger can retry.

Install, the cron and the menu item all call this function.

## 12. Why it is built this way

These decisions are deliberate. Please keep them unless you have a reason.

- **One shard per user per day.** The game is about one shared artifact, and
  every player is a piece of it. Giving everyone one shard keeps the effort
  short, and keeps the plate fair: nobody can dig up the whole artifact alone.
- **Least-found assignment.** Random assignment leaves gaps and duplicates. The
  least-loaded rule spreads players evenly, and the +1000 penalty for
  recovered shards sends new players to the shards that still need finds.
- **Results are stored once, with `hSetNX`.** Two taps on Lift, or a flaky
  network retry, must not double-count a player. `hSetNX` is an atomic
  "set if not exists", so only the first result sticks. The response then
  returns the saved result (`saved: false`), not the new attempt.
- **Shard assignment uses `hSetNX` too.** Two first-time requests from the
  same user cannot create two assignments.
- **The grade is recomputed on the server.** The client grade is advisory. The
  server derives the grade from the two fractions, so a client cannot choose
  its own grade label. It cannot verify the digging, and we accept that: this
  is a casual game.
- **The dig runs on the client.** A server-side dig would need a round trip
  for every stroke, which would make the game feel slow. The cost is the
  forgery risk above.
- **Peek mode on the splash.** The feed card renders for everyone who scrolls
  past. If it assigned shards, every viewer would be given a shard without
  playing. Peek mode reads only, so a shard is assigned when the player
  presses Start.
- **Honest volunteers.** Quiet days look dead. Volunteers fill the gaps so the
  plate reads as a plate, but they are labelled in the legend and on tap, drawn
  differently, and kept out of every count. A real find always replaces one. We
  do not fake users, streaks or diggers.
- **Half exposed to count.** A shard that is barely uncovered would be a
  misleading find on the board, so a result below 50 percent is saved but not
  placed.
- **Practice digs are not saved.** Players can try again without spoiling
  their one result, and the board stays true.
- **Each post carries its own day key.** A post made yesterday must keep showing
  yesterday's plate, even if someone opens it today.
- **Shared rules live in `src/shared`.** Day numbering, the plate and grading
  must match on both sides. Duplicated logic drifts, so put it in one file.
- **Scheduler plus triggers plus a redis guard.** The cron is the normal path.
  Install and the mod menu create the post early. The redis key makes all three
  safe to race.

## 13. Known technical debt

- `digStats` in `game.ts` repeats the grade thresholds from `gradeFor` in
  `strata.ts`. The client should call `gradeFor` so the two cannot drift.
- `package.json` says version `0.0.0`, while this release is `0.0.1`
  (`CHANGELOG.md`). Bump it before the next upload.
- Practice digs use `Math.random()` in the seed, so they cannot be reproduced.
  That is intended, but it makes bugs in practice digs harder to repeat.
- Journeys permission is declared but unused.
- There is no rate limit on `api/finish` beyond the one-result-per-day rule.

## 14. Testing

- `npm run test:types` runs `tsc --build`.
- `npm run lint` runs Biome with `--error-on-warnings`.
- `npm run test:unit` runs `node --test` over `src/**/*.test.ts`.
  - `src/shared/strata.test.ts` covers day numbering, day key validation,
    grades and flair, and the volunteer ramp.
  - `src/server/server.test.ts` covers the router (wrong method, 404).
- `npm test` runs all of the above and then `npm run build`.

The game itself has no automated UI tests. A `?debug` query parameter on
`game.html` exposes `window.__strata` with `excavate(fraction, crackEvery)` and
`lift()`, so a tester can finish a dig without waiting for frames. It is a dev
aid, not a player feature.

## 15. Troubleshooting

- **Flair not set.** The subreddit has not given the app flair permission.
  Check `devvit logs` for `setUserFlair failed`.
- **Post not created on a day.** Check `strata:post:{day}` and
  `strata:post:{day}:lock` in Redis. A stuck lock expires after 5 minutes.
- **500 from an endpoint.** Check `devvit logs` for `server error`.
- **Board shows no volunteers.** Volunteers appear as the UTC day passes. Early
  in the day, the count is 0 or 1.
- **Stale post.** Posts keep their own `dayKey`. Create a new post for today
  with the mod menu item.
