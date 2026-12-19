"""Reconcile one pickup at a time. Never change the source event tables."""

from collections import Counter


def clean(rows, signature, kind, audit, expected=None):
    # A complete repeated import can contain genuine repeated events itself.
    # Keep one whole sequence, including those events, in its original order.
    keys = [signature(r) for r in rows]
    size = len(keys)
    audit[kind + "Rows"] = size
    if not size:
        return rows
    for width in range(1, size // 2 + 1):
        if size % width or keys[width] != keys[0]:
            continue
        if keys[:width] * (size // width) != keys:
            continue
        if width == 1 and expected is None:
            break
        if (
            expected is not None
            and sum(r["is_enemy_kill"] for r in rows[:width]) != expected
        ):
            continue
        rows = rows[:width]
        keys = keys[:width]
        audit[kind + "Removed"] = size - width
        break
    collisions = len(keys) - len(set(keys))
    if collisions:
        audit[kind + "RepeatedKeysKept"] = collisions
    return rows


def kills(sql, mid, stats, audit):
    events = list(
        sql(
            """select id,round_num,event_time_seconds,attacker_key,victim_key,
        attacker_discord_id,victim_discord_id,attacker_name,victim_name,
        is_enemy_kill,is_team_kill,is_flag_carrier_kill,attacker_team,victim_team,
        attacker_class,attacker_class_confidence,weapon,weapon_name
        from match_kill_events where match_id=? order by id""",
            (mid,),
        )
    )

    def key(r):
        return (
            r["round_num"],
            r["event_time_seconds"],
            r["attacker_key"] or r["attacker_name"],
            r["victim_key"] or r["victim_name"],
            r["weapon"] or r["weapon_name"],
            r["is_enemy_kill"],
            r["is_team_kill"],
        )

    expected = sum(r["kills"] or 0 for r in stats) if stats else None
    events = clean(events, key, "kill", audit, expected)
    # Partial copies can only be discarded when the exact distinct events
    # reconcile for that attacker and category. Retain ambiguous collisions.
    targets = {
        (r["player_key"], k): r[field]
        for r in stats
        for k, field in (("is_enemy_kill", "kills"), ("is_team_kill", "team_kills"))
    }

    # The parser sometimes logs one death as both weapon-0 and infection.
    # Match one-to-one, then require the attacker total to agree independently.
    def death(r):
        sig = key(r)
        return sig[:4] + sig[5:]

    infections = Counter(death(r) for r in events if r["weapon_name"] == "infection")
    placeholders = set()
    counts = Counter()
    unique = Counter()
    seen = set()
    copies = set()
    groups = {}
    for i, r in enumerate(events):
        group = (
            r["attacker_key"],
            "is_enemy_kill" if r["is_enemy_kill"] else "is_team_kill",
        )
        if not r[group[1]]:
            continue
        groups[i] = group
        counts[group] += 1
        if r["event_time_seconds"] is None or not (r["victim_key"] or r["victim_name"]):
            unique[group] += 1
            continue
        if r["weapon_name"] == "none" and infections[death(r)]:
            infections[death(r)] -= 1
            copies.add(i)
            placeholders.add(i)
            continue
        sig = key(r) + (
            r["is_flag_carrier_kill"],
            r["attacker_discord_id"],
            r["victim_discord_id"],
        )
        if sig in seen:
            copies.add(i)
        else:
            seen.add(sig)
            unique[group] += 1
    drop = {
        i
        for i in copies
        if unique[groups[i]] == targets.get(groups[i])
        and counts[groups[i]] > unique[groups[i]]
    }
    if drop:
        events = [r for i, r in enumerate(events) if i not in drop]
        audit["killRemoved"] += len(drop)
        audit["infectionRemoved"] = len(drop & placeholders)
        audit["killRepeatedKeysKept"] -= len(drop - placeholders)
    for field, stat, label in [
        ("is_enemy_kill", "kills", "enemy"),
        ("is_team_kill", "team_kills", "team"),
    ]:
        n = sum(r[field] or 0 for r in events)
        audit[label + "Events"] = n
        if stats:
            total = sum(r[stat] or 0 for r in stats)
            audit[label + "Scoreboard"] = total
            if label == "team" and total and not n:
                audit["missingTeamLogs"] = 1
            elif n != total:
                audit[label + "Mismatch"] = 1
    return sorted(
        events, key=lambda r: (r["round_num"] or 0, r["event_time_seconds"] or 0)
    )


def flags(rows, audit):
    def key(r):
        return (
            r["round_num"],
            r["game_time_seconds"],
            r["player_key"] or r["display_name"],
            r["flag_event_type"],
            r["subtype"],
            r["other_player_key"],
            r["value"],
        )

    return clean(rows, key, "flag", audit)
