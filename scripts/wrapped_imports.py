"""Compare the season inputs without copying the live SQLite database."""

from hashlib import sha256


def import_digest(db, start, end):
    # Call inside the same read transaction as the recap or release checks.
    # The builder uses sqlite3.Row while the release checker returns tuples.
    digest = sha256()
    for match in db.execute(
        """SELECT * FROM matches WHERE match_type='pickup'
           AND created_at>=? AND created_at<? ORDER BY created_at,match_id""",
        (start, end),
    ):
        digest.update(repr(tuple(match)).encode())
    for table, order in (("match_player_stats", "player_key"),
                         ("match_player_round_stats", "player_key,round_num")):
        digest.update(table.encode())
        for (match_id,) in db.execute(
            """SELECT match_id FROM matches WHERE match_type='pickup'
               AND status='completed' AND created_at>=? AND created_at<?
               ORDER BY created_at,match_id""", (start, end)
        ):
            for row in db.execute(
                f"SELECT * FROM {table} WHERE match_id=? ORDER BY {order}", (match_id,)
            ):
                digest.update(repr(tuple(row)).encode())
    return digest.hexdigest()
