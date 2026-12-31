import { canPost } from "./feeds";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { type Identity, type Standing, profile } from "./players";

import s from "./players.module.css";

export function Gem() {
  return (
    <span
      title="Server Supporter"
      aria-label="Server supporter"
      role="img"
      className={s.gem}
    />
  );
}

export function Avatar({ person, name }: { person?: Identity; name: string }) {
  const [failed, setFailed] = useState("");
  const src = person?.avatarfull || person?.avatarmedium;
  return src && src !== failed ? (
    <img
      alt=""
      className={s.avatar}
      src={src}
      loading="lazy"
      referrerPolicy="no-referrer"
      onError={() => setFailed(src)}
    />
  ) : (
    <span className={s.avatar} aria-hidden>
      {name.slice(0, 2).toUpperCase()}
    </span>
  );
}
export function useSupporters() {
  return useQuery({
    queryKey: ["supporters"],
    queryFn: async ({ signal }) => {
      const response = await fetch("/api/supporters", {
        signal,
        credentials: "omit",
      });
      return new Set<string>(((await response.json()).supporters ?? []).map(String));
    },
    staleTime: 300000,
  }).data;
}
export function SupporterGem({ id }: { id?: string | number | null }) {
  const supporters = useSupporters();
  return id && supporters?.has(String(id)) ? <Gem /> : null;
}
export function Name({
  person,
  support,
}: {
  person: Standing;
  support?: boolean;
}) {
  return (
    <a className={s.name} href={profile(person.id)}>
      <Avatar person={person} name={person.player} />
      <strong>{person.player}</strong>
      {support && <Gem />}
    </a>
  );
}
export function MatchFailure({ retry }: { retry: () => unknown }) {
  return (
    <>
      <Failure what="this match" retry={retry} />
      {!canPost && (
        <p>Check the match ID.</p>
      )}
    </>
  );
}
export function Failure({
  retry,
  what,
}: {
  retry: () => unknown;
  what: string;
}) {
  return (
    <p role="alert">
      Couldn’t load {what}. <button onClick={() => retry()}>Try again</button>
    </p>
  );
}
export function Line({ values }: { values: number[] }) {
  if (values.length < 2) return null;
  const min = Math.min(...values),
    range = Math.max(1, Math.max(...values) - min);
  return (
    <svg aria-hidden="true" viewBox="0 0 84 30" width="84" height="30">
      <polyline
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        points={values
          .map((v, i) =>
            [
              (i * 84) / (values.length - 1),
              27 - (24 * (v - min)) / range,
            ].join(","),
          )
          .join(" ")}
      />
    </svg>
  );
}
