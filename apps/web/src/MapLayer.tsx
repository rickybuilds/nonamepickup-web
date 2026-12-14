import { useState } from "react";
import s from "./match.module.css";

// The existing viewer owns these controls and the per-map coordinate transforms.
export function MapLayer() {
  const [state, set] = useState("closed");
  function open() {
    set("loading");
    const script = document.createElement("script");
    script.src = "/assets/js/map-flag-deaths.js";
    script.onload = () => set("ready");
    script.onerror = () => set("error");
    document.body.append(script);
  }
  return (
    <section>
      <button
        className={s.layerButton}
        aria-expanded={state === "ready"}
        disabled={state === "loading"}
        onClick={() =>
          state === "ready"
            ? set("hidden")
            : state === "hidden"
              ? set("ready")
              : open()
        }
      >
        {state === "ready"
          ? "Hide"
          : state === "loading"
            ? "Loading…"
            : state === "error"
              ? "Retry"
              : "Explore"}{" "}
        map event layers
      </button>
      {state === "error" && <p>The map viewer could not load.</p>}
      <div hidden={state !== "ready"}>
        {" "}
        <article className={s.layer}>
          <div className="map-v2-panel-header">
            <h2 id="flag-map-title">Flag Carrier Deaths</h2>
            <span id="flag-death-count">Loading…</span>
          </div>
          <div
            id="flag-map-layers"
            className="flag-map-layers"
            role="group"
            aria-label="Map event layer"
          >
            <button
              type="button"
              data-layer="flags"
              aria-pressed="true"
              disabled
            >
              Flag Carrier Deaths
            </button>
            <button
              type="button"
              data-layer="defense"
              aria-pressed="false"
              disabled
            >
              Defensive Kills
            </button>
            <button
              type="button"
              data-layer="offense"
              aria-pressed="false"
              disabled
            >
              Offensive Kills
            </button>
          </div>
          <p id="flag-map-description" className="flag-death-description">
            Where players died carrying the flag in recorded pickup rounds.
          </p>
          <div id="flag-death-filters" className="flag-death-filters">
            <label className="flag-death-filter" htmlFor="flag-death-player">
              <span id="flag-map-player-label">Carrier</span>
              <select id="flag-death-player" disabled>
                <option value="">All players</option>
              </select>
            </label>
            <label className="flag-death-filter" htmlFor="flag-death-match">
              Game
              <select id="flag-death-match" disabled>
                <option value="">All games</option>
              </select>
            </label>
            <label className="flag-death-filter" htmlFor="flag-map-round">
              Round
              <select id="flag-map-round" disabled>
                <option value="">All rounds</option>
              </select>
            </label>
            <label className="flag-death-filter" htmlFor="flag-map-weapon">
              Weapon
              <select id="flag-map-weapon" disabled>
                <option value="">All weapons</option>
              </select>
            </label>
          </div>
          <p id="flag-death-status" className="flag-death-status" role="status">
            Loading recorded deaths…
          </p>
          <div
            id="flag-death-controls"
            className="flag-death-map-controls"
            role="group"
            aria-label="Map zoom"
          >
            <button
              id="flag-map-zoom-out"
              type="button"
              aria-label="Zoom out"
              disabled
            >
              −
            </button>
            <span id="flag-map-zoom-level" aria-live="polite">
              100%
            </span>
            <button
              id="flag-map-zoom-in"
              type="button"
              aria-label="Zoom in"
              disabled
            >
              +
            </button>
            <button id="flag-map-reset" type="button" disabled>
              Reset view
            </button>
            <span className="flag-map-hint">Scroll to zoom · drag to move</span>
          </div>
          <div
            id="flag-map-coming-soon"
            className="flag-map-coming-soon"
            hidden
          >
            <div>
              <strong>Map overview coming soon</strong>
              <span>
                Combat locations will appear here when an overview is available.
              </span>
            </div>
          </div>
          <div
            id="flag-map-viewport"
            className="flag-death-map"
            tabIndex={0}
            aria-label="Map viewport. Use arrow keys to move when zoomed in."
          >
            <div id="flag-map-content" className="flag-map-content">
              <canvas
                id="flag-death-canvas"
                role="img"
                aria-label="Flag carrier death locations on the map"
              ></canvas>
              <svg
                id="flag-map-dots"
                className="flag-map-dots"
                aria-hidden="true"
              >
                <path id="flag-map-points"></path>
                <circle
                  id="flag-map-highlight"
                  className="flag-map-highlight"
                  r="4"
                  visibility="hidden"
                ></circle>
              </svg>
            </div>
            <div
              id="flag-map-tooltip"
              className="flag-map-tooltip"
              role="tooltip"
              hidden
            ></div>
          </div>
        </article>
      </div>
    </section>
  );
}
