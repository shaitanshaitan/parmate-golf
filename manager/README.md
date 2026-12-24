# Parmate Scramble Manager (work in progress)

The admin side of Parmate for group tournaments, rebuilt from a clean sheet.
First customer: The Internationals (monthly individual Stableford and net strokeplay, Golf Amsteldijk).

## Rules for this folder

- All manager work lives in `manager/` and is built on branches named `manager/...`.
- The live player app (`player/`, served at play.parmate.golf) is never changed from here.
  The "Player app guard" check fails any pull request that touches it.
- A player app change that is really needed is first written up (what and why),
  approved by Robbie, and then built on its own branch. Robbie adds the label
  `player-app-approved` to that pull request; only then does the guard pass.
- Work is shown on Netlify deploy previews. Nothing goes to production until Robbie decides.
- Prototypes use a separate test Firebase project, never the live one.

## References

- Flow: the "Internationals tournament journey v1" doc
- Research: the "Tournament admin research" doc
- Screens: the "Parmate Tournaments artboards v1" design canvas
- Old admin tool (reference only, not reused by default): `organizers/index.html`

## League (match play), branch manager/matchplay (19 Dec 2026)

A second competition type next to the monthly events, built from the League artboards: every member can play every
member once or twice over a season, every match counts (win 2, tie 1, loss 0), players plan their own matches, 9 holes
match play with handicap, and the top 4 play off after the season.

- `js/matchcore.js` match play maths (strokes, holes, closeout, sudden death, table with tiebreaks). Tests: `tests/match.test.js`.
- `js/league.js` data and actions (`groups/{gid}/leagues/{lid}/matches/{mid}`), plus TEST helpers.
- `js/league-play.js` member screens (tab League in the group), `js/league-admin.js` manager screens (menu Match play League).
- `css/league.css` styles; rules: the `leagues` block in `firestore.rules`.
- Click-through: `tests/league.test.js` (Playwright, against `python3 -m http.server 8765` in `manager/`).
