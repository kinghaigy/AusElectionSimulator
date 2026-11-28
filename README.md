# Preference Flow — Australian Election Simulator

**Live:** https://kinghaigy.github.io/AusElectionSimulator/

A browser-only simulator of how preferences flow in an Australian House of Representatives seat
(full preferential / instant-runoff voting), driven by each party's **how-to-vote card**.

No build step or dependencies: open `index.html` in a browser (or run `npm start` and visit
http://localhost:8080).

## Features

- **How-to-vote cards** for Red, Blue, Green and Orange. Drag (or use ▲▼) to reorder preferences;
  each card's own party is always #1. Set each party's primary vote; the remainder goes to the grey
  **Other** card (minor parties & independents), which has no card and is distributed first with
  random preferences. A party at 0% does not stand.
- **Voter obedience** (default 90%): the share of each party's voters who follow the card exactly.
  The rest vote 1 for their party and number the others randomly.
- **Animated count**: ballots fly into bars, the lowest party is excluded and its ballots fly to
  their next preferences. Each bar is stacked by the voter's **first preference** colour; striped
  blocks are random preferences (disobedient voters or Other). Includes a narration line, a 50%
  line, a winner banner and an AEC-style distribution-of-preferences table. Play/pause, step,
  jump and speed controls.
- **History**: after a count finishes you're offered to save it. Saved runs keep every parameter
  and the full count, and the History list shows the winner, rounds to win, the winner's primary
  and final share, the primaries, every card and the obedience at a glance. Replay, load the setup
  back into the editor, rename (double-click), delete, export/import JSON.
- **Settings** (local storage): party aliases, electorate size, default speed, auto-play, and an
  option to continue to the two-candidate-preferred count after a winner.
- Hover tooltips on every control.
- An optional **seed** makes the random parts repeatable.

## Counting rules modelled

1. Count first preferences. A party with more than 50% of the votes still in the count wins.
2. Otherwise Other is excluded first, then the party with the fewest votes; its ballots move at
   full value to each voter's next continuing preference.
3. Ties for last are broken by countback to earlier counts, then by lot.

## Layout

- `js/engine.js` — pure, seeded counting engine (also loadable in Node).
- `js/playback.js` — chart rendering and count animation.
- `js/app.js` — setup cards, settings, history and save flow.
- `js/storage.js`, `js/common.js`, `js/tooltip.js` — storage, shared helpers, tooltips.

## Tests

```sh
npm test
```
