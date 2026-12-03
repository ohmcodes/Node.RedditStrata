# Strata: jam submission form (copy and paste)

## Project name

Strata

## Elevator pitch (under 200 characters)

A daily archaeology dig on Reddit. Brush out your one shard of today's buried plate, and the whole subreddit rebuilds the artifact together.

(140 characters)

---

## Inspiration

Most daily games are something you win alone and then post a score. We wanted a daily game where your small result is one piece of something bigger, the way an excavation crew recovers a broken object fragment by fragment. Nobody digs up a site alone, and that felt like a good fit for a subreddit.

We also wanted the game to feel physical: soil coming away under a brush, a flash of glaze, the worry of a pick hitting too close.

## What it does

Every day a new Strata post appears with a procedurally generated glazed plate that has been broken into 12 shards and buried.

- **One shard each.** Each player is assigned one shard and digs it out of a soil grid. Faint crop marks in the grass hint at where it lies, and some of them are decoys.
- **Two tools, one choice.** The Brush is slow and safe. The Pick is fast, but it cracks the glaze if you hit near the surface. Stamina is limited, so you have to decide when to switch.
- **Lift and grade.** Lifting grades your find on how much is exposed and how much is intact: Museum piece, Display quality, Study collection or Fragmentary.
- **Rebuild together.** Your shard slides onto a shared reconstruction board for that day's plate. Tap any shard to see who recovered it.
- **Reddit-native loop.**
  - A new post appears every day.
  - Your result goes out through the native share sheet.
  - The result card invites you to post your grade and dig spot in the comments.
  - Daily streaks and flair tiers mark regulars: Field Hand, Surveyor and Curator.
- **Never an empty site.** On quiet subreddits, clearly labelled site volunteers slowly fill missing shards over the day. Real finds always replace them, and they never count as players.

## How we built it

- **Devvit Web.** A light splash card for the feed and a full-screen game view, using an interactive post with two entry points.
- **TypeScript and HTML canvas only.** There's no game engine, so it stays small: the game is about 27 KB and the splash about 15 KB.
- **Procedural daily content.** A seeded generator, keyed on the date, makes each day's plate: glaze, motif, form and the shard split. Each post stores its own day key, so old posts keep their own artifact.
- **Shared rules module.** The client and server import the same code for plate generation, grading, day numbering, flair and the volunteer schedule, so they always agree.
- **Redis on the server.** It stores shard assignments (least-found first, so the plate fills evenly), one result per player per day (written atomically if none exists yet), first finders, streaks and dig counts.
- **Scheduler, menu and trigger.** A daily cron job creates the post. A moderator menu item and the app install trigger can create it too, guarded against duplicates.
- **Prototyped first.** We built 12 different daily-game prototypes in a quick Vite sandbox, played them all and picked Strata to finish.

## Challenges we ran into

- **Filling the plate fairly.** Random assignment left holes and duplicates, so players are sent to the least-recovered shards first.
- **The one-player subreddit.** A shared artifact looks dead when only one person is playing, as with a judge in a small test sub. Volunteers solve this, but we had to make them honest: they're drawn differently, labelled and left out of every player count.
- **One result per day.** Double taps and retries must never save twice, so the result is stored with an atomic write that only succeeds if no result exists yet.
- **Trusting the client.** The dig runs in the browser, so the server clamps what it receives and recomputes the grade itself.
- **Tuning the hints.** The first crop marks gave the location away. We weakened them and added decoys so reading the turf is a skill.

## Accomplishments that we're proud of

- The full daily loop works on Reddit: the post appears, you dig, lift and grade, your shard joins the board, and your streak and flair update.
- Brushing soil away feels tactile on a phone.
- Every day has new content with no manual authoring.
- Our quiet-day fallback keeps the game feeling alive without faking a single player.

## What we learned

- A collective game needs a plan for when there are few players, and the plan should be honest.
- Storing the day on each post rather than in the app keeps history correct.
- Small and fast beats feature-heavy inside a feed: the splash card has to draw instantly.
- Prototyping many ideas quickly and playing them made the final choice easy.

## What's next for Strata

- Weekly "excavation seasons" in which a week of plates forms a museum shelf in the subreddit.
- Rarer finds such as maker's marks, signatures and complete vessels, which get special flair.
- A subreddit museum gallery of past plates and their top finders.
- Community-voted glazes and motifs that feed into tomorrow's generator.
- Reddit Journeys instrumentation and more server-side checking of digs.

---

## Built with (25 tags, comma-separated)

devvit, devvit-web, reddit, reddit-api, typescript, javascript, html5, css3, canvas, html5-canvas, node.js, redis, esbuild, vite, biome, node-test-runner, npm, git, procedural-generation, seeded-rng, web, mobile-web, interactive-posts, daily-puzzle, game-development

---

## Try it out links

- App listing: https://developers.reddit.com/apps/strata-dig
- Demo post (playable): [paste the URL of the dig post in r/strata_dig_dev]
- Playtest subreddit: https://www.reddit.com/r/strata_dig_dev
- Source code: [paste the GitHub repo URL once it's pushed]

---

## Images (up to 15): what to capture

Take these on your phone in r/strata_dig_dev (portrait), plus a couple on desktop. Suggested order:

1. **Cover:** the feed card showing the plate, "Dig #N" and the shard count (crop to 3:2 for the Devpost thumbnail).
2. The feed card in the subreddit feed, so the post reads as part of Reddit.
3. The how-to-play panel on first open.
4. The untouched site: turf with faint crop marks.
5. Brushing in progress, with soil peeled back in layers.
6. Pick strokes, with the crack warning or cracked glaze visible.
7. The first glimpse of glaze colour through the soil.
8. The stamina bar running low, mid-dig.
9. The lift moment or result card with the grade (try for "Museum piece").
10. Your shard sliding onto the reconstruction board.
11. The board with shard details open after tapping a shard (finder name).
12. The board with volunteer shards visible (sepia, hatched) and the legend.
13. The share sheet open with the result text.
14. Your flair (Field Hand) next to your name in the comments.
15. Two different days' plates side by side, showing that the daily content changes. Use the "Past digs" list or two posts.

Tip: comment your grade under the post before capturing 14, so the comment thread doesn't look empty.

---

## Video demo (30-60 seconds)

Ready-made: `media/strata-demo.mp4` (41 s, 1080x1920, captioned, no audio), recorded from the
local mock preview with `node tools/record-video.mjs` (needs the mock server and ffmpeg).
Upload it to YouTube (unlisted is fine) and paste the link into the form.

The shot list below is for recording your own version on Reddit itself.

Record on a phone screen, then trim to about 50 seconds. Captions are enough, and voice is optional.

| Time | Shot | Caption |
| ---- | ---- | ------- |
| 0:00 | Scroll the feed and stop on the Strata card | "Every day, a plate is broken into 12 shards and buried." |
| 0:05 | Tap Start dig; the site opens | "Each player digs one shard." |
| 0:09 | Close-up of crop marks | "Crop marks hint where it lies. Some lie." |
| 0:14 | Brush strokes, soil peeling away | "The Brush is slow and safe." |
| 0:21 | Switch to the Pick, fast strokes, a crack | "The Pick is fast, but it cracks the glaze." |
| 0:28 | Glaze revealed, stamina low, back to the Brush | "Mind your stamina." |
| 0:34 | Press Lift; grade card | "Lift it and get graded." |
| 0:39 | Shard slides onto the shared board; tap a shard to show the finder | "Your shard joins the subreddit's rebuild." |
| 0:46 | Share sheet, then a comment with flair | "Share, compare and keep your streak." |
| 0:52 | End card: "Strata · a daily dig on Reddit" plus the app link | |

Upload to YouTube (unlisted is fine) and paste the link into the form.
