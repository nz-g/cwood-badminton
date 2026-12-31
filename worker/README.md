# Cwood Smash Lab: save server (Cloudflare Worker)

GitHub Pages can only serve static files, so something has to hold the GitHub credential that lets
the site save scores. That used to be a token embedded in `js/config.js`, which meant **anyone who
opened the site could read it** (base64 is not encryption). This Worker is the replacement:

```
phone/iPad  ──(passcode + "add this match")──▶  Worker  ──(GitHub token, kept secret)──▶  data.json
```

* The token and the admin passcode live only in Cloudflare, as encrypted secrets.
* The website can only ask for five things: add / edit / delete a match, add / edit a player.
  Each is validated (scores, names, age brackets, players must exist, and so on) and applied to the
  **newest** `data.json`, so two devices can't overwrite each other and a stale page can't wipe data.
* Every change is still appended to `logs/YYYY-MM.log`, now by the server.
* Reading the standings is unchanged: the site reads `data.json` straight from GitHub.

Cost: free (Cloudflare's free plan allows 100,000 requests a day; this league will use a few dozen).

## One-time setup (about 15 minutes, no command line needed)

### 1. Revoke the old tokens (do this first, today)
Three different tokens were committed to this repo's history (in `js/config.js`, `index.html` and
`v2.html`). The repo is public, so treat all of them as stolen.
GitHub → your avatar → **Settings → Developer settings → Personal access tokens** (check both
*Fine-grained tokens* and *Tokens (classic)*, and check both the `nz-g` and `nz-gitweb` accounts) →
**Delete** every token you don't recognise or no longer need.
Deleting the token is what protects you. You do **not** need to rewrite git history.

### 2. Create the new GitHub token
Settings → Developer settings → Personal access tokens → **Fine-grained tokens → Generate new token**
* Name: `cwood-badminton-worker`; Expiration: 1 year (put a reminder in your calendar)
* Repository access: **Only select repositories → `nz-g/cwood-badminton`**
* Repository permissions: **Contents → Read and write** (leave everything else as "No access")
* Generate, and copy the token (starts with `github_pat_`). You'll paste it into Cloudflare next and
  nowhere else. It never goes in the repo.

### 3. Create the Worker
1. Sign up / log in at <https://dash.cloudflare.com> (free).
2. **Workers & Pages → Create → Create Worker** → name it `cwood-badminton-api` → **Deploy**.
3. Click **Edit code**, delete everything, paste the entire contents of `worker/worker.mjs`, **Deploy**.
4. **Settings → Variables and Secrets → Add**, type **Secret**:
   * `GITHUB_TOKEN`: the token from step 2
   * `ADMIN_PASSCODE`: a **new** passcode. The old ones (`cwood`, `badminton123`) are in the public
     git history, so don't reuse them. A short phrase of 3 random words is easy to type on a phone
     and hard to guess. Anyone who has this can edit scores, so share it only with scorers.
5. Open the Worker's address (`https://cwood-badminton-api.<your-name>.workers.dev`) in a browser.
   You should see `{"ok":true,"service":"cwood-badminton-api"}`.

### 4. Point the website at it
Edit `js/config.js` and replace the `API_URL` value with your Worker's address (no trailing slash).
You can do this in the GitHub web editor on the pull request's branch before merging.

### 5. Check it works
Open the site → **Admin** → enter the new passcode → record a test match → confirm it appears,
then **Delete** it from the Game History. Look at `data.json` and `logs/` in the repo to see the commits.

## Day-to-day

* **Changed the passcode?** Cloudflare → the Worker → Settings → Variables and Secrets → edit `ADMIN_PASSCODE`.
* **GitHub token expired?** The admin sees *"The server's GitHub token was rejected"*. Repeat step 2 and
  update the `GITHUB_TOKEN` secret.
* **Brute-force guessing:** a wrong passcode is delayed by 0.4 s. For more protection add a Cloudflare
  rate-limiting rule (Security → WAF → Rate limiting rules) on the Worker's address, e.g. 10 requests/minute per IP.
* **Moved or renamed the repo/site?** Set the plain-text variables `GH_OWNER`, `GH_REPO`, `ALLOWED_ORIGIN`
  (defaults: `nz-g`, `cwood-badminton`, `https://nz-g.github.io`).
* **Command-line deploy instead:** `cd worker && npx wrangler deploy`, then
  `npx wrangler secret put GITHUB_TOKEN` and `npx wrangler secret put ADMIN_PASSCODE`.

## Limits worth knowing
* The passcode is a single shared secret (fine for a club league, not a bank). Anyone who knows it can
  edit anything; the audit log in `logs/` records what changed but not who did it.
* GitHub's file API reads `data.json` reliably up to 1 MB, which is roughly 2,900 matches (each match is about 340 bytes). That is many seasons of a weekly league.
