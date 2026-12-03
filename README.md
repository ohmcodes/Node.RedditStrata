# Strata

A daily archaeology dig for Reddit, built as a Devvit Web interactive post.

Every UTC day a new glazed ceramic plate is shattered into 12 shards and buried. Each player is handed one shard and digs it out of a pixel soil grid before their stamina runs out. As the day goes on, the whole subreddit's finds snap together into one reconstructed artifact.

## How to play

1. Open the day's post and press **Start dig** (or **View the site** if you already dug).
2. Pale crop marks in the grass hint at where your shard is buried. Some are decoys.
3. Drag to dig. The **Brush** is slow and safe. The **Pick** is fast and cheap but cracks the glaze if it hits the find.
4. When colour shows through the soil, switch to the Brush. Watch the stamina bar.
5. Press **Lift**. Your grade is exposed x intact: Museum piece, Display quality, Study collection or Fragmentary.
6. Your shard slides onto the reconstruction board. Tap any shard to see who recovered it. Then post your grade and where you found the shard in the comments.

A shard counts for the crew when at least half of it is exposed. One result per player per day; "Dig again" is practice only.

## Reddit features used

- **Daily posts**: a scheduler task (`0 0 * * *` UTC) and the app-install trigger create the day's custom post; a mod menu item ("Strata: start today's dig") does the same. A redis key stops duplicates. Each post carries its own `dayKey` in `postData`, so old posts keep their own artifact.
- **Shared artifact**: shard assignment is balanced so the plate fills evenly; the first real finder of each shard is recorded with name and grade.
- **Streaks**: consecutive-day digs, stored server-side per user.
- **User flair**: Field Hand (1+ digs), Surveyor (7+), Curator (20+), set with `reddit.setUserFlair`. This needs the app to have flair permission in the subreddit; failures are ignored.
- **Comments**: the result card asks players to post their grade and find location in the thread, and the share button uses the native share sheet.
- **Journeys**: `permissions.journeys` is enabled in `devvit.json`.

### Site volunteers (solo-play fallback)

Small subreddits can have one player, which would leave the board looking dead. To keep the reconstruction readable, the board also shows clearly labelled **site volunteers**: deterministic, non-player finds that ramp from 0 to about 40% of the shards over each UTC day. They are drawn in sepia with hatching, labelled "Site volunteer" in the legend and on tap, never claim the viewer's own shard, and are always overridden by a real find. The **diggers** count and all streaks and flair only ever count real players. This is a presentation fallback, not fake users.

## Develop

Requires Node 24+. You need a Reddit developer account and `devvit login` first.

```
npm install
npm run dev        # watch-build client and server
npm run playtest   # devvit playtest against your test subreddit
npm run build      # production bundles (public/*.js, dist/server)
npm test           # types, lint, unit tests, build
```

Do not run `devvit publish` until you are ready to go live.

## Architecture

```
devvit.json        entrypoints, permissions, scheduler, menu, triggers
public/            splash.html (feed card), game.html (expanded), built *.js
src/client/        splash.ts, game.ts (dig + board), board.ts, dom.ts, fetch.ts
src/server/        server.ts (router), game.ts (endpoints), db.ts (redis), post.ts
src/shared/        api.ts (typed endpoints), strata.ts (rules), plate.ts (artifact)
```

The plate, grading, day numbering and volunteer schedule live in `src/shared`, so client and server always agree. The dig itself runs on the client; the server stores the result.

### Endpoints

| Endpoint                                 | Method | Purpose                                                 |
| ---------------------------------------- | ------ | ------------------------------------------------------- |
| `api/init` (`?peek=1` for the feed card) | GET    | Day, your shard, board, diggers, streak                 |
| `api/finish`                             | POST   | Save your dig once per day, update board, streak, flair |
| `api/gallery`                            | GET    | Last 7 days of digs                                     |
| `internal/scheduler/daily-post`          | POST   | Daily post cron                                         |
| `internal/on/app/install`                | POST   | Create today's post on install                          |
| `internal/on/menu/new-post`              | POST   | Mod menu: create today's post                           |

### Redis keys

| Key                      | Type    | Contents                        |
| ------------------------ | ------- | ------------------------------- |
| `strata:post:{day}`      | string  | `{id,url}` of the day's post    |
| `strata:post:{day}:lock` | counter | 5-minute creation lock          |
| `strata:{day}:assign`    | hash    | user -> shard                   |
| `strata:{day}:finds`     | hash    | shard -> first finder `{u,g,e}` |
| `strata:{day}:results`   | hash    | user -> saved dig (one per day) |
| `strata:{day}:stats`     | hash    | `diggers` counter               |
| `strata:streak:{user}`   | string  | `{last,current,best}`           |
| `strata:digs:{user}`     | string  | lifetime dig count              |

The dig is computed on the client and reported to the server, so a determined player could forge a result. The server clamps values and recomputes the grade, but this is a casual daily game, not a competitive leaderboard.

## Docs

- [Player guide](docs/PLAYER_GUIDE.md): how to play, grades, tips and FAQ
- [Developer guide](docs/DEV_GUIDE.md): setup, architecture, endpoints, Redis keys and design decisions
- [Features](FEATURES.md) and [Changelog](CHANGELOG.md)
- [Devpost submission](DEVPOST.md): paste-ready text and demo shot list
