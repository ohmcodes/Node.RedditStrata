# Features

What Strata does today (version 0.0.1). For the story behind the design
decisions, see `docs/DEV_GUIDE.md`.

## Gameplay

- **One shard per player per day.** Each player is assigned one of 12
  shards of the day's glazed plate. A player digs only their own shard.
- **Two tools.** The Brush is slow, cheap in stamina and safe for finds.
  The Pick is fast and cheap in stamina but cracks the glaze when it hits
  a find near the surface.
- **Stamina.** Digging spends stamina. The amount depends on the size of
  the shard. When stamina runs out, the dig is lifted automatically.
- **Crop marks.** Pale patches in the turf hint at where a shard is
  buried. Some marks are decoys.
- **Brush slows near the find.** The Brush moves more slowly once the
  glaze is close, so players can finish without overshooting.
- **Lift and grade.** Lift ends the dig. The grade is exposed share times
  intact share:
  - Museum piece: 90 percent or more
  - Display quality: 70 to 89 percent
  - Study collection: 40 to 69 percent
  - Fragmentary: under 40 percent
- **Practice digs.** After the saved result, "Dig again" starts a new,
  unsaved practice dig on the same shard.

## Community

- **Shared reconstruction board.** Every real find is placed on one
  plate. Tap a shard to see who recovered it and at what grade.
- **Site volunteers.** Solo or quiet days would leave the board empty, so
  the board shows labelled volunteer finds. They are sepia with hatching,
  appear as "Site volunteer" in the legend and on tap, and never take
  the viewer's own shard. They ramp up over the UTC day to 5 of 12 shards
  at most. Real finds replace them. Volunteers are not counted as diggers,
  in streaks, or in flair.
- **Diggers count.** The number of real players who saved a dig today.
- **Past digs.** The last seven days, with the name of each plate and how
  many shards were recovered.
- **Comment prompt.** The result card and the daily post both ask players
  to post their grade and find location in the comments.
- **Share.** The result card opens the native share sheet with the grade,
  shard number and exposure. If sharing is unavailable, the text is copied.

## Daily content

- **Scheduled post.** A scheduler task creates the day's post at 00:00 UTC
  (cron `0 0 * * *`).
- **Create on demand.** The app install trigger and a subreddit mod menu
  item ("Strata: start today's dig") also create the day's post if it does
  not exist yet.
- **Duplicate protection.** A stored post record per day, plus a short
  lock, stops two triggers from creating two posts for the same day.
- **Self-describing posts.** Each post stores its own day key, so old posts
  keep showing their own plate and board.
- **Deterministic plates.** The plate, its name, glaze, form and shard
  layout come from the day key. Every client and the server agree.

## Reddit integration

- **Devvit Web interactive post.** Two entry points: a splash card for the
  feed (`splash.html`, tall) and an expanded game view (`game.html`).
- **Sign-in aware.** Logged-in players get an assigned shard, a saved
  result, a streak and flair. Logged-out visitors can practise; nothing
  is saved and they are shown a login prompt after a dig.
- **User flair.** Field Hand, Surveyor and Curator are set with
  `reddit.setUserFlair` when a player reaches 1, 7 or 20 lifetime digs.
  This needs flair permission in the subreddit. If it fails, the dig is
  still saved and the failure is logged.
- **Persistent state.** Results, shard assignments, finds, streaks and dig
  counts are stored in Devvit Redis.
- **Journeys.** The `journeys` permission is declared in `devvit.json`.
  No code path uses it yet.

## Accessibility and onboarding

- **How to play.** A six-step overlay opens on first visit and from the
  help button. It explains looking for crop marks, digging, the two tools,
  switching to the Brush near the glaze, stamina and Lift.
- **Hints in context.** The game shows short hints in order as a player
  discovers things: stamina cost, glaze showing through, the find being
  uncovered.
- **Crack warning.** The first time the Pick cracks a find, a message
  explains why.
- **Haptics.** Where the device supports it, a short vibration marks a
  crack.
- **Splash preview.** The feed card shows the day's plate, the shard count
  and the streak before the player opens the game.
- **Offline handling.** If the server cannot be reached, the game still
  loads, says the dig will not be saved, and lets the player practise.

## Known limitations

- **Client-side digging can be forged.** The dig runs in the browser and the
  server receives only two fractions (exposed and intact). The server clamps
  both to 0 to 1, rounds them, and recomputes the grade. It cannot verify
  the digging itself. Strata is a casual daily game, not a competitive
  leaderboard.
- **Flair needs permission.** Flair is set only if the app account is
  allowed to set user flair in the subreddit. Otherwise the upgrade is
  silently skipped (it is logged on the server).
- **Journeys are declared, not used.** The permission exists in
  `devvit.json`, but no feature depends on it.
- **Volunteers are a presentation fallback.** They are not players. Counts
  labelled "diggers", streaks and flair never include them.
- **Shards from weak digs are not on the board.** If a player exposes less
  than half their shard, the result is saved (streak, digs and diggers
  count) but the shard is not placed on the board, so it stays a gap.
- **Practice digs use random seeds.** "Dig again" is random per attempt, so
  a practice dig is not the same as the saved one.
- **Past digs show the last seven days only.**
