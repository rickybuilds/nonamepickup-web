import { useState, type ReactNode } from "react";
import { ArrowUpRight } from "lucide-react";
import { Gem, Avatar, useSupporters } from "./PlayerUI";
import { type Identity, query } from "./players";
import h from "./home.module.css";
import s from "./players.module.css";

const art = import.meta.glob<string>("../../../assets/images/classes/*.webp", {
  eager: true,
  import: "default",
});
export function classArt(name: string) {
  const key =
    ({ hwguy: "heavy", heavyweapons: "heavy" } as Record<string, string>)[
      name.toLowerCase()
    ] ?? name.toLowerCase();
  return Object.entries(art).find(([path]) =>
    path.toLowerCase().endsWith("/" + key + "old_tfc.webp"),
  )?.[1];
}
export function useProfileTab(tabs: string[]) {
  const [tab, select] = useState(
    Math.max(0, tabs.indexOf(query.get("view") ?? "")),
  );
  return {
    tabs,
    tab,
    onTab(i: number) {
      select(i);
      const url = new URL(location.href);
      if (i) url.searchParams.set("view", tabs[i]);
      else url.searchParams.delete("view");
      history.replaceState(null, "", url);
    },
  };
}

export function ProfileFrame({
  person,
  name,
  back,
  subtitle,
  form,
  rating,
  primary,
  links,
  tabs,
  tab,
  onTab,
  children,
}: {
  person: Identity;
  name: string;
  back: [string, string];
  subtitle: ReactNode;
  form?: ReactNode;
  rating: ReactNode;
  primary: ReactNode;
  links: ReactNode;
  children: ReactNode;
} & ReturnType<typeof useProfileTab>) {
  const support = useSupporters();
  return (
    <main className={s.page}>
      <div className={form ? s.playerMast + " " + s.mast : s.mast}>
        <div className={h.wrap}>
          <a href={back[0]} className={h.label}>
            ← {back[1]}
          </a>
          <div className={s.identity}>
            <Avatar person={person} name={name} />
            <div>
              <h1>
                {name} {support?.has(person.id) && <Gem />}
              </h1>
              <small>{subtitle}</small>
            </div>
            {form}
            <div className={s.rating}>{rating}</div>
          </div>
          <div className={s.links}>
            {primary}
            {person.steam_id64 && (
              <a
                href={
                  "https://steamcommunity.com/profiles/" +
                  encodeURIComponent(person.steam_id64)
                }
              >
                Steam <ArrowUpRight size={14} />
              </a>
            )}
            {links}
          </div>
        </div>
      </div>
      <div className={h.wrap}>
        <div className={s.tabs}>
          {tabs.map((t, i) => (
            <button key={t} aria-pressed={tab === i} onClick={() => onTab(i)}>
              {t}
            </button>
          ))}
        </div>
        {children}
      </div>
    </main>
  );
}

export function Metrics({ items }: { items: Record<string, string | number> }) {
  return (
    <dl className={s.metrics}>
      {Object.entries(items).map(([k, v]) => (
        <div key={k}>
          <dt>{k}</dt>
          <dd>{v.toLocaleString()}</dd>
        </div>
      ))}
    </dl>
  );
}
