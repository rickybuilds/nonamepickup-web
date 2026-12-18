# Review Wrapped on the existing V3 host

This optional preview uses a private subdirectory at /v3/wrapped-preview/ and the existing HTTPS site. It leaves public V3 HTML, API and Discord services alone. Use a trusted server with Nginx and a dedicated password. All reviewers can access all included recaps. The data reflects the snapshot's preferences, so regenerate or remove the preview if privacy choices change. The archive contains readable private files. Keep it outside all public document roots and out of Git.

## Prepare offline

Use a private, fresh checkout with Node 24 or later and the archive described in WRAPPED.md. Build only on a workstation. From apps/web run npm ci and then the following in Bash.

    VITE_WRAPPED=true npm run build -- --base=/v3/wrapped-preview/ --outDir=dist-v3
    cd ../..
    node scripts/package-wrapped-review.mjs /private/archive /private/elo.db /private/bundle/site
    cp scripts/stage-wrapped-review.sh deploy/nginx/wrapped-review.conf /private/bundle/
    tar -C /private/bundle -czf /private/wrapped-v3-private.tgz .

Do not use publish-v3.sh for this build. The private build uses same-origin HTTP authentication only for its own static review path. The standard V3 API requests still omit credentials. The match report requires the read-only preview API and may remain unavailable until the planned API upgrade. Do not fall back to a legacy write-capable GET.

## Install only after approval

1. Upload the private archive by SSH to /root. Use a fresh root-only extraction directory. On Debian or Ubuntu install apache2-utils if htpasswd is missing. Inspect nginx -T to identify the worker group, the active TLS virtual host, any competing location rules and inherited cache or security settings. Back up that configuration outside the included Nginx directories.
2. From the extracted folder run bash stage-wrapped-review.sh www-data as root, substituting the actual worker group. The installer refuses existing targets. Set a unique password for ricky at the prompt. This step stages files outside the public directory and does not reload the server.
3. Inside only the nonamepickup.servehalflife.com HTTPS server block, add the following line. Exclude this prefix from any CDN cache. Retain the site's own required security headers when merging the snippet.

    include /etc/nginx/snippets/noname-wrapped-review.conf;

4. Run nginx -t before reloading. After approval run systemctl reload nginx. Verify unauthenticated GET requests to /v3/wrapped-preview/, /v3/wrapped-preview/wrapped.html, /v3/wrapped-preview/recaps/2026/community.json and /v3/wrapped-preview/recaps/2026/community.png all receive 401. Confirm the ordinary /v3/ homepage stays public. If any review content is visible without authentication, remove the include and validate and reload immediately.
5. Use a private browser window to sign in. Close the window when done. Before launch, remove the include, validate and reload Nginx, and retire the private files and credentials. Use WRAPPED.md for the separately approved public launch.
