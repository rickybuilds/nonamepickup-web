import { useId } from "react";
import { useQueries } from "@tanstack/react-query";
import {
  Award, Bot, Code, Crown, Flag, Globe, HeartCrack, Moon, Rocket, Shield,
  Skull, Swords, Target, Timer, Users, Wrench, type LucideIcon,
} from "lucide-react";
import { archiveRoot, readWrapped, useYears } from "./WrappedLaunch";
import { profileAwards, type Recap } from "./wrappedStory";
import s from "./trophies.module.css";

const emblems: Record<string, LucideIcon> = {
  games: Timer, afterHours: Moon, duo: Users, flag_captures: Flag,
  carrierKills: Shield, conc_jumps: Rocket, rivalry: Swords,
  sentry_kills: Wrench, team_kills: Target, kills: Skull,
  narrowLosses: HeartCrack, winsStreak: Crown, MVP: Award,
  website: Globe, bot: Bot, developer: Code,
};

function Cup({ category, year }: { category: string; year: string }) {
  const gold = useId();
  const Icon = emblems[category] ?? Award;
  return (
    <svg className={s.cup} viewBox="0 0 96 106" aria-hidden="true">
      <defs>
        <linearGradient id={gold}>
          <stop stopColor="#a66016" />
          <stop offset=".25" stopColor="#ffcf63" />
          <stop offset=".42" stopColor="#fff2ad" />
          <stop offset=".7" stopColor="#ef9e2a" />
          <stop offset="1" stopColor="#ffdc7d" />
        </linearGradient>
      </defs>
      <g fill={`url(#${gold})`}>
        <path fill="none" stroke={`url(#${gold})`} strokeWidth="5"
          d="M26 18H7Q8 49 36 50M70 18H89Q88 49 60 50" />
        <path d="M19 9H77L73 37Q69 57 53 61V70L66 77H30L43 70V61Q27 57 23 37Z" />
        <path d="M16 6H80V12H16ZM23 77H73L79 100H17Z" />
      </g>
      <path fill="#312114" d="M27 80H69L73 97H23Z" />
      <circle cx="48" cy="33" r="17" fill="#332013" stroke="#ffe59f" strokeWidth="2"/>
      <Icon x="37" y="22" width="22" height="22" color="#ffda85" />
      <text x="48" y="93" textAnchor="middle" fill="#ffdb85" fontSize="13" fontWeight="900">{year}</text>
    </svg>
  );
}

export function TrophyCabinet({ id }: { id: string }) {
  const { data } = useYears(id);
  const years = data?.years ?? [];
  const seasons = useQueries({
    queries: years.map(year => ({
      queryKey: ["profile-awards", year, id],
      meta: { secondary: true },
      retry: false,
      staleTime: 60000,
      refetchInterval: data?.preview ? 60000 : (false as const),
      queryFn: async ({ signal }: { signal: AbortSignal }) => {
        const result = await readWrapped<{ data: Recap }>(
          archiveRoot + year + "/" + encodeURIComponent(id) + ".json", signal,
        );
        const awards = profileAwards(result.data);
        if (id === "255834576742645761" && year === "2026") {
          const unanimous = { shared: false, partners: [], result: "By unanimous vote · 1 vote" };
          awards.push(
            { ...unanimous, key: "website", title: "Best Website" },
            { ...unanimous, key: "bot", title: "Best Bot" },
            { ...unanimous, key: "developer", title: "Most Underappreciated Developer" },
          );
        }
        return awards;
      },
    })),
  });
  const trophies = seasons.flatMap((season, i) =>
    season.isError ? [] : (season.data ?? []).map(award => ({ ...award, year: years[i] })),
  );
  if (!trophies.length) return null;
  const multipleYears = trophies.some(t => t.year !== trophies[0].year);

  return (
    <section className={s.cabinet} aria-label="Trophy cabinet">
      <header>
        <h2>Trophy cabinet</h2>
        <span>NoName Awards{!multipleYears && " / " + trophies[0].year}</span>
        {data?.preview && <span>Private preview · Provisional</span>}
      </header>
      <div className={s.grid}>
        {trophies.map(({ key, year, title, result, shared, partners }) => (
          <article key={year + key} className={s.card}>
            <Cup category={key} year={year} />
            <div>
              <h3>{title}{multipleYears && " · " + year}{shared && " · Tie"}</h3>
              <p>{result}</p>
              {partners.length > 0 && <p>{key === "rivalry" ? "Against" : "With"} {partners.join(", ")}</p>}
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}
