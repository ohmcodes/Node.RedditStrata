# Strata: Devpost submission

Paste-ready text for the Reddit "Game of the Day" hackathon on Devpost.
Deadline: Tue Dec 8 2026, 6:00 PM PT.

---

**Project name:** Strata

**Tagline (under 200 characters):**
A daily archaeology dig on Reddit. Everyone digs one shard of a glazed plate, and the subreddit rebuilds the artifact together.

**Links**

- App listing: https://developers.reddit.com/apps/strata-dig
- Playtest subreddit: r/strata_dig_dev
- Demo post: [paste post URL]

---

## Inspiration

Most Reddit games ask you to win on your own. We wanted a daily game where
each player's small result is one piece of something shared, the way a
community finds and rebuilds a broken object from fragments. Archaeology
fits: nobody digs up a whole site alone.

## What it does

Every UTC day, Strata creates a new post with a glazed ceramic plate that has
been smashed into 12 shards and buried. Each player gets one shard, digs it out
of a soil grid, and grades it when they lift it.

- Two tools: the Brush is slow and safe, the Pick is fast but cracks the glaze
  near the surface.
- Digging uses limited stamina. Crop marks in the grass hint at where a shard
  is buried, and some are decoys.
- The grade is exposed share times intact share: Museum piece, Display quality,
  Study collection or Fragmentary.
- Each player's shard joins a shared reconstruction board. Tap any shard to see
  who recovered it.
- Players share their result through the native share sheet and post their
  grade and find location in the comments.
- Streaks and flair (Field Hand, Surveyor, Curator) reward daily play.
- Site volunteers fill empty shards on quiet days. They are clearly labelled as
  non-player finds, and real finds always replace them.

## How we built it

- **Devvit Web.** A splash card for the feed and an expanded game view. The
  daily post is created by a scheduler task (00:00 UTC), on app install, or
  from a subreddit mod menu item. Each post stores its own day key.
- **Shared rules in TypeScript.** Plate generation, day numbering, grading,
  flair and the volunteer schedule live in one module that both the client and
  the server import, so they always agree.
- **Client-side dig.** The digging runs in the browser on a canvas soil grid,
  seeded from the day and the player's shard. The server stores the result.
- **Server-side results.** The server clamps the two submitted fractions,
  recomputes the grade, stores one result per player per day with an atomic
  Redis write, and updates the board, streak and flair.
- **Redis.** Results, shard assignments, first finds, streaks and dig counts.
  Each shard is assigned to the least-loaded slot so the plate fills evenly.

## Challenges

- **Fair shard assignment.** Random assignment leaves gaps and duplicates. We
  balance assignments per shard, and rank already-recovered shards last so
  new players go to the missing pieces.
- **Solo and quiet subreddits.** A board with one player looks dead. Volunteers
  fill the board, but they are labelled, drawn differently, and kept out of
  every count, so the game never pretends to have players it does not have.
- **Keeping one result per day.** A double tap or a retry must not save two
  results. An atomic set-if-absent write handles this.
- **Client trust.** The dig runs on the client, so a result can be forged. The
  server limits what it accepts and recomputes the grade, and we say so
  plainly in the docs. This is a casual daily game, not a leaderboard.

## Accomplishments

- A complete daily loop in code: a post is created, a player digs and saves a
  result, the board, streak and flair update, and the result card prompts
  for comments.
- Volunteers that keep a one-player subreddit readable without faking any user,
  streak or diggers count.
- Shared rules in one place, with unit tests for grading, day numbering, flair
  and the volunteer ramp.

## What we learned

- A shared artifact needs a small, honest fallback for quiet days. Labelling
  the fallback clearly kept it from feeling dishonest.
- Putting the day key on each post, not on the app, keeps old posts correct.
- Keep anything both sides must agree on in one shared module.

## What's next

- Publish the app once the hackathon is over and the rules allow it.
- Move more of the dig check to the server if the game grows a leaderboard.
- Use Reddit Journeys, which the app declares in its permissions but does not
  use yet.

## Built with

- Reddit Devvit Web (interactive post, scheduler, menu item, Redis, user
  flair, share sheet)
- TypeScript
- HTML canvas (no game engine)
- esbuild
- Biome
- Node.js 24

---

## Submission checklist

- [ ] App listing link: https://developers.reddit.com/apps/strata-dig
      (Confirm with the hackathon rules how judges can reach the app while it
      is uploaded but not published.)
- [ ] Demo post link in r/strata_dig_dev: [paste post URL]
- [x] README in the repository root
- [ ] Optional: demo video under 1 minute (see the shot list below)
- [ ] Optional: repository link
- [ ] Optional: feedback survey

## Demo video shot list (50 seconds)

| Time  | Shot                                                                                                  | Voice or caption                                                         |
| ----- | ----------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------ |
| 0:00  | Feed card on a Reddit post: the plate name, "Dig #N", the shard count                               | "Every day a plate is smashed into 12 shards and buried."                |
| 0:06  | Tap Start dig; the expanded game opens on the crop-marked turf                                       | "Everyone digs one shard. Crop marks hint where it is."                 |
| 0:12  | Drag with the Brush; soil peels back in layers                                                       | "The Brush is slow and safe."                                            |
| 0:20  | Switch to the Pick; a few strokes, then a crack warning                                             | "The Pick is fast, but it cracks the glaze near the surface."           |
| 0:28  | Colour shows through; switch back to the Brush; stamina bar drops                                    | "Watch your stamina."                                                    |
| 0:34  | Press Lift; the grade card shows; the shard slides onto the board                                    | "Your grade, and your shard joins the shared plate."                    |
| 0:41  | Tap a shard on the board to show who found it; then Share                                            | "Tap any shard to see who recovered it."                                |
| 0:46  | End card: app listing link and the playtest subreddit                                                | "Strata. A daily dig, built with Devvit Web."                           |
