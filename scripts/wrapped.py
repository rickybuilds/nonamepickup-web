"""Build yearly recaps in one consistent SQLite read transaction."""

import argparse, json, sqlite3, tempfile
from collections import Counter, defaultdict
from datetime import datetime, timedelta, date
from pathlib import Path
from zoneinfo import ZoneInfo
import wrapped_events
from wrapped_offense import assign_offense

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument(
    "--side-games",
    action="store_true",
    help="Include optional side games for private analysis only",
)
parser.add_argument("database", type=Path)
parser.add_argument("out", type=Path)
parser.add_argument("year", type=int)
parser.add_argument("--start")
parser.add_argument("--until", required=True, help="Exclusive local date, YYYY-MM-DD")
parser.add_argument(
    "--as-of", type=int, help="Optional snapshot timestamp in Unix seconds"
)
parser.add_argument("--zone", default="America/New_York")
parser.add_argument("--minimum", type=int, default=10)
parser.add_argument("--live", action="store_true")
parser.add_argument("--import-digest", type=Path)
args = parser.parse_args()
if args.live and (args.side_games or args.as_of is None):
    parser.error("Live builds require --as-of and exclude side games")
year, minimum = args.year, args.minimum
zone = ZoneInfo(args.zone)
start = date.fromisoformat(args.start or f"{year}-01-01")
end = date.fromisoformat(args.until)
if not date(year, 1, 1) <= start < end <= date(year + 1, 1, 1) or minimum < 5:
    parser.error("Invalid reporting interval or sample size")
lo, hi = [
    int(datetime.combine(d, datetime.min.time(), zone).timestamp())
    for d in (start, end)
]
if args.as_of is not None:
    hi = min(hi, args.as_of + 1)
    if hi <= lo:
        parser.error("Snapshot predates the reporting period")
through = datetime.fromtimestamp(hi - 1, zone)
db = sqlite3.connect(args.database.resolve().as_uri() + "?mode=ro", uri=True)
db.row_factory = sqlite3.Row
sql = db.execute
weapon_view = Path(__file__).resolve().parents[1] / "api/src/db/weaponTotals.sql"
# Include temporary weapon tables in the same snapshot as the player stats.
db.executescript("BEGIN;\n" + weapon_view.read_text(encoding="utf8"))
sql("pragma query_only=on")
sql("pragma cache_size=-16384")
sql("pragma threads=0")
if args.import_digest:
    from wrapped_imports import import_digest
    args.import_digest.write_text(import_digest(db, lo, hi))
names = dict(sql("select player_id,display_name from ratings"))
hidden = {r[0] for r in sql("select player_id from user_prefs where hide_elo=1")}
links = defaultdict(set)
for steam, pid in sql(
    "select steam_id,discord_id from player_steam_ids where steam_id!=''"
):
    links[steam].add(pid)


def owner(key):
    if cache:
        cache.dependencies.add(key)
    ids = links.get(key)
    return next(iter(ids)) if ids and len(ids) == 1 else None


def profile():
    return dict(
        stats=Counter(),
        maps=defaultdict(Counter),
        classes=Counter(),
        offense=Counter(),
        weapons=Counter(),
        days=Counter(),
        hours=Counter(),
        weekdays=Counter(),
        months=Counter(),
        classKills=Counter(),
        classMonths=defaultdict(Counter),
        classMaps=defaultdict(Counter),
        withTeam=defaultdict(Counter),
        against=defaultdict(Counter),
        victims=Counter(),
        killers=Counter(),
        friendly=Counter(),
        deniers=Counter(),
        records={},
        elo=[],
        monthlyElo=Counter(),
        extras=Counter(),
    )


people = defaultdict(profile)
allp = people["community"]
fields = "kills deaths enemy_damage team_damage damage_taken flag_captures team_kills conc_jumps flag_touches initial_touches flag_time_seconds conced_kills sentry_kills suicides".split()


def record(p, key, n, smallest=False, detail=None):
    old = p["records"].get(key)
    if not old or (n < old[0] if smallest else n > old[0]):
        p["records"][key] = [n, mid, day, arena]
        if detail:
            p["records"][key].append(detail)
        return True


def both(pid):
    yield allp
    if pid in people and pid != "community":
        yield people[pid]


def count(pid, k, n=1):
    for p in both(pid):
        p["stats"][k] += n


event_totals = Counter()
event_issues = {}
missing_stats = []
coverage = Counter()
first = {}
matches = list(
    sql(
        """select * from matches where status='completed' and match_type='pickup'
    and created_at>=? and created_at<? order by created_at,match_id""",
        (lo, hi),
    )
)
if not matches and args.live:
    raise SystemExit(0)
if not matches:
    raise SystemExit("No completed pickups")
tables = {r[0] for r in sql("select name from sqlite_master where type='table'")}
for m in matches:
    for t in ("blue", "red"):
        for i in json.loads(m[t + "_ids"]):
            people[str(i)]
# Buck's old and new Discord profiles share a verified Steam identity. Resolve
# it once per reporting period, before caching or aggregating any contributions.
# Never assign a shared identity if both profiles played in the period.
verified_aliases = {
    "STEAM_0:1:212615736": {"589649579860033575", "1535973355750948905"},
}
for steam, aliases in verified_aliases.items():
    linked = links.get(steam, set())
    active = linked.intersection(people)
    if len(linked) > 1 and len(active) == 1 and active <= aliases:
        links[steam] = active

# Use the profile's current rating only if no later season has changed it.
closing_ratings = dict(sql(
    """select player_id, rating from ratings
       where player_id not in (
         select player_id from rating_changes where ts>=? and player_id is not null
       )""", (hi,)
))
canonical = defaultdict(set)
for mid, key, steam in sql("select match_id,mvp_player_key,steam_id from canonical_match_mvps"):
    canonical[mid].add(steam if steam in verified_aliases else key)
cache = None
if args.live:
    from wrapped_cache import Cache

    cache = Cache(
        args,
        sql,
        matches,
        tables,
        names,
        hidden,
        links,
        canonical,
        closing_ratings,
        hi == int(datetime(year + 1, 1, 1, tzinfo=zone).timestamp()),
    )
weapons = dict(
    sql(
        """select weapon,replace(weapon_name,'-',' ') from match_player_weapons
    where weapon_name is not null group by weapon having count(distinct replace(weapon_name,'-',' '))=1"""
    )
)
if cache:
    cache.base += repr(sorted(weapons.items(), key=str))


def match_summary():
    people = defaultdict(profile)

    def both(pid):
        yield people["community"]
        if pid and pid != "community":
            yield people[pid]

    def count(pid, k, n=1):
        for p in both(pid):
            p["stats"][k] += n

    found = set()

    def rows(table):
        for row in sql(f"select * from {table} where match_id=?", (mid,)):
            found.add(table)
            yield row

    audit = Counter()
    keys = {}
    stats = list(rows("match_player_stats"))
    round_stats = list(rows("match_player_round_stats"))
    # Older imports populated these fields only on the round rows.
    round_totals = defaultdict(Counter)
    for rr in round_stats:
        for field in ("conced_kills", "sentry_kills", "suicides"):
            round_totals[rr["player_key"]][field] += rr[field] or 0
    for r in stats:
        pid = owner(r["steam_id"] or r["player_key"])
        keys[r["player_key"]] = pid
        for p in both(pid):
            s = p["stats"]
            s["statRows"] += 1
            if pid and pid not in roster:
                s["outsideRoster"] += 1
            for k in fields:
                n = r[k] or 0
                if not n and r["source"] in ("hampalyzer", "tfcstats"):
                    n = round_totals[r["player_key"]][k]
                s[k] += n
                if k in (
                    "flag_captures",
                    "deaths",
                    "flag_touches",
                    "kills",
                    "enemy_damage",
                ):
                    p["maps"][arena][k] += n
                    record(p, k, n, detail={"pid": pid, "player": r["display_name"]})
    # Team A does not always attack first. Ignore unknown/conflicting sides.
    sides = {}
    for r in rows("match_rounds"):
        attack, defend = r["offense_team"], r["defense_team"]
        if attack and defend and attack != defend:
            sides[r["round_num"], attack] = "attack"
            sides[r["round_num"], defend] = "defend"
    assignments = {}
    for r in round_stats:
        pid = owner(r["steam_id"] or r["player_key"])
        if pid in roster:
            for k in ["flag_captures", "kills", "enemy_damage"]:
                for target in both(pid):
                    record(
                        target,
                        "round " + k,
                        r[k] or 0,
                        detail={"pid": pid, "round": r["round_num"]},
                    )
        side = sides.get((r["round_num"], r["team_name"]))
        assignments[r["round_num"], r["player_key"]] = side
        if side == "attack":
            for p in both(pid):
                o = p["offense"]
                o["rounds"] += 1
                for k in (
                    "flag_captures",
                    "flag_touches",
                    "initial_touches",
                    "enemy_damage",
                    "deaths_by_enemy",
                ):
                    o[k] += r[k] or 0
        elif side == "defend":
            count(pid, "defenseRounds")
    for r in rows("match_player_classes"):
        side = assignments.get((r["round_num"], r["player_key"]))
        label = (r["class_name"] or "unknown").lower()
        seconds = r["seconds"] or 0
        if seconds <= 0:
            continue
        for p in both(keys.get(r["player_key"])):
            p["stats"]["seconds"] += seconds
            if side == "attack":
                p["offense"]["seconds"] += seconds
                if label in ("scout", "spy"):
                    p["offense"][label] += seconds
            elif side == "defend" and label not in ("unknown", "random", "(unknown)"):
                p["classes"][label] += seconds
                p["classMonths"][month][label] += seconds
                p["classMaps"][arena][label] += seconds
    for r in rows("match_player_weapons"):
        label = r["weapon_name"] or weapons.get(r["weapon"], r["weapon"])
        for p in both(keys.get(r["player_key"])):
            p["weapons"][label.replace("-", " ") if label else "unknown"] += (
                r["kills"] or 0
            )
    for key in sorted(canonical[mid], key=str):
        pid = owner(key)
        count(pid, "MVP")
        for p in both(pid):
            p["maps"][arena]["MVP"] += 1
            p.setdefault("mvpDays", Counter())[day] += 1
    for table, stat in [
        ("pickup_flag_carry_players", "carry_count"),
        ("pickup_flag_deaths", "flagDeaths"),
    ]:
        if table in tables:
            for r in rows(table):
                pid = owner(r["steam_id"])
                count(pid, stat, 1 if stat == "flagDeaths" else r[stat])
                if stat == "carry_count":
                    count(pid, "distance", r["distance_units"] or 0)
                    for p in both(pid):
                        record(
                            p,
                            "carry distance",
                            r["distance_units"] or 0,
                            detail={"pid": pid, "round": r["round_number"]},
                        )
                        if (
                            p["records"]["carry distance"][1] == mid
                            and p["records"]["carry distance"][0] == r["distance_units"]
                        ):
                            p["replay"] = [mid, r["round_number"]]
    if (
        "nn_mvp_player_key" in m.keys()
        and m["nn_mvp_player_key"]
        and m["nn_mvp_status"] == "available"
    ):
        found.add("matchMVP")
        count(
            owner(m["nn_mvp_steam_id"]) or keys.get(m["nn_mvp_player_key"]), "matchMVP"
        )
    streak = Counter()
    bursts = defaultdict(list)
    if "match_flag_events" in tables:
        flag_rows = list(
            sql("select * from match_flag_events where match_id=? order by id", (mid,))
        )
        if flag_rows:
            found.add("match_flag_events")
        for r in wrapped_events.flags(flag_rows, audit):
            if (
                r["flag_event_type"] == "cap"
                and r["subtype"] != "PlayerCapturedBonusFlag"
                and (r["game_time_seconds"] or 0) > 0
            ):
                pid = owner(r["steam_id"] or r["player_key"])
                for p in both(pid):
                    record(
                        p,
                        "early cap",
                        r["game_time_seconds"],
                        True,
                        {
                            "pid": pid,
                            "player": r["display_name"],
                            "round": r["round_num"],
                            "class": r["class_name"],
                        },
                    )
    events = wrapped_events.kills(sql, mid, stats, audit)
    incomplete = {r["round_num"] for r in events if not r["victim_discord_id"]}
    audit["roundsExcludedFromRuns"] = len(incomplete)
    for r in events:
        found.add("events")
        a, b = r["attacker_discord_id"], r["victim_discord_id"]
        enemy, tk, flag = (
            r["is_enemy_kill"],
            r["is_team_kill"],
            r["is_flag_carrier_kill"],
        )
        rnd, sec = r["round_num"], r["event_time_seconds"]
        attacker_team, victim_team = r["attacker_team"], r["victim_team"]
        cls, confidence = r["attacker_class"], r["attacker_class_confidence"]
        streak[rnd, b] = 0
        if enemy:
            if flag:
                count(a, "carrierKills")
            side = sides.get((rnd, attacker_team))
            if (
                side == "defend"
                and cls
                and cls.lower() not in ("unknown", "(unknown)", "random")
                and str(confidence).startswith("exact")
            ):
                for p in both(a if a in roster else None):
                    p["classKills"][cls.lower()] += 1
            if side == "attack" and a in roster:
                people[a]["offense"]["enemyKills"] += 1
            if sides.get((rnd, victim_team)) == "attack" and b in roster:
                people[b]["offense"]["enemyDeaths"] += 1
            if a in roster:
                if sec is not None:
                    times = bursts[rnd, a]
                    times.append(
                        (
                            sec,
                            r["weapon_name"]
                            or weapons.get(r["weapon"])
                            or r["weapon"]
                            or "unknown",
                            cls if str(confidence).startswith("exact") else None,
                        )
                    )
                    while times[0][0] < sec - 10:
                        times.pop(0)
                    for p in both(a):
                        if record(p, "ten seconds", len(times)):
                            roles = {event[2] for event in times}
                            p["records"]["ten seconds"].append(
                                {
                                    "pid": a,
                                    "round": rnd,
                                    "start": times[0][0],
                                    "end": sec,
                                    "class": (
                                        next(iter(roles)) if len(roles) == 1 else None
                                    ),
                                    "weapons": dict(
                                        Counter(event[1] for event in times)
                                    ),
                                }
                            )
                if rnd not in incomplete:
                    streak[rnd, a] += 1
                    for p in both(a):
                        record(
                            p,
                            "kill run",
                            streak[rnd, a],
                            detail={"pid": a, "round": rnd, "end": sec},
                        )
            if a in roster and b in roster and a != b:
                people[a]["victims"][b] += 1
                people[b]["killers"][a] += 1
                if flag:
                    people[b]["deniers"][a] += 1
        elif tk and a in roster and b in roster and a != b:
            people[a]["friendly"][b] += 1

    return (
        sorted(found),
        audit,
        {pid: {k: v for k, v in data.items() if v} for pid, data in people.items()},
    )


def apply_streaks(p, history):
    # Profile history is ordered by rating timestamp, even for delayed results.
    s = p["stats"]
    run = []
    for _, mid, day, arena, result, own, opponent in sorted(history):
        if result == "ties":
            continue
        if result == "wins" and s["lossesRun"]:
            if s["lossesRun"] > p["records"].get("drought", [0])[0]:
                p["records"]["drought"] = [s["lossesRun"], mid, day, arena]
            if run == p["streakGames"]["losses"]:
                p["streakBreaker"] = [s["lossesRun"], mid, day, arena]
        for k in ("wins", "losses"):
            s[k + "Run"] = s[k + "Run"] + 1 if result == k else 0
            if result != k:
                continue
            if s[k + "Run"] == 1:
                run.clear()
            run.append([mid, day, arena, own, opponent])
            if len(run) > s[k + "Streak"]:
                s[k + "Streak"] = len(run)
                p.setdefault("streakGames", {})[k] = run.copy()
                if k == "losses":
                    p["streakBreaker"] = None


histories = defaultdict(list)
for m in matches:
    mid, arena = m["match_id"], m["map_name"]
    dt = datetime.fromtimestamp(m["created_at"], zone)
    day, month = dt.date().isoformat(), dt.strftime("%B")
    teams = {t: json.loads(m[t + "_ids"]) for t in ("blue", "red")}
    roster = {str(i): t for t, ids in teams.items() for i in ids}
    winner = m["winner"].lower()
    changes = {
        str(r["player_id"]): r
        for r in sql("select * from rating_changes where match_id=?", (mid,))
    }
    score = m["score_blue"], m["score_red"]
    abandoned = mid in {"SYU8MW", "ZF72TB"}
    # Match the report's clock. Some abandoned pickups still log a full 30:00.
    rounds = [
        row["duration_seconds"]
        for row in sql("select duration_seconds from match_rounds where match_id=?", (mid,))
    ]
    scoreboard_eligible = (
        not abandoned
        and len(rounds) == 2
        and all(seconds and seconds > 0 for seconds in rounds)
        and sum(rounds) > 28 * 60
    )
    rated = {i: t for i, t in roster.items() if i in changes}
    for pid, team in [("community", None), *rated.items()]:
        p = people[pid]
        s = p["stats"]
        mp = p["maps"][arena]
        s["games"] += 1
        mp["games"] += 1
        if dt.hour < 5:
            s["afterHours"] += 1
        half = "early" if dt.month <= 6 else "late"
        mp[half] += 1
        mp["mates"] = mp.get("mates", set()) | {
            i for i, t in rated.items() if t == team and i != pid
        }
        for k, v in [
            ("days", day),
            ("months", month),
            ("hours", dt.hour),
            ("weekdays", dt.strftime("%A")),
        ]:
            p[k][v] += 1
        p.setdefault("first", [day, mid])
        p["last"] = [day, mid]
        result = (
            "ties"
            if winner == "tie"
            else ("wins" if team == winner else "losses") if team else winner
        )
        s[result] += 1
        mp[result] += 1
        if result in ("wins", "losses"):
            mp[half + "Decided"] += 1
            mp[half + "Wins"] += int(result == "wins")
        if None not in score:
            margin = abs(score[0] - score[1])
            if scoreboard_eligible:
                record(p, "highest total score", sum(score))
            if not abandoned and result == "losses" and margin:
                record(p, "heartbreak", margin, True)
                if margin <= 10:
                    s["narrowLosses"] += 1
            if scoreboard_eligible and (result == "wins" or (team is None and margin)):
                record(p, "blowout", margin)
                record(p, "closest win", margin, True)
                record(p, "winning score", max(score))
                if pid not in hidden and None not in (m["avg_blue"], m["avg_red"]):
                    gap = (m["avg_red"] - m["avg_blue"]) * (
                        1 if winner == "blue" else -1
                    )
                    if gap > 0:
                        record(p, "upset", round(gap))
        if not team:
            continue
        c = changes[pid]
        own, opponent = score if team == "blue" else score[::-1]
        histories[pid].append((c["ts"] or 0, mid, day, arena, result, own, opponent))
        if pid not in hidden:
            delta = c["delta"]
            p["elo"].append([day, c["before"], c["after"], mid])
            p["monthlyElo"][month] += delta
            mp["elo"] += delta
            record(p, "gain", delta)
            record(p, "drop", delta, True)
        for other, t in rated.items():
            if other == pid:
                continue
            pair = p["withTeam" if team == t else "against"][other]
            pair["games"] += 1
            pair[result] += 1
            if pid not in hidden:
                pair["elo"] += delta
    found, audit, contributions = (
        cache.get(mid, match_summary) if cache else match_summary()
    )
    event_totals.update(audit)
    if audit.get("killRemoved"):
        event_totals["killMatchesCorrected"] += 1
    if audit.get("flagRemoved"):
        event_totals["flagMatchesCorrected"] += 1
    if any(
        v and k.endswith(("Mismatch", "Removed", "RepeatedKeysKept"))
        for k, v in audit.items()
    ):
        event_issues[mid] = audit
    found = set(found)
    for who, groups in contributions.items():
        if who not in people:
            continue
        target = people[who]
        if groups.get("stats", {}).get("statRows"):
            target["stats"]["trackedGames"] += 1
        for group, values in groups.items():
            if group == "records":
                for key, value in values.items():
                    record(
                        target,
                        key,
                        value[0],
                        key == "early cap",
                        value[4] if len(value) > 4 else None,
                    )
            elif group in ("maps", "classMonths", "classMaps"):
                for key, counts in values.items():
                    target[group][key].update(counts)
            elif group != "replay":
                target.setdefault(group, Counter()).update(values)
        if "replay" in groups and target["records"]["carry distance"][1] == mid:
            target["replay"] = groups["replay"]
    if changes:
        found.add("ratings")
    if "match_player_stats" not in found:
        missing_stats.append(mid)
    coverage.update(found)
    for k in found:
        first.setdefault(k, day)
    if allp["stats"]["games"] % 250 == 0:
        print(day, flush=True)

for pid, history in histories.items():
    p = people[pid]
    apply_streaks(p, history)
    if p["elo"]:
        p["peakElo"] = max(
            closing_ratings.get(pid) or 0,
            max(after or before or 0 for _, before, after, _ in p["elo"]),
        )

# A roster appearance alone does not qualify for a personal recap.
for pid in list(people):
    if pid != "community" and pid not in histories:
        del people[pid]

# Side games have millisecond clocks and do not affect pickup rankings.
tables = {r[0] for r in sql("select name from sqlite_master where type='table'")}


def side(label, source, stamp, identity, where="1"):
    if not args.side_games or any(
        part.split()[0] not in tables for part in source.split(" join ")
    ):
        return
    for pid, n, ts in sql(
        f"""select {identity},count(*),min({stamp}) from {source}
        where {stamp}>=? and {stamp}<? and {where} group by {identity}""",
        (lo * 1000, hi * 1000),
    ):
        for p in both(pid):
            p["extras"][label] += n
        d = datetime.fromtimestamp(ts / 1000, zone).date().isoformat()
        first[label] = min(first.get(label, d), d)


side(
    "predictions",
    "prediction_bets b join prediction_markets m on m.id=b.market_id",
    "b.created_at",
    "b.discord_id",
    "b.status='settled'",
)
side(
    "correct",
    "prediction_bets b join prediction_markets m on m.id=b.market_id",
    "b.created_at",
    "b.discord_id",
    "b.status='settled' and b.pick=m.result",
)
side(
    "blackjack hands",
    "point_blackjack_hands h join point_blackjack_rounds r on r.id=h.round_id",
    "r.created_at",
    "h.user_id",
)
side(
    "craps bets",
    "point_craps_bets b join point_craps_rounds r on r.id=b.round_id",
    "r.updated_at",
    "b.user_id",
)
side(
    "duels",
    "one_v_one_matches",
    "completed_at",
    "challenger_discord_id",
    "status='completed'",
)
side(
    "duels",
    "one_v_one_matches",
    "completed_at",
    "challenged_discord_id",
    "status='completed'",
)
allp["extras"]["duels"] //= 2
if args.side_games and "one_v_one_matches" in tables:
    for (steam,) in sql(
        "select winner_steam_id from one_v_one_matches where status='completed' and completed_at>=? and completed_at<?",
        (lo * 1000, hi * 1000),
    ):
        pid = owner(steam)
        if pid in people:
            people[pid]["extras"]["duelWins"] += 1
if args.side_games and "prediction_transactions" in tables:
    for pid, game, net in sql(
        """select account_id,json_extract(metadata,'$.game'),sum(amount)
            from prediction_transactions where created_at>=? and created_at<? and kind in ('game_stake','game_payout')
            group by 1,2""",
        (lo * 1000, hi * 1000),
    ):
        for p in both(pid):
            p.setdefault("casino", {})[game or "other"] = net
    backed = defaultdict(Counter)
    for pid, pick, blue, red, net in sql(
        """select b.discord_id,b.pick,m.blue_ids,m.red_ids,
        sum(case when t.kind in ('stake','settlement','refund','cancel') then t.amount else 0 end)
        from prediction_bets b join prediction_markets pm on pm.id=b.market_id
        join matches m on m.match_id=pm.match_id join prediction_transactions t
        on t.market_id=b.market_id and t.account_id=b.discord_id
        where b.status='settled' and b.created_at>=? and b.created_at<?
        and t.created_at>=? and t.created_at<? group by b.discord_id,b.market_id
        having count(distinct b.id)=1 and sum(t.kind='stake')=1""",
        (lo * 1000, hi * 1000, lo * 1000, hi * 1000),
    ):
        for p in both(pid):
            x = p["extras"]
            x["bestNet"] = max(x["bestNet"], net)
            x["worstNet"] = min(x["worstNet"], net)
            if pick in ("blue", "red"):
                for i in json.loads(blue if pick == "blue" else red):
                    backed[pid][str(i)] += net
                if pid in json.loads(red if pick == "blue" else blue):
                    x["againstSelf"] += 1
    for pid, profits in backed.items():
        if pid in people:
            i = max(profits, key=profits.get)
            people[pid]["backed"] = [names.get(i) or "Unknown", profits[i]]


def best(data, score=lambda x: x):
    if data:
        k = max(data, key=lambda k: score(data[k]))
        return [k, score(data[k])]


def name(pid):
    return names.get(pid) or "Unknown player"


players = {k: p for k, p in people.items() if k != "community"}
allp["stats"]["players"] = len(players)
assign_offense(players, allp, minimum)
allp["leaders"] = {}


# Keep ownership by ID. Names can change or be shared by unrelated players.
winning_entries = {}


def honor(k, entries):
    top = max((n for _, n in entries), default=0)
    if top:
        winners = [ids for ids, n in entries if n == top]
        labels = sorted(" × ".join(name(pid) for pid in ids) for ids in winners)
        allp["leaders"][k] = [" + ".join(labels), top, len(winners)]
        winning_entries[k] = winners


for k in [
    "games",
    "flag_captures",
    "kills",
    "conc_jumps",
    "MVP",
    "winsStreak",
    "team_kills",
    "afterHours",
    "carrierKills",
    "narrowLosses",
    "sentry_kills",
]:
    honor(k, [((pid,), p["stats"][k]) for pid, p in players.items()])
# Reward consistency as well as volume. Keep the raw leaders for older clients.
threshold = max(minimum, 50)
for k in (
    "kills",
    "conc_jumps",
    "sentry_kills",
    "team_kills",
    "afterHours",
    "narrowLosses",
):
    denominator = "games" if k in ("afterHours", "narrowLosses") else "trackedGames"
    rates = [
        ((pid,), p["stats"][k] / p["stats"][denominator])
        for pid, p in players.items()
        if p["stats"][denominator] >= threshold
    ]
    if len(rates) >= 2:
        honor(k + "Rate", rates)
allp["awardMinimum"] = threshold
duos = {
    (i, j): v["games"]
    for i, p in players.items()
    for j, v in p["withTeam"].items()
    if i < j
}
rivals = {
    (i, j): v + players[j]["victims"][i]
    for i, p in players.items()
    for j, v in p["victims"].items()
    if j in players and (i < j or not players[j]["victims"][i])
}
for k, data in [("duo", duos), ("rivalry", rivals)]:
    honor(k, list(data.items()))

# The slideshow prefers qualified rates to raw totals. Freeze that same
# selection in each year's player files when the archive is finalized.
for key in winning_entries:
    if key.endswith("Rate"):
        continue
    rate = key + "Rate" in winning_entries
    source = key + "Rate" if rate else key
    winners = winning_entries[source]
    for ids in winners:
        for pid in ids:
            award = players[pid].setdefault("awards", {}).setdefault(key, {
                "value": allp["leaders"][source][1],
                "rate": rate,
                "shared": len(winners) > 1,
                "partners": [],
            })
            award["partners"].extend(name(other) for other in ids if other != pid)

# The primary burst is the first to reach the record. Link each other
# holder's first equivalent play, even when multiple holders share a match.
burst = allp["records"].get("ten seconds")
if burst:
    ties = []
    for pid, profile_data in players.items():
        play = profile_data["records"].get("ten seconds")
        if play and play[0] == burst[0] and pid != burst[4]["pid"]:
            info = dict(play[4])
            info.pop("pid")
            ties.append(
                dict(info, player=name(pid), match=play[1], day=play[2], map=play[3])
            )
    if ties:
        allp["burstTies"] = sorted(ties, key=lambda play: (play["day"], play["player"]))

eligible = [p["stats"] for p in players.values() if p["stats"]["games"] >= minimum]
meta = dict(
    year=year,
    start=str(start),
    until=str(end),
    zone=args.zone,
    coverage=coverage,
    first=first,
    minimum=minimum,
    pool=len(eligible),
    linkedPool=sum(bool(o["statRows"]) for o in eligible),
    games=len(matches),
    lastMatch=day,
    through=through.isoformat(),
    partial=start != date(year, 1, 1)
    or hi < int(datetime(year + 1, 1, 1, tzinfo=zone).timestamp()),
)
destination = args.out / str(year)
destination.mkdir(parents=True, exist_ok=True)
staging = tempfile.TemporaryDirectory(dir=args.out)
out = Path(staging.name)
for pid, p in people.items():
    s = p["stats"]
    for group in ["classMonths", "classMaps"]:
        p[group] = {k: best(v) for k, v in p[group].items()}
    p["name"] = "NoName PUGs" if pid == "community" else name(pid)
    p["period"] = meta
    for result in p["records"].values():
        if len(result) > 4:
            info = result[4]
            identity = info.pop("pid", None)
            info["player"] = (
                names.get(identity) or info.get("player") or "Unlinked player"
            )
    dates = sorted(map(date.fromisoformat, p["days"]))
    run = 0
    for i, d in enumerate(dates):
        run = run + 1 if i and d - dates[i - 1] == timedelta(days=1) else 1
        s["consecutive"] = max(run, s["consecutive"])
    s["teammates"] = len(p["withTeam"])
    p["social"] = {}
    for key in ["killers", "victims", "deniers", "friendly"]:
        data = p[key]
        if data:
            who, n = best(data)
            p["social"][key] = [
                name(who),
                n,
                p["victims"][who] if key == "killers" else p["killers"][who],
            ]
    rivalry = p["killers"] + p["victims"]
    dif = p["victims"] - p["killers"]
    for key, data in [("rivalry", rivalry), ("edge", dif)]:
        if data:
            who, n = best(data)
            p["social"][key] = [name(who), n]
    for key in ["killers", "victims", "deniers", "friendly"]:
        del p[key]
    if pid != "community":
        k, n = best(p["maps"], lambda r: len(r["mates"]) if "mates" in r else 0)
        p["social"]["mapFriends"] = [k, n]
        halves = {
            k: r for k, r in p["maps"].items()
            if min(r["early"], r["late"]) >= minimum
            and r["earlyDecided"] and r["lateDecided"]
        }
        if halves:
            p["social"]["improved"] = best(
                halves,
                lambda r: round(
                    100 * (r["lateWins"] / r["lateDecided"]
                           - r["earlyWins"] / r["earlyDecided"]), 1
                ),
            )
    for group, metrics in [
        ("withTeam", ["games", "wins", "rate", "elo"]),
        ("against", ["losses"]),
        ("maps", ["games", "rate", "worst", "elo", "flag_captures", "deaths", "MVP"]),
    ]:
        data = p[group]
        for metric in metrics:
            pool = {
                i: r
                for i, r in data.items()
                if r["games"] >= minimum or metric not in ("rate", "worst", "elo")
            }
            if metric in ("rate", "worst", "games", "elo", "wins", "losses"):
                pool = {i: r for i, r in pool.items() if r["games"]}
            if metric in ("rate", "worst"):
                pool = {i: r for i, r in pool.items() if r["wins"] + r["losses"]}
            if not pool or (pid == "community" and metric in ("rate", "worst", "elo")):
                continue
            pick = best(
                pool,
                lambda r: (
                    round(100 * r["wins"] / (r["wins"] + r["losses"]), 1)
                    * (-1 if metric == "worst" else 1)
                    if metric in ("rate", "worst")
                    else r[metric]
                ),
            )
            who, n = pick
            if n or metric in ("rate", "worst"):
                p["social"][group + metric] = [
                    who if group == "maps" else name(who),
                    abs(n) if metric == "worst" else n,
                    pool[who]["games"],
                ]
        del p[group]
    for key in ["days", "months", "hours", "weekdays", "weapons", "mvpDays"]:
        p[key] = best(p.get(key))
    s["defenseSeconds"] = sum(p["classes"].values())
    if pid == "community":
        title = "The whole server"
    elif s["games"] < minimum:
        title = "The Guest Star"
    else:
        p["percentiles"] = {}
        for k in [
            "games",
            "kills",
            "flag_captures",
            "conc_jumps",
            "MVP",
            "enemy_damage",
        ]:
            pool = [o for o in eligible if k == "games" or o["statRows"]]
            if len(pool) >= 2 and (k == "games" or s["statRows"]):
                p["percentiles"][k] = round(
                    100 * sum(o[k] < s[k] for o in pool) / len(pool), 1
                )
        if not p["percentiles"]:
            del p["percentiles"]
        scores = {
            "The Ironman": s["games"] / 500,
            "The Night Owl": (
                p["hours"][1] / s["games"] * 3 if p["hours"][0] < 5 else 0
            ),
            "The Specialist": max(p["classes"].values(), default=0)
            / max(1, s["defenseSeconds"]),
            "The Social Butterfly": s["teammates"] / 100,
            "The Demolition Crew": s["sentry_kills"] / s["games"] / 2,
        }
        title = max(scores, key=scores.get)
    p["title"] = title
    if not args.side_games:
        p["extras"] = {}
    if not pid.isdecimal() and pid != "community":
        raise ValueError("Unexpected player identifier")
    ids = [k for k, v in links.items() if pid in v and len(v) == 1]
    if ids:
        marks = ",".join("?" * len(ids))
        totals = sql(
            f"""select count(distinct match_id),sum(kills),sum(flag_captures),sum(deaths),sum(enemy_damage),sum(conc_jumps)
            from match_player_stats join matches using(match_id)
            where status='completed' and match_type='pickup' and created_at>=? and created_at<?
            and (steam_id in ({marks}) or (player_key in ({marks}) and coalesce(steam_id,'') not in ({marks})))""",
            [lo, hi] + ids * 3,
        ).fetchone()
        s["linkedMatches"] = totals[0]
        for k, n in zip(
            ["kills", "flag_captures", "deaths", "enemy_damage", "conc_jumps"],
            totals[1:],
        ):
            if s[k] != (n or 0):
                raise ValueError(f"Profile mismatch: {pid} {k} {s[k]} vs {n}")
    (out / (pid + ".json")).write_text(
        json.dumps(p, ensure_ascii=False, sort_keys=True), encoding="utf8"
    )
for metric, field in [("enemyScoreboard", "kills"), ("teamScoreboard", "team_kills")]:
    if event_totals[metric] != allp["stats"][field]:
        raise ValueError(f"Community scoreboard mismatch for {field}")
db.close()
event_audit = dict(totals=event_totals, matches=event_issues)
print("Wrapped event audit", dict(event_totals), flush=True)
if cache:
    cache.publish(
        out,
        dict(
            meta,
            eventAudit=event_audit,
            lastMatchId=matches[-1]["match_id"],
            missingPlayerStats=missing_stats,
        ),
    )
    staging.cleanup()
    raise SystemExit(0)
# Publish into the offline build directory only after every profile validates.
for f in out.glob("*.json"):
    f.replace(destination / f.name)
for f in destination.glob("*.json"):
    if f.stem.isdecimal() and f.stem not in players:
        f.unlink()
        f.with_suffix(".png").unlink(missing_ok=True)
staging.cleanup()
print(meta, len(players))
