"""Private, incremental materialization for the Wrapped review API."""

import hashlib, json, sqlite3, zlib
from pathlib import Path


def digest(value):
    return hashlib.sha256(repr(value).encode()).hexdigest()


class Cache:
    def __init__(
        self, args, sql, matches, tables, names, hidden, links, canonical, closing_ratings, closed
    ):
        self.year = args.year
        self.db = sqlite3.connect(args.out / "live.db", timeout=15)
        self.db.executescript("""
        pragma journal_mode=wal;
        create table if not exists contributions(year integer, mid text, sig text, data blob, primary key(year,mid));
        create table if not exists recaps(year integer,pid text,version text,data text,primary key(year,pid));
        create table if not exists builds(year integer primary key,stamp text,period text);
        """)
        markers = {
            m["match_id"]: [tuple(m), sorted(canonical[m["match_id"]], key=str)]
            for m in matches
        }
        for table, columns in [
            ("match_rounds", "round_num,duration_seconds"),
            ("match_stat_imports", "source,imported_at,status"),
            ("match_parser_results", "parser_version,source_hash,parsed_at"),
            ("pickup_flag_carry_rounds", "round_number,artifact_sha256,processed_at"),
            ("pickup_flag_death_rounds", "round_number,artifact_sha256,processed_at"),
            ("match_player_stats", "player_key,steam_id,imported_at"),
        ]:
            if table in tables:
                for mid, *values in sql(f"select match_id,{columns} from {table}"):
                    if mid in markers:
                        markers[mid].append((table, values))
        for table in ("match_kill_events", "match_flag_events"):
            if table in tables:
                for mid, values in markers.items():
                    values.append(
                        sql(
                            f"select max(id) from {table} where match_id=?", (mid,)
                        ).fetchone()[0]
                    )
        self.links = links
        self.dependencies = set()
        self.markers = markers
        self.base = digest(
            (
                Path(__file__).with_name("wrapped.py").read_bytes(),
                Path(__file__).read_bytes(),
                Path(__file__).with_name("wrapped_events.py").read_bytes(),
                (Path(__file__).resolve().parents[1] / "api/src/db/weaponTotals.sql").read_bytes(),
                args.zone,
            )
        )
        ratings = [
            tuple(r)
            for r in sql(
                "select match_id,player_id,before,after,delta,ts from rating_changes"
            )
            if r[0] in markers
        ]
        self.stamp = digest(
            (
                self.base,
                sorted((k, sorted(v)) for k, v in links.items()),
                markers,
                ratings,
                sorted(closing_ratings.items()),
                sorted(names.items()),
                sorted(hidden),
                args.minimum,
                args.start,
                args.until,
                closed,
                Path(__file__).with_name("wrapped_offense.py").read_bytes(),
            )
        )
        if self.db.execute(
            "select 1 from builds where year=? and stamp=?", (self.year, self.stamp)
        ).fetchone():
            raise SystemExit(0)
        self.updated = 0

    def get(self, mid, build):
        sig = digest((self.base, self.markers[mid]))
        row = self.db.execute(
            "select data from contributions where year=? and mid=? and sig=?",
            (self.year, mid, sig),
        ).fetchone()
        if row:
            deps, result = json.loads(zlib.decompress(row[0]))
            if all(sorted(self.links.get(key, ())) == ids for key, ids in deps):
                return result
        self.dependencies.clear()
        result = build()
        self.db.execute(
            "insert or replace into contributions values(?,?,?,?)",
            (
                self.year,
                mid,
                sig,
                zlib.compress(
                    json.dumps(
                        [
                            [
                                (k, sorted(self.links.get(k, ())))
                                for k in self.dependencies
                            ],
                            result,
                        ]
                    ).encode(),
                    1,
                ),
            ),
        )
        self.updated += 1
        if self.updated % 100 == 0:
            self.db.commit()
        return result

    def publish(self, out, meta):
        with self.db:
            self.db.execute("delete from recaps where year=?", (self.year,))
            for file in out.glob("*.json"):
                data = file.read_text(encoding="utf8")
                self.db.execute(
                    "insert into recaps values(?,?,?,?)",
                    (self.year, file.stem, digest(data), data),
                )
            self.db.execute(
                "insert or replace into builds values(?,?,?)",
                (self.year, self.stamp, json.dumps(meta)),
            )
        print(f"Updated {self.updated} match summaries", flush=True)
