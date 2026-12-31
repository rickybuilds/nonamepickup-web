import { useEffect, useRef, useState } from "react";
import { names } from "./weaponNames";
import s from "./analysis.module.css";

export const weaponIds = [12, 11, 13, 5, 15, 16, 19, 18, 2, 3, 4, 6, 7, 8, 9, 10,
  14, 20, 21, 22, 24, 25, 26, 27, 28, 29, 1].map(n => "weapon-" + n);
const thumbs = import.meta.glob<string>("./weaponThumbs/*.webp", {
  query: "?url", eager: true, import: "default",
});
export const thumbnail = (id: string) => thumbs["./weaponThumbs/" + id + ".webp"];

export function WeaponViewer({ id }: { id: string }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [status, setStatus] = useState<"loading" | "ready" | "fallback">("loading");
  const viewer = useRef<import("./weaponScene").Viewer | null>(null);
  useEffect(() => {
    const element = canvas.current!;
    const fallback = () => setStatus("fallback");
    element.addEventListener("webglcontextlost", fallback);
    return () => {
      element.removeEventListener("webglcontextlost", fallback);
      viewer.current?.dispose();
      viewer.current = null;
    };
  }, []);
  useEffect(() => {
    let current = true;
    setStatus("loading");
    import("./weaponScene").then(async module => {
      if (!current || !canvas.current) return;
      const scene = viewer.current ??= module.createViewer(canvas.current);
      await scene.select(id);
      if (current) setStatus("ready");
    }).catch(error => {
      if (!current) return;
      console.warn("Failed to display 3D weapon", id, error);
      setStatus("fallback");
    });
    return () => { current = false; };
  }, [id]);

  const ready = status === "ready";
  return (
    <div className={s.weaponViewer}>
      {!ready && <img src={thumbnail(id)} alt={names[id]} />}
      <canvas ref={canvas} width={920} height={400} hidden={!ready}
        aria-label={names[id] + " 3D model. Use arrow keys to rotate and Home to reset."}
        tabIndex={0}
        onPointerDown={e => e.currentTarget.setPointerCapture(e.pointerId)}
        onPointerMove={e => {
          if (e.currentTarget.hasPointerCapture(e.pointerId)) viewer.current?.rotate(e.movementX * 0.014);
        }}
        onKeyDown={e => {
          if (e.key === "Home") viewer.current?.reset();
          else if (e.key === "ArrowLeft" || e.key === "ArrowRight")
            viewer.current?.rotate(e.key === "ArrowLeft" ? -0.2 : 0.2);
          else return;
          e.preventDefault();
        }}
        onDoubleClick={() => viewer.current?.reset()}
      />
      {ready ? <small>Drag to rotate · <button onClick={() => viewer.current?.reset()}>Reset view</button></small>
        : <small>{status === "loading" ? "Loading 3D model…" : "Static preview · 3D unavailable"}</small>}
    </div>
  );
}
