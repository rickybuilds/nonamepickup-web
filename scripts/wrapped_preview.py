"""Loopback preview. Expose only the story and generated files."""

import re
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlsplit


class Preview(SimpleHTTPRequestHandler):
    def send_head(self):
        path = urlsplit(self.path).path
        if path in (
            "/wrapped.html",
            "/assets/js/wrapped.js",
            "/assets/css/wrapped.css",
            "/wrapped-data/years.json",
        ) or re.fullmatch(r"/wrapped-data/\d{4}/(?:community|\d+)\.(?:json|png)", path):
            return super().send_head()
        if path in ("/match.html", "/pickup-replay.html", "/index.html", "/"):
            self.send_response(302)
            self.send_header(
                "Location", "https://nonamepickup.servehalflife.com" + self.path
            )
            self.end_headers()
            return
        self.send_error(404)


ThreadingHTTPServer(("127.0.0.1", 8726), Preview).serve_forever()
