"""Cross-check independent fact tables in an offline SQLite snapshot."""
import json
import sqlite3
import sys
from pathlib import Path


def audit(filename):
    db = sqlite3.connect(Path(filename).resolve().as_uri() + "?mode=ro", uri=True)
    db.execute("PRAGMA cache_size=-8192")
    db.execute("PRAGMA temp_store=FILE")
    if "--corrected" in sys.argv:
        sql_file = Path(__file__).resolve().parents[1] / "api/src/db/weaponTotals.sql"
        db.executescript(sql_file.read_text(encoding="utf8"))
    if "--pickups" in sys.argv:
        db.execute("CREATE TEMP VIEW matches AS SELECT * FROM main.matches WHERE status='completed' AND match_type='pickup'")
        for table in ("match_player_stats", "match_player_round_stats", "match_player_weapons",
                      "match_player_classes", "match_rounds", "rating_changes"):
            if table == "match_player_weapons" and "--corrected" in sys.argv:
                continue
            db.execute(f"CREATE TEMP VIEW {table} AS SELECT * FROM main.{table} "
                       "WHERE match_id IN (SELECT match_id FROM temp.matches)")
    fields = ("kills team_kills conced_kills sentry_kills deaths_by_enemy deaths_by_team "
              "suicides enemy_damage team_damage damage_taken_enemy damage_taken_team "
              "self_damage conc_jumps flag_captures flag_touches initial_touches flag_time_seconds").split()
    def report(name, sql):
        cursor = db.execute(sql)
        print(name, json.dumps(dict(zip([c[0] for c in cursor.description], cursor.fetchone()))))

    report("Population", """SELECT count(*) completed,
        sum(not exists(select 1 from match_player_stats s where s.match_id=m.match_id)) missing_stats,
        sum(not exists(select 1 from match_rounds r where r.match_id=m.match_id)) missing_rounds,
        sum(not exists(select 1 from rating_changes c where c.match_id=m.match_id)) missing_ratings,
        sum(winner='TIE') ties, sum(winner='BLUE') blue, sum(winner='RED') red
        FROM matches m WHERE status='completed'""")
    totals = ", ".join(f"CASE WHEN count({f})=count(*) THEN sum({f}) END AS {f}" for f in fields)
    comparisons = ", ".join(f"sum(abs(s.{f}-r.{f})>0.001) AS {f}" for f in fields)
    report("Round differences by player-match", f"""
        WITH r AS (SELECT match_id,player_key,{totals} FROM match_player_round_stats
                   GROUP BY match_id,player_key)
        SELECT count(*) players, count(r.player_key) with_rounds,{comparisons}
        FROM match_player_stats s LEFT JOIN r USING(match_id,player_key)""")
    report("Weapons", """WITH w AS (SELECT match_id,player_key,sum(kills) n
        FROM match_player_weapons GROUP BY match_id,player_key)
        SELECT count(w.player_key) with_weapon_rows, sum(s.kills!=n) different,
        sum(s.kills>0 AND w.player_key IS NULL) missing
        FROM match_player_stats s LEFT JOIN w USING(match_id,player_key)""")
    report("Classes", """SELECT count(*) entries, sum(seconds<0) negative,
        sum(seconds>duration_seconds+1) longer_than_round,
        sum(duration_seconds IS NULL) unknown_duration
        FROM match_player_classes LEFT JOIN match_rounds USING(match_id,round_num)""")
    report("Ratings", """SELECT count(*) entries,
        sum(abs(after-before-delta)>0.001) different,
        count(*)-(SELECT count(*) FROM (SELECT DISTINCT match_id,player_id FROM rating_changes)) repeated
        FROM rating_changes""")
    db.close()


if __name__ == "__main__":
    audit(sys.argv[1])
