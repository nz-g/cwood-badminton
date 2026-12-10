# Secure GitHub API setup

The former frontend configuration contained a publicly readable Personal Access Token. Revoke that token immediately in GitHub Settings → Developer settings → Personal access tokens. Do not reuse it.

## Cloudflare Worker deployment
1. Create a Cloudflare Worker and deploy the code in `worker/index.js`.
2. Configure Worker variables:
   - `GH_OWNER`: `nz-g`
   - `GH_REPO`: `cwood-badminton`
   - `ALLOWED_ORIGIN`: `https://nz-g.github.io`
3. Configure Worker secrets:
   - `GITHUB_TOKEN`: a new fine-grained PAT scoped only to this repository, with Contents read/write permission.
   - `ADMIN_PASSCODE`: choose a new strong admin passcode (the old passcode was in public JavaScript).
4. Set `API_BASE_URL` in `js/config.js` to the Worker URL and publish the Pages site.

The GitHub token stays server-side in Worker secrets. The frontend sends the admin passcode to the Worker for validation; it is never stored in the repository. The Worker validates the allowed browser origin and admin passcode before writing data.

## UAT note
The Worker endpoint must be deployed and configured before admin login and write operations can work. Public read-only access continues to load data from the GitHub raw file.
