# Maintain Vesta

## Set up the official browser site

1. Verify `theblockchaingods.com` under the owner's GitHub Pages settings. Add GitHub's exact TXT name and value at the DNS provider, then keep the record after verification. A TXT record is a short text line that proves you own a domain.
2. In the repository's Pages settings, choose **GitHub Actions** as the source. Set the custom domain to `vesta.theblockchaingods.com`.
3. At the DNS provider, add a CNAME named `vesta` pointing to `theblockchaingods.github.io`. A CNAME record points one name at another. Use DNS only and TTL Auto or 3600. Leave the main site alone.
4. When DNS is ready, run **Publish Vesta to Pages** from main. The browser build copies `pages/CNAME` to the site root.
5. Wait for DNS and the certificate. Enable **Enforce HTTPS** and confirm HTTP redirects to HTTPS. [Official browser site](https://vesta.theblockchaingods.com)

## Build a desktop draft

Run **Build Vesta desktop installers and draft a release** from main. Enter the version from the Tauri config without the leading v. It builds Windows x64, Apple Silicon and Intel Mac installers.

Use **build_only** when updating the assets on an existing draft. Review the files and compare their SHA-256 checksums before publishing.

## Publish the release

Open the draft on GitHub, confirm the 4 files and their SHA-256 values match SHA256SUMS.txt, then publish it as the latest release.
