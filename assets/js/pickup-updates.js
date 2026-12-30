// Reconnect with a revision check so sleeping tabs catch up without reloading.
(() => {
  if (!/^https?:$/.test(location.protocol)) return;
  const path = "/api/pickup-updates";
  let stream, last, timer, poll, stopped = false;
  function receive(next) {
    if (typeof next?.revision !== "string" || typeof next.reports !== "string") return;
    const previous = last;
    last = next;
    if (!previous) return;
    if (previous.revision !== next.revision) {
      window.dispatchEvent(new Event("noname:pickup"));
    } else if (previous.reports !== next.reports) {
      window.dispatchEvent(new Event("noname:reports"));
    }
    if (previous.ratings !== next.ratings && previous.revision === next.revision) {
      window.dispatchEvent(new Event("noname:ratings"));
    }
  }
  async function fallback() {
    if (stopped || poll) return;
    const controller = new AbortController();
    poll = controller;
    const timeout = setTimeout(() => controller.abort(), 8000);
    try {
      const result = await fetch(path + "?poll=1", {
        cache: "no-store", credentials: "omit", signal: controller.signal
      });
      if (result.ok) {
        const update = await result.json();
        if (poll === controller) receive(update);
      }
    } catch { /* A later poll or reconnect will catch up. */ }
    finally {
      clearTimeout(timeout);
      if (poll === controller) {
        poll = null;
        timer = setTimeout(fallback, 15000);
      }
    }
  }
  function cancelPoll() {
    clearTimeout(timer);
    poll?.abort();
    poll = null;
  }
  function connect() {
    stopped = false;
    if (!window.EventSource) return void fallback();
    stream = new EventSource(path);
    timer = setTimeout(fallback, 5000);
    stream.onmessage = event => {
      cancelPoll();
      receive(JSON.parse(event.data));
      timer = setTimeout(fallback, 45000);
    };
    stream.onerror = () => {
      if (stopped || poll) return;
      clearTimeout(timer);
      void fallback();
    };
  }
  function disconnect() {
    stopped = true;
    stream?.close();
    cancelPoll();
  }
  window.addEventListener("pagehide", disconnect);
  window.addEventListener("pageshow", event => { if (event.persisted) connect(); });
  connect();
})();
