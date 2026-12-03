# Changelog

All notable changes to Strata are recorded here.

The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).
Dates are UTC.

## [Unreleased]

## [0.0.1] - 2026-12-02

First Devvit Web release, ported from the standalone prototype.

Status: uploaded to Reddit as a version, not published. The app is not
live for general use until it is published.

### Added

- Daily dig: each UTC day a procedurally generated glazed plate is broken
  into 12 shards. Each player is assigned one shard and digs it out of a
  soil grid.
- Two digging tools: Brush (slow, safe) and Pick (fast, cheap, cracks the
  glaze near the surface). Digging draws on a stamina bar.
- Crop marks in the grass hint at where a shard is buried, with decoys.
- Lift step that grades the shard as Museum piece, Display quality, Study
  collection or Fragmentary.
- Shared reconstruction board. Real finds fill in shards; the first real
  finder of each shard is recorded with name and grade.
- Site volunteers: clearly labelled, non-player finds that fill the board
  over the day, never more than 40 percent of shards, always overridden by
  real finds.
- Streaks (consecutive UTC days with a saved dig) and lifetime dig counts.
- User flair tiers: Field Hand (1 dig), Surveyor (7), Curator (20).
- Daily post created by a scheduler at 00:00 UTC, on app install, or from
  a mod menu item. Each post carries its own day key.
- Splash card (feed) with a read-only peek of the day, and an expanded
  game view.
- Past digs list (last 7 days) on the board.
- Native share sheet for the result card, plus a prompt to post the grade
  and find location in the comments.
- How-to-play overlay, shown on first visit and from the help button.
- Unit tests for the shared rules and server routing.
