# Maintain Vesta

## Set up the official browser site

1. Verify `theblockchaingods.com` under the owner's GitHub Pages settings. Add GitHub's exact TXT name and value at the DNS provider, then keep the record after verification. A TXT record is a short text line that proves you own a domain.
2. In the repository's Pages settings, choose **GitHub Actions** as the source. Set the custom domain to `vesta.theblockchaingods.com`.
3. In Cloudflare DNS, add a CNAME named `vesta` pointing to `theblockchaingods.github.io`. A CNAME record points one name at another. Start with DNS only and TTL Auto. Leave the main site alone.
4. When DNS is ready, run **Publish Vesta to Pages** from main. The browser build copies `pages/CNAME` to the site root.
5. Wait for DNS and the certificate. Enable **Enforce HTTPS** and confirm HTTP redirects to HTTPS. [Official browser site](https://vesta.theblockchaingods.com)
6. Turn on the Cloudflare proxy for the `vesta` record and set SSL/TLS to Full. The proxy is required for Cloudflare Web Analytics and for the usage counter at `/api/e`.

## Anonymous usage counts

Vesta sends anonymous counts to a Cloudflare Worker on `vesta.theblockchaingods.com/api/e`, stored in Workers Analytics Engine for three months. The private dashboard runs at `stats.theblockchaingods.com` behind Cloudflare Access. Every allowed event is listed in `analytics/schema.js`.

Deploy the counter:

1. Run `npx wrangler login` once.
2. In `analytics/worker`, run `npx wrangler deploy`. The `vesta_events` dataset is created on the first write. Logging stays off so IP addresses are never recorded.
3. Optional: run `npx wrangler secret put GITHUB_TOKEN` with a fine grained token that can only read public repositories. It raises the GitHub rate limit for the hourly download snapshot.
4. Open the official site, press F12 and confirm a POST to `/api/e` returns 204 within a few seconds.

Deploy the dashboard:

1. In Cloudflare Zero Trust, add a self-hosted Access application for `stats.theblockchaingods.com` with a policy that allows only your email. Copy its Application Audience (AUD) tag and your team domain, such as `yourteam.cloudflareaccess.com`.
2. Create an API token with only **Account Analytics: Read**.
3. In `analytics/dashboard`, run `npx wrangler deploy`. Until the secrets below exist it refuses every request.
4. Add the secrets with `npx wrangler secret put` for each name: `ACCOUNT_ID`, `ACCESS_TEAM_DOMAIN`, `ACCESS_AUD` and `ANALYTICS_TOKEN`.
5. Open `stats.theblockchaingods.com`, sign in through Access and check that the numbers load.

The dashboard refreshes Active now every 30 seconds, the rest every 5 minutes and downloads every 30 minutes, only while its tab is visible, to keep Analytics Engine query use low.

Changing events: only add new events or append new properties to the end of an event in `analytics/schema.js`, because property order is the storage order. Update the list in the README, run `node tests/analytics.mjs`, and deploy the counter before releasing an app version that sends the new event.

## Build a desktop draft

Run **Build Vesta desktop installers and draft a release** from main. Enter the version from the Tauri config without the leading v. It builds Windows x64, Apple Silicon and Intel Mac installers.

Use **build_only** when updating the assets on an existing draft. Review the files and compare their SHA-256 checksums before publishing.

## Publish the release

Open the draft on GitHub, confirm the 4 files and their SHA-256 values match SHA256SUMS.txt, then publish it as the latest release.
