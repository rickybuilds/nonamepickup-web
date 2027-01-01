"""Render one share image at a time. Used by the private API and offline archive CLI."""

import json, sys
from datetime import date
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

ink = "#0c1015"
white = "#fff3d6"
hot = "#ff8784"
blue = "#4071aa"
gold = "#ff9e51"


def render_card(p, year, pid, font):
    def label(x, y, value, size, color=white, width=930):
        while True:
            face = ImageFont.truetype(font, size)
            if face.getlength(value) <= width or size <= 12:
                break
            size -= 2
        draw.text((x, y), value, font=face, fill=color, anchor="lt")

    def tower(x, y, color):
        draw.rectangle((x + 85, y - 170, x + 93, y), fill=white)
        draw.polygon(
            [
                (x + 93, y - 170),
                (x + 228, y - 148),
                (x + 198, y - 115),
                (x + 228, y - 83),
                (x + 93, y - 102),
            ],
            color,
            outline=ink,
            width=6,
        )
        draw.rectangle((x, y, x + 260, 1050), fill=ink)
        draw.polygon(
            [(x + 260, y), (x + 333, y + 46), (x + 333, 1050), (x + 260, 1050)],
            "#303046",
        )
        draw.rectangle((x, y + 24, x + 260, y + 55), color)
        for j in range(4):
            draw.rectangle((x + 14 + j * 62, y + 82, x + 53 + j * 62, y + 107), gold)

    s = p["stats"]
    period = p["period"]
    image = Image.new("RGB", (1080, 1350), ink)
    draw = ImageDraw.Draw(image)
    draw.rectangle((0, 418, 1080, 950), blue)
    draw.ellipse((275, 471, 825, 1021), gold)
    for y in range(670, 940, 30):
        draw.rectangle((0, y, 1080, y + int((y - 600) / 19)), blue)
    tower(-45, 670, hot)
    tower(756, 619, blue)
    draw.polygon([(0, 830), (540, 945), (1080, 821), (1080, 1030), (0, 1030)], ink)
    label(68, 60, "NN  //  TFC     +     NONAME PUGS", 40, gold)
    label(68, 155, p["name"].upper(), 151)
    main = max(p["classes"], key=p["classes"].get) if s.get("defenseSeconds") else None
    attack = p.get("attack", {}).get("title")
    if p.get("attackStyles"):
        attack = max(p["attackStyles"], key=p["attackStyles"].get)
    if attack:
        label(68, 304, "OFFENSE   //   " + attack.upper(), 42, hot)
        if main:
            label(68, 359, "DEFENSE   //   " + main.upper(), 38, gold)
    else:
        label(68, 331, p["title"].upper(), 54, hot)
    label(331, 577, str(year), 164, ink, 428)
    label(343, 750, "WRAPPED", 75, ink, 395)
    for i, (k, title) in enumerate(
        [("games", "PICKUPS"), ("kills", "KILLS"), ("flag_captures", "CAPS")]
    ):
        label(68 + 330 * i, 1000, format(s[k], ",") if k in s else "—", 86, white, 293)
        label(68 + 330 * i, 1112, title, 36, gold)
    rival = p["social"].get("rivalry")
    if rival:
        label(
            68,
            1186,
            f"RIVAL   //   {rival[0]}   •   {rival[1]:,} KILLS TRADED",
            34,
            hot,
        )
    elif s.get("players"):
        label(
            68,
            1186,
            f"{s['players']} PLAYERS   //   {s.get('conc_jumps',0):,} CONC JUMPS",
            34,
            hot,
        )
    ranks = p.get("percentiles")
    if ranks and max(ranks.values()) > 0:
        key = max(ranks, key=ranks.get)
        ribbon = f"AHEAD OF {ranks[key]:g}%   /   {key.replace('_', ' ').upper()}"
    elif p.get("leaders", {}).get("duo"):
        duo, games, *_ = p["leaders"]["duo"]
        ribbon = f"TOP DUO   /   {duo}   /   {games} GAMES"
    else:
        ribbon = p["title"].upper()
    draw.rounded_rectangle(
        (138, 869, 942, 939), radius=12, fill=ink, outline=gold, width=3
    )
    label(167, 888, ribbon, 35, gold, 746)
    through = date.fromisoformat(
        period.get("through", period["lastMatch"])[:10]
    ).strftime("%m/%d/%Y")
    start = date.fromisoformat(period["start"]).strftime("%m/%d/%Y")
    label(
        68,
        1264,
        f"{start}  /  THROUGH {through}    •    RECORDED TOTALS",
        30,
    )
    label(
        68,
        1310,
        f"nonamepickup.servehalflife.com/v3/wrapped.html?year={str(year)}&id={pid}",
        24,
        gold,
    )
    return image


def save_card(file, font, fast=False):
    profile = json.loads(file.read_text(encoding="utf8"))
    image = render_card(profile, file.parent.name, file.stem, font)
    image.save(file.with_suffix(".png"), **({"compress_level": 1} if fast else {}))


if __name__ == "__main__":
    root = Path(sys.argv[1])
    font = sys.argv[2]
    years = []
    for folder in sorted(root.glob("[0-9][0-9][0-9][0-9]"), reverse=True):
        if not (folder / "community.json").exists():
            continue
        years.append(folder.name)
        if len(sys.argv) > 3 and folder.name != sys.argv[3]:
            continue
        if "--fast" in sys.argv[4:]:
            from concurrent.futures import ProcessPoolExecutor
            from functools import partial

            # Limit concurrent image buffers and CPU use on the game host.
            with ProcessPoolExecutor(max_workers=2) as pool:
                list(pool.map(partial(save_card, font=font, fast=True), folder.glob("*.json")))
        else:
            for f in folder.glob("*.json"):
                save_card(f, font)
    if not years:
        raise SystemExit("No generated archives")
    (root / "years.json").write_text(json.dumps(years))
