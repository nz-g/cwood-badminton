# UAT review — Cwood Smash Lab

Review date: 2026-12-09
Branch: `fix/secure-github-token`

## Security / token fix
- Removed the Base64-encoded GitHub PAT from `js/config.js`.
- Corrected repository owner from `nz-gitweb` to `nz-g`.
- Replaced browser-side GitHub write calls with a Cloudflare Worker API.
- Added Worker source at `worker/index.js` and setup instructions in `SECURE_API_SETUP.md`.
- Admin login now validates against the Worker; data writes and audit-log writes happen server-side.
- **Deployment still required:** configure Worker secrets/variables and set `API_BASE_URL` before admin writes can work.
- **Immediate action:** revoke the previously exposed PAT. Removing it from current source does not invalidate it or remove it from Git history.

## Code-path review

### ELO
The current implementation replays matches in array order from a 1000 baseline. Each match calculates expected outcome from the two teams' average current ELO, applies a K=32 team delta to every player on that side, and applies equal/opposite deltas to the other side. This is internally zero-sum for valid matches. Replaying the full match list means an edit or deletion will affect subsequent ratings when the application recalculates.

### Player statistics and awards
The replay recalculates matches, wins, losses, points for/against, win rate, points ratio, partner count, upset wins, current streak and maximum streak. Award leaderboards are derived from these replayed values. Age brackets are player metadata and filter the displayed rankings; they do not alter ELO math. Existing 80-90 values in `data.json` were left unchanged.

### Edit / delete behavior
Editing changes the stored score and recalculates all stats after a successful save. Deleting removes the match and recalculates all stats after a successful save. No separate stored ELO deltas need to be reversed because ratings are recomputed from match history.

## UAT status / limitations
This was a source-level review, not a live browser test against a deployed Worker. No production match data was modified.

Before sign-off, test in a disposable copy or with a planned test match:
1. Record a doubles match and confirm all four players' match counts and W/L records.
2. Confirm winners gain and losers lose ELO, with team deltas balancing.
3. Confirm partner counts, points for/against, upset wins, streaks and award positions.
4. Edit the score without changing the winner; confirm all affected stats recalculate.
5. Edit the score so the other side wins; confirm W/L, ELO, upset and streak results recalculate.
6. Delete the test match; confirm the four players and all award/ranking views return to their pre-test state.
7. Change a player's age bracket; confirm only age-filter placement changes, not match-derived stats or ELO.
8. Confirm a failed save does not get mistaken for a successful save and reload to check server data.

## Issues to address before production UAT
- The current UI only records doubles, despite the stats engine being mostly team-size agnostic. Singles entry is not implemented.
- Score validation currently allows invalid badminton scores (for example 21–20 or 22–21) and edited scores are not range-validated.
- The streak calculation assumes matches are stored chronologically. If older matches are inserted later, streaks can be wrong unless replay is explicitly sorted by match date (with a stable tie-break).
- Client state is mutated before the asynchronous save completes. If a save fails, the in-memory state remains changed until reload; add rollback or reload-on-error before production.
- Concurrent admin writes can race because the frontend does not queue saves or resolve GitHub SHA conflicts.
- The current admin passcode is submitted to the Worker for each write. Use HTTPS, a strong new passcode, and consider short-lived signed sessions/rate limiting for a hardened deployment.
- `Most Improved` is currently identical to net ELO gain from 1000, which is expected under the present model but should be confirmed as the intended award definition.

## Recommendation
Do not call the app production-ready until the Worker is deployed, the old PAT is revoked, score validation and chronological replay are addressed, and the end-to-end add/edit/delete UAT cases above pass.
