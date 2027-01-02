import { useState } from "react";
import { date, useData } from "./players";
import { Failure } from "./PlayerUI";
import { classArt } from "./ProfileFrame";
import { MapImage } from "./Results";
import { showRoundMetric } from "./roundMetrics";
import s from "./players.module.css";
import a from "./analysis.module.css";

const metrics = {
  kills: "Kills", damage: "Damage", caps: "Caps", touches: "Touches",
  initial_touches: "Initial touches", flag_time: "Flag time", conc_jumps: "Conc jumps",
  suicides: "Suicides", team_kills: "Team kills", team_damage: "Team damage",
};
type Metric = keyof typeof metrics;
type Round = Record<Metric, number> & {
  class: string; match_id: string; round_num: number; map_name: string; created_at: number;
};
const classes = ["Engineer", "Demoman", "HWGuy", "Soldier", "Medic", "Scout", "Sniper", "Pyro", "Spy"];

export function PlayerAnalytics({ id }: { id: string }) {
  const { data, isError, refetch } = useData<Round[]>("analytics/player/" + encodeURIComponent(id));
  const [map, setMap] = useState("");
  const [match, setMatch] = useState("");
  const [selected, setSelected] = useState("");
  const [metric, setMetric] = useState<Metric>("kills");
  if (isError) return <Failure retry={refetch} what="player analytics" />;
  if (!data) return <p role="status">Loading round records…</p>;

  const maps = Array.from(new Set(data.map(r => r.map_name).filter(Boolean)))
    .sort((x, y) => x.localeCompare(y, undefined, { numeric: true, sensitivity: "base" }));
  const mapRounds = map ? data.filter(r => r.map_name === map) : data;
  const matches = new Map(mapRounds.map(r => [r.match_id, r]));
  const rounds = match ? mapRounds.filter(r => r.match_id === match) : mapRounds;
  const boards = classes.flatMap(title => {
    const name = title.toLowerCase();
    if ((selected && selected !== name) || !showRoundMetric(name, metric)) return [];
    const rows = rounds.filter(r => r.class === name && r[metric] > 0)
      .sort((x, y) => y[metric] - x[metric]).slice(0, 5);
    return rows.length ? [{ title, rows }] : [];
  });

  return (
    <section>
      <h2>Personal round records</h2>
      <p>Top five rounds per class in completed matches. Rounds with class changes are excluded.</p>
      <div className={s.recordFilters}>
        <label>Map
          <select className={s.field} value={map} onChange={e => {
            setMap(e.target.value);
            setMatch("");
          }}>
            <option value="">All maps</option>
            {maps.map(name => <option key={name} value={name}>{name}</option>)}
          </select>
        </label>
        <label>Match
          <select className={s.field} value={match} onChange={e => setMatch(e.target.value)}>
            <option value="">All matches</option>
            {Array.from(matches.values(), r => (
              <option key={r.match_id} value={r.match_id}>
                {date(r.created_at)} · {r.map_name} · #{r.match_id}
              </option>
            ))}
          </select>
        </label>
        <label>Class
          <select className={s.field} value={selected} onChange={e => {
            setSelected(e.target.value);
            if (!showRoundMetric(e.target.value, metric)) setMetric("kills");
          }}>
            <option value="">All classes</option>
            {classes.map(name => <option key={name} value={name.toLowerCase()}>{name}</option>)}
          </select>
        </label>
        <label>Stat
          <select className={s.field} value={metric} onChange={e => setMetric(e.target.value as Metric)}>
            {Object.entries(metrics).map(([key, label]) => showRoundMetric(selected, key) &&
              <option key={key} value={key}>{label}</option>)}
          </select>
        </label>
      </div>
      {!boards.length && <p role="status">No {metrics[metric].toLowerCase()} recorded for this selection.</p>}
      <div className={a.recordGrid}>
        {boards.map(({ title, rows }) => (
          <section key={title} className={a.recordBoard} data-blue="true">
            <h3>{classArt(title) && <img className={s.recordPortrait} src={classArt(title)} alt="" />}
              {title} · {metrics[metric]}</h3>
            {rows.map((r, i) => (
              <a key={i} className={a.recordRow} href={"match.html?id=" + encodeURIComponent(r.match_id)}>
                <small>{i + 1}</small>
                <span className={s.personalMatch}>
                  <MapImage name={r.map_name} />
                  <span>{r.map_name}<small>#{r.match_id} · R{r.round_num}</small></span>
                </span>
                <span className={a.recordValue}><strong>
                  {metric === "flag_time" ? Math.floor(r[metric] / 60) + "m " + r[metric] % 60 + "s"
                    : r[metric].toLocaleString()}
                </strong></span>
              </a>
            ))}
          </section>
        ))}
      </div>
    </section>
  );
}
