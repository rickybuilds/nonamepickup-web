# Password-protect Wrapped on the existing V3 website

Use the existing V3 checkout and /v3/ publisher. There is one frontend. Only /v3/wrapped.html and /v3/wrapped-data/ require authentication. Visiting the protected page and signing in reveals the launch banner, archive and player links in the same browser tab. The session hint controls discoverability only. Nginx checks every file. No password goes in Git, JS, a query string or Vite settings.

## Prerequisites before an approved update

- The existing publisher requires the V3 read-only match API. The candidate branch feature/v3-match-preview-api contains api/src/routes/matches.js and api/src/lib/matchArchive.js on the main baseline. Review and release this API change separately through the normal API deployment process. Leave the web root on main. The preview route skips MVP persistence and the archive exposes previewMatch=true. No bot restart or schema migration is required by these two files. Verify both the list flag and a known completed match at /api/match/ID/preview. No fallback to the older GET.
- Prepare the private data archive offline. From a full review branch checkout run the following with Node 24 or newer and an existing generated archive as described in WRAPPED.md.

    node scripts/package-wrapped-review.mjs /private/archive /private/elo.db /private/bundle
    cp scripts/stage-wrapped-review.sh deploy/nginx/wrapped-review.conf /private/bundle/
    tar -C /private/bundle -czf /private/wrapped-only.tgz .

The data reflects the snapshot's privacy preferences. Regenerate if they change. Keep the archive outside all public roots. A reviewer can read all included recaps. No database or website build belongs in this package.

## One-time setup on the webserver after approval

1. Transfer wrapped-only.tgz via SSH into /root. Inspect nginx -T for the active HTTPS host, worker group, competing rules and security headers. Back up the active config outside included directories. Install apache2-utils if htpasswd is missing on Debian or Ubuntu. Extract into a fresh private directory.

    mkdir -m 700 /root/wrapped-only
    tar -xzf /root/wrapped-only.tgz -C /root/wrapped-only
    cd /root/wrapped-only
    bash stage-wrapped-review.sh www-data

2. Substitute the actual worker group if different. Set a unique password for ricky at the prompt. The script stages only the data and authentication files and refuses to overwrite an existing installation. Add this line inside the correct TLS server block, preserving any required security headers. Bypass CDN caching on both protected paths.

    include /etc/nginx/snippets/noname-wrapped-review.conf;

3. Validate with nginx -t before systemctl reload nginx. Check that unauthenticated requests to wrapped.html and the private JSON and PNG URLs receive a Basic 401. Verify that /v3/ and normal profiles remain public. Never enable the preview flag before installing protection.
4. Use the current V3 source checkout, not the public build directory. If the branch has already been merged into v3, stay on v3 and skip the fetch and switch. Otherwise, with a clean working tree, fetch the candidate branch explicitly for single-branch clones.

    cd "$HOME/noname-v3"
    git fetch origin feature/v3-wrapped:refs/remotes/origin/feature/v3-wrapped
    git switch -c feature/v3-wrapped origin/feature/v3-wrapped
    VITE_WRAPPED=review bash scripts/publish-v3.sh --update

5. Later updates need only the last command from this checkout. It checks the API and authentication challenges before replacing files. Navigate to https://nonamepickup.servehalflife.com/v3/wrapped.html and sign in. Return to Home or a player profile in that tab. Use a private window and close it to end the review.
6. For rollback restore the prior approved public V3 artifacts. Remove the preview include, validate and reload Nginx, and retire the private data and credentials. Follow WRAPPED.md for the separately approved public launch using the API and final annual data.
