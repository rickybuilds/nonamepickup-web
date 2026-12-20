import { useQuery } from "@tanstack/react-query";
import { memory, invitation } from "./Premiere";
import { Play, Flag } from "lucide-react";
import { read } from "./feeds";
import h from "./home.module.css";
import s from "./wrapped.module.css";

const privateBuild = import.meta.env.VITE_WRAPPED === "review";
const onStory = location.pathname.endsWith("/wrapped.html");
const reviewerHint = "noname.wrapped.review";
export const enabled =
  import.meta.env.VITE_WRAPPED === "true" ||
  (privateBuild && (onStory || hasReviewed()));

// This hint controls links only. Nginx authenticates the page and every file.
function hasReviewed() {
  try {
    return sessionStorage.getItem(reviewerHint) === "yes";
  } catch {
    return false;
  }
}
// Only the password-protected review build uses browser credentials.
// Public V3 feeds continue to omit credentials.

export const archiveRoot = privateBuild
  ? import.meta.env.BASE_URL + "wrapped-data/"
  : "/api/wrapped/";
export async function readWrapped<T>(
  url: string,
  signal: AbortSignal,
): Promise<T> {
  if (!privateBuild) return read<T>(url, signal);
  const response = await fetch(url, {
    signal,
    credentials: "same-origin",
    cache: "no-store",
  });
  if (!response.ok) throw new Error("Private recap unavailable");
  const result = await response.json();
  if (onStory && result.preview && result.years?.length) {
    try {
      sessionStorage.setItem(reviewerHint, "yes");
    } catch {
      /* Links can stay hidden when tab storage is unavailable. */
    }
  }
  return result;
}
export const recapPath = (id: string, year: string) =>
  "wrapped.html?" + new URLSearchParams({ year, id });
export function useYears(id: string) {
  return useQuery({
    queryKey: ["wrapped-years", id],
    enabled,
    meta: { secondary: true },
    staleTime: 60000,
    refetchInterval: privateBuild ? 60000 : false,
    retry: false,
    queryFn: ({ signal }) =>
      readWrapped<{ years: string[]; preview: boolean }>(
        archiveRoot +
          (privateBuild
            ? "years/" + encodeURIComponent(id) + ".json"
            : "years.json?id=" + encodeURIComponent(id)),
        signal,
      ),
  });
}
export function WrappedLaunch({ id = "community" }: { id?: string }) {
  const { data } = useYears(id);
  const year = data?.years[0];
  if (!year) return null;
  const href = id !== "community" && year === "2026" && !memory("explore")
    ? invitation(id) : recapPath(id, year);
  if (id !== "community")
    return (
      <a className={s.profile} href={href}>
        <Play size={15} fill="currentColor" />
        Wrapped {year}
      </a>
    );
  return (
    <div className={h.wrap + " " + s.launchSlot}>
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
