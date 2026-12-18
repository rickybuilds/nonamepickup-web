"""Offensive identities from verified attacking rounds only."""

from collections import Counter

TITLES = {
    "caps": "The Flag Goblin",
    "openers": "The Door Opener",
    "damage": "The Wrecking Ball",
    "conversion": "The Delivery Driver",
    "deaths": "The Kamikaze",
    "scout": "The Speed Demon",
    "spy": "The Infiltrator",
}


def metrics(o):
    rounds = o["rounds"]
    if not rounds:
        return {}
    caps = o["flag_captures"]
    touches = o["flag_touches"]
    values = {
        "caps": caps / rounds,
        "openers": o["initial_touches"] / rounds,
        "damage": o["enemy_damage"] / rounds,
    }
    if touches >= 20 and caps <= touches:
        values["conversion"] = caps / touches
    if caps >= 5:
        values["deaths"] = o["deaths_by_enemy"] / caps
    if o["seconds"]:
        for cls in ("scout", "spy"):
            values[cls] = o[cls] / o["seconds"]
    return values


def assign_offense(players, community, minimum):
    # Compare each player's strongest attribute with established attackers.
    # Keep low-volume players out of the reference population and public ranks.
    pools = {k: [] for k in TITLES}
    for p in players.values():
        o = p["offense"]
        if o["rounds"] >= minimum:
            for k, v in metrics(o).items():
                pools[k].append(v)

    distribution = Counter()
    for p in players.values():
        o = p["offense"]
        values = metrics(o)
        if not values:
            # No Steam linkage is needed for a Discord-attributed kill event.
            if o["enemyKills"]:
                p["attack"] = {"title": "The Breacher", "metric": "kills"}
            elif o["enemyDeaths"]:
                p["attack"] = {"title": "The Respawn Regular", "metric": "respawns"}
            else:
                p["attack"] = {"title": "The Mystery Runner", "metric": "unknown"}
            continue
        candidates = {}
        for key, value in values.items():
            if value <= 0:
                continue
            if key == "scout" and value < 0.15 or key == "spy" and value < 0.05:
                continue
            pool = pools[key]
            if len(pool) < 2:
                continue
            rank = sum(x < value for x in pool) / len(pool)
            # Rare class switches and low capture totals alone aren't identities.
            if key in ("deaths", "scout", "spy") and rank < 0.75:
                continue
            candidates[key] = rank
        key = (
            max(candidates, key=candidates.get)
            if candidates
            else next((k for k in ("caps", "openers", "damage") if values[k] > 0), None)
        )
        if not key:
            p["attack"] = {"title": "The Runner", "metric": "rounds"}
            continue
        p["attack"] = {"title": TITLES[key], "metric": key, "value": values[key]}
        if o["rounds"] >= minimum:
            distribution[TITLES[key]] += 1
    community["attackStyles"] = dict(distribution.most_common())
