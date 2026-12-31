# Live Firestore rules (whs-teamhcp-trg-26-app)

- `firestore.rules`: the ruleset to publish. Robbie pastes it into the Firebase console himself.
- `firestore.2026-12-31-courses.rules`: live on 31 Dec 2026 before the buddies change. To undo only that change, paste this file.
- `firestore.2026-12-31-before.rules`: the live rules before the security change of 31 Dec 2026 (shared courses, plan fields). To go back to that point, paste this file.
- `firestore.2026-12-24-before.rules`: the live rules as they were on 24 Dec 2026, before the Tournaments block. To go back, paste this file.

Keep this file equal to what is published in the console. Every change goes through a pull request.
