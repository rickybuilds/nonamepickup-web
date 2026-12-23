"use strict";

function render(router, url) {
  return new Promise((resolve, reject) => {
    const req = { preparing: true, method: "GET", url, query: Object.fromEntries(new URL(url, "http://localhost").searchParams) };
    const res = {
      statusCode: 200,
      status(code) { this.statusCode = code; return this; },
      setHeader() {}, set() { return this; },
      json(body) {
        if (this.statusCode !== 200 || body == null || body.ok === false) reject(new Error("Read failed for " + url + " (" + this.statusCode + ")"));
        else resolve(body);
      }
    };
    router.handle(req, res, err => reject(err || new Error("Unknown page " + url)));
  });
}

module.exports = render;
