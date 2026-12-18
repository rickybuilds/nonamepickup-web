import { useQuery } from "@tanstack/react-query";
import { Play, Flag } from "lucide-react";
import { read } from "./feeds";
import h from "./home.module.css";
import s from "./wrapped.module.css";

export const enabled = import.meta.env.VITE_WRAPPED === "true";
export const recapPath = (id: string, year: string) =>
  "wrapped.html?" + new URLSearchParams({ year, id });
export function useYears(id: string) {
  return useQuery({
    queryKey: ["wrapped-years", id],
    enabled,
    meta: { secondary: true },
    staleTime: 60000,
    retry: false,
    queryFn: ({ signal }) =>
      read<{ years: string[]; preview: boolean }>(
        "/api/wrapped/years.json?id=" + encodeURIComponent(id),
        signal,
      ),
  });
}
export function WrappedLaunch({ id = "community" }: { id?: string }) {
  const { data } = useYears(id);
  const year = data?.years[0];
  if (!year) return null;
  const href = recapPath(id, year);
  if (id !== "community")
    return (
      <a className={s.profile} href={href}>
        <Play size={15} fill="currentColor" />
        Wrapped {year}
      </a>
    );
  return (
    <div className={h.wrap}>
      <a className={s.launch} href={href}>
        <Flag size={38} strokeWidth={1.5} />
        <div>
          <span className={h.label}>
            {data?.preview ? "Private preview" : "Community premiere"}
          </span>
          <h2>
            NoName <em>Wrapped {year}</em>
          </h2>
          <span>
            Relive the rivalries, records and late nights. Find your own recap
            on your player profile.
          </span>
        </div>
        <strong>
          <Play size={17} fill="currentColor" /> Play the year
        </strong>
      </a>
    </div>
  );
}
