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
