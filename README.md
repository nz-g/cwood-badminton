# cwood-badminton
Collingwood badminton tracking: Elo rankings, awards and match history for the Cwood Smash Lab league.

* **Site:** https://nz-g.github.io/cwood-badminton/ (static, served from this repo)
* **Saving scores:** goes through a small Cloudflare Worker that holds the GitHub token, so no secret is ever
  shipped to browsers. Setup steps: [`worker/README.md`](worker/README.md)
* **Tests:** [`tests/README.md`](tests/README.md)
