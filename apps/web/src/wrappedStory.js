export function fortress(i, headline) {
  const icon =
    new Map([
      ["soldier", 3],
      ["demoman", 1],
      ["medic", 2],
      ["The Wrecking Ball", 3],
      ["The Flag Goblin", 0],
      ["The Delivery Driver", 0],
      ["The Door Opener", 0],
      ["The Kamikaze", 1],
      ["The Speed Demon", 3],
      ["The Infiltrator", 0],
    ]).get(headline) ?? i % 4;
  const tone = ["#447ec5", "#ff5845", "#ad77f9", "#27ba99"][i % 4];
  const tower = (x, y, c) => `<g transform="translate(${x} ${y})">
    <path stroke="#fff3d7" stroke-width="6" d="M70 5V-151"/>
    <path class="flag" fill="${c}" stroke="#101320" stroke-width="5" d="M73-148l122 19-32 28 32 41-122-20z"/>
    <path fill="#fff3d7" d="M104-129l14 3-13 33-14-2zm25 5 14 3-13 33-14-2z"/>
    <path fill="#151729" d="M0 0h158v330H0z"/><path fill="#31344c" d="M158 0l53 35v320l-53-25z"/>
    <path fill="${c}" d="M0 10h158v24H0z"/><path fill="#ffcf53" d="M10 51h31v16H10zm48 0h31v16H58zm48 0h31v16h-31z"/>
    <path fill="#070915" d="M20 220v-96l22-24h70l22 24v96z"/>
    <path stroke="${c}" stroke-width="6" d="M30 214v-85l17-18h61l16 18v85" fill="none"/>
  </g>`;
  const icons = [
    '<path d="M-18 72V-98h10V72zM-8-96l121 20-37 29 37 44L-8-23z" fill="#ff6864"/>',
    '<path d="M-36-58v-30h73v30L72-20V42L34 76H-34L-72 42V-20z" fill="#51674e"/><path d="M-65-10H65M-65 24H65M-21-48V60M21-48V60M-35-87H57L87-15" fill="none"/>',
    '<path d="M-87-50H87V69H-87z" fill="#fff3d7"/><path d="M-35-50v-22h70v22" fill="none"/><path fill="#ff6864" stroke="none" d="M-15-35h30v29h29v30H15v29h-30V24h-29V-6h29z"/>',
    '<path d="M-30 57V-52L0-107l30 55V57z" fill="#e2e3cd"/><path d="M-30-52H30L0-107zM-30 7l-25 57 25-7zm60 0 25 57-25-7z" fill="#ff6864"/><path fill="#ff9d18" d="M-17 59L0 116l17-57z"/>',
  ];
  return `<figure aria-hidden="true"><svg viewBox="0 0 700 750">
    <circle cx="350" cy="387" r="305" fill="${tone}"/>
    <circle cx="350" cy="337" r="223" fill="#ff9e51"/>
    ${Array.from({ length: 14 }, (_, j) => `<path d="M85 ${353 + j * 15}h535" stroke="${tone}" stroke-width="${j + 1}"/>`).join("")}
    <path fill="#282a43" d="M23 490l134-180 119 160 103-113 78 72 91-154 132 215v199H23z"/>
    <g transform="translate(341 269) rotate(${i % 2 ? 18 : -16}) scale(1.5)" stroke="#101320" stroke-width="9" stroke-linejoin="round">${icons[icon]}</g>
    ${tower(37, 406, "#ff6864")}${tower(439, 357, "#447ec5")}
    <path fill="#0a0c19" d="M0 550l325 73 375-125v252H0z"/>
    <path fill="#353950" d="M0 564l334 72 366-119v15L330 658 0 586z"/>
    <path stroke="#ff9e51" stroke-width="8" d="M24 609l208 44m215-9 240-85"/>
  </svg></figure>`;
}

const fmt = (n) =>
  n == null
    ? "—"
    : Number(n).toLocaleString("en-US", { maximumFractionDigits: 1 });
const esc = (value) =>
  String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
export function story(p, community) {
  const slides = [];
  const add = (tag, headline, subtitle, text, detail = "", extra = "") =>
    slides.push({ tag, headline, subtitle, text, detail, extra });
  const link = (mid, label) =>
    '<a target="_blank" rel="noopener" href="match.html?id=' +
    encodeURIComponent(mid) +
    '">' +
    esc(label) +
    "</a>";
  const bestEntry = (obj, reverse = false) =>
    Object.entries(obj).sort((a, b) =>
      reverse ? a[1] - b[1] : b[1] - a[1],
    )[0];

  const { stats: s, period: t, social: r, records: b, elo, classes } = p;
  const who = community ? "The server" : p.name;
  const num = (k) => fmt(s[k] || 0);
  const pair = (k) => (r[k] ? r[k][0] + " · " + fmt(r[k][1]) : "—");
  const record = (k) => (b[k] ? fmt(b[k][0]) + " on " + b[k][3] : "—");
  const jump = (k) =>
    b[k] ? link(b[k][1], "Open " + b[k][3] + " • " + b[k][2]) : "";
  const under = t.minimum + " games minimum";
  const partial =
    t.partial ??
    (t.start !== t.year + "-01-01" || t.until !== t.year + 1 + "-01-01");
  const through = t.through
    ? t.through.slice(0, 16).replace("T", " ")
    : t.lastMatch;
  const period =
    (partial ? "Partial • " : "") + t.start + " – " + through + " · " + t.zone;

  add(
    "NoName PUGs  //  " + t.year,
    who,
    "Wrapped " + t.year,
    community
      ? "Two flags. Eight players. A collective refusal to go to bed."
      : "Your year in the flag room. The server kept receipts.",
  );
  add(
    "The roll call",
    num("games"),
    community
      ? num("players") + " players answered the call."
      : "rostered pickups",
    community
      ? num("red") +
          " red wins. " +
          num("blue") +
          " blue wins. " +
          num("ties") +
          " ties."
      : num("wins") +
          " wins, " +
          num("losses") +
          " losses and " +
          num("ties") +
          " ties." +
          (s.games >= t.minimum
            ? " A " + fmt((100 * (s.wins || 0)) / s.games) + "% win rate."
            : ""),
    (s.seconds ? fmt(s.seconds / 3600) + " hours across both sides. " : "") +
      "First up on " +
      p.first[0] +
      ". Last seen " +
      p.last[0] +
      ".",
    "<p>" +
      link(p.first[1], "First game") +
      " · " +
      link(p.last[1], "Last game") +
      "</p>",
  );
  add(
    "Queue history",
    p.days[1] + " games",
    p.days[0],
    "The busiest day of the year. The phrase “one more” was doing a lot of work.",
    p.months[0] +
      " led with " +
      p.months[1] +
      " games. Peak day was " +
      p.weekdays[0] +
      ". Busiest start hour • " +
      String(p.hours[0]).padStart(2, "0") +
      ":00 local. " +
      s.consecutive +
      " consecutive days played at peak.",
  );
  if (!community)
    add(
      "Momentum",
      num("winsStreak") + " straight",
      "Longest winning streak",
      "Longest losing streak? " +
        num("lossesStreak") +
        ". " +
        (s.lossesStreak > s.winsStreak
          ? "You kept queuing. We respect that."
          : "The matchmaking gods blinked first."),
    );
  add(
    "Home turf",
    r.mapsgames[0],
    r.mapsgames[1] + " pickups here.",
    r.mapsrate
      ? "Best win rate • " +
          pair("mapsrate") +
          "%. Toughest map • " +
          pair("mapsworst") +
          "%. " +
          under +
          "."
      : "By now the walls probably recognize you.",
    [
      r.mapselo ? "Best net ELO • " + pair("mapselo") : "",
      r.mapFriends ? "Most teammates • " + pair("mapFriends") : "",
      r.improved?.[1] > 0
        ? "Biggest second-half improvement • " + pair("improved") + " points"
        : "",
    ]
      .filter(Boolean)
      .join(". "),
  );
  const displayClass = (key) =>
    key === "hwguy" ? "HWGuy" : key.charAt(0).toUpperCase() + key.slice(1);
  if (s.defenseSeconds) {
    const [main, sec] = bestEntry(classes);
    const bars = Object.entries(classes)
      .sort((a, b) => b[1] - a[1])
      .map(
        ([c, n]) =>
          '<div class="bar"><span>' +
          esc(displayClass(c)) +
          '</span><b style="width:' +
          (60 * n) / s.defenseSeconds +
          '%"></b>' +
          fmt((100 * n) / s.defenseSeconds) +
          "%</div>",
      )
      .join("");
    add(
      "Defense only  /  " + fmt(s.defenseSeconds / 3600) + " recorded hours",
      main,
      fmt((100 * sec) / s.defenseSeconds) + "% of defensive time",
      fmt(sec / 3600) +
        " hours on " +
        displayClass(main) +
        ". " +
        ({
          soldier: "The floor took most of the splash damage.",
          engineer: "That sentry had a longer shift than the night crew.",
          demoman:
            "You left a little something by the flag. Several little somethings.",
          hwguy: "Nobody got through without a very loud conversation.",
          medic: "Yes, on defense. We checked twice.",
        }[main] || "The flag room remembers."),
      "",
      bars,
    );
  }
  if (s.defenseRounds && Object.keys(p.classKills || {}).length) {
    const [role, n] = bestEntry(p.classKills);
    const favorite = p.classMaps[r.mapsgames[0]];
    const month = p.classMonths[p.months[0]];
    add(
      "Defensive class specialist",
      role,
      fmt(n) + " enemy kills on defense",
      (favorite
        ? "On " +
          r.mapsgames[0] +
          ", the go-to class was " +
          displayClass(favorite[0]) +
          ". "
        : "") +
        (month
          ? "In " + p.months[0] + ", it was " + displayClass(month[0]) + "."
          : ""),
      "Only confirmed defensive classes count. Map and month picks use time on defense.",
    );
  }
  if (p.offense && p.attack && !community) {
    const o = p.offense;
    const { title, metric, value } = p.attack;
    const stat = (k) => fmt(o[k] || 0);
    const evidence = {
      caps: [
        stat("flag_captures") + " flags delivered",
        fmt(value) +
          " captures per attacking round. The flag stand has started asking for a deposit.",
      ],
      openers: [
        stat("initial_touches") + " initial touches",
        fmt(value) +
          " per attacking round. You got the flag moving. Somebody else got the parade.",
      ],
      damage: [
        stat("enemy_damage") + " damage on offense",
        fmt(value) +
          " per attacking round. The plan was to get past defense. You chose demolition.",
      ],
      conversion: [
        fmt(value * 100) + " caps per 100 touches",
        stat("flag_captures") +
          " captures from " +
          stat("flag_touches") +
          " touches. No signature required.",
      ],
      deaths: [
        fmt(value) + " deaths to defenders per cap",
        "Defenders took you out " +
          stat("deaths_by_enemy") +
          " times. You came back with " +
          stat("flag_captures") +
          " flags. Respawn was part of the route.",
      ],
      scout: [
        fmt(value * 100) + "% Scout on offense",
        fmt((o.scout || 0) / 60) +
          " minutes at full sprint. The rest of the team is still catching up.",
      ],
      spy: [
        fmt(value * 100) + "% Spy on offense",
        fmt((o.spy || 0) / 60) +
          " minutes undercover. Their defense is still counting teammates.",
      ],
      kills: [
        stat("enemyKills") + " attacking kills",
        "The round report went missing. The kill feed kept receipts.",
      ],
      respawns: [
        stat("enemyDeaths") + " deaths on offense",
        "The kill feed caught you making repeat visits to spawn.",
      ],
      rounds: [
        stat("rounds") + " attacking rounds",
        "You clocked in on offense. The flag kept its distance.",
      ],
      unknown: [
        num("games") + " rostered pickups",
        "No verified attacking rounds or combat events. Your playbook stays classified.",
      ],
    }[metric];
    if (evidence)
      add(
        "Your offensive personality",
        title,
        evidence[0],
        evidence[1],
        o.rounds
          ? (o.rounds < t.minimum ? "Early read • " : "") +
              stat("rounds") +
              " attacking rounds logged."
          : "Limited coverage • no linked round totals.",
      );
  }
  if (community && p.attackStyles) {
    const styles = Object.entries(p.attackStyles).sort(
      (a, b) => b[1] - a[1] || a[0].localeCompare(b[0]),
    );
    const total = styles.reduce((sum, [, n]) => sum + n, 0);
    if (total) {
      const [title, n] = styles[0];
      add(
        "Community  /  Offensive personalities",
        title,
        n + " of " + total + " attackers",
        (styles[1]?.[1] === n
          ? "Joint most common style. "
          : "Most common style. ") +
          "One flag, " +
          styles.length +
          " ways to make the defense miserable.",
        styles
          .slice(1)
          .map(([label, count]) => label.replace(/^The /, "") + " " + count)
          .join(" · ") +
          " • " +
          t.minimum +
          " attacking rounds minimum.",
      );
    }
    const o = p.offense;
    if (o.rounds)
      add(
        "Community  /  On offense",
        fmt(o.flag_captures || 0) + " caps",
        fmt(o.initial_touches || 0) + " opening touches",
        fmt(o.enemy_damage || 0) +
          " enemy damage across " +
          fmt(o.rounds) +
          " attacking player-rounds.",
        "Only rounds with known sides count here. The full match totals include both sides.",
      );
  }
  if (s.statRows) {
    add(
      "Frag report",
      num("kills"),
      "kills • " + num("deaths") + " deaths",
      (s.deaths ? "K/D " + fmt(s.kills / s.deaths) + ". " : "") +
        num("conced_kills") +
        " kills while conced. " +
        num("sentry_kills") +
        " sentries dismantled.",
      p.weapons
        ? "Most kills with " +
            p.weapons[0] +
            " • " +
            fmt(p.weapons[1]) +
            ". " +
            num("suicides") +
            " self-inflicted deaths."
        : "",
    );
    add(
      "Damage report",
      num("enemy_damage"),
      "damage to the other team.",
      num("team_damage") +
        " to teammates. " +
        num("team_kills") +
        " team kills. The uniforms really are different colors.",
      num("damage_taken") +
        " damage taken." +
        (r.friendly ? " Friendly fire magnet • " + pair("friendly") + "." : ""),
    );
    add(
      "Frequent flyer",
      num("conc_jumps"),
      "conc jumps",
      "Gravity filed a complaint. " +
        num("flag_captures") +
        " caps, " +
        num("flag_touches") +
        " touches and " +
        num("initial_touches") +
        " opening touches.",
      fmt(s.flag_time_seconds / 60) +
        " minutes holding the flag. " +
        num("carrierKills") +
        " enemy carriers stopped.",
    );
    add(
      "Map memories",
      r.mapsflag_captures?.[0] || r.mapsgames[0],
      (r.mapsflag_captures?.[1] || 0) + " captures here",
      "Most deaths • " +
        pair("mapsdeaths") +
        ". Most MVPs • " +
        pair("mapsMVP") +
        ".",
    );
  }
  if (!s.statRows && !community)
    add(
      "Missing tape",
      "Roster only",
      "No verified linked combat totals",
      "We can tell who queued with you. Your grenade history remains classified.",
    );
  if (p.replay) {
    add(
      "Partial tracking  /  since " + t.first.pickup_flag_carry_players,
      num("carry_count"),
      "recorded flag carries",
      num("distance") +
        " map units traveled. " +
        num("flagDeaths") +
        " logged flag deaths" +
        (t.first.pickup_flag_deaths
          ? " since " + t.first.pickup_flag_deaths
          : " (coverage unavailable)") +
        ".",
      "Longest total distance in one round • " +
        record("carry distance") +
        ". Replay availability varies.",
      '<p><a target="_blank" rel="noopener" href="round-playback.html?match=' +
        encodeURIComponent(p.replay[0]) +
        "&round=" +
        Number(p.replay[1]) +
        '">Try the round replay ↗</a></p>',
    );
  }
  if (elo.length) {
    const values = [elo[0][1], ...elo.map((row) => row[2])];
    const low = Math.min(...values),
      high = Math.max(...values);
    let floor = values[0],
      bounce = 0;
    const line = values
      .map((v, i) => {
        floor = Math.min(v, floor);
        bounce = Math.max(bounce, v - floor);
        return (
          (i ? "L" : "M") +
          ((i * 588) / (values.length - 1) + 6) +
          " " +
          (144 - (135 * (v - low)) / (high - low || 1))
        );
      })
      .join(" ");
    add(
      "Rating history  /  " + elo.length + " games",
      values[0] + " → " + values.at(-1),
      "ELO • low " + low + " / peak " + high,
      "Biggest recovery from a low • " + bounce + " points.",
      "Best month • " +
        bestEntry(p.monthlyElo).join(" / ") +
        ". Worst • " +
        bestEntry(p.monthlyElo, true).join(" / ") +
        ".",
      '<svg class="chart" viewBox="0 0 600 155" aria-label="ELO by match"><path d="' +
        line +
        '" pathLength="1" stroke="var(--accent)" stroke-width="4" fill="none"/></svg><p>High swing ' +
        esc(record("gain")) +
        " · Low swing " +
        esc(record("drop")) +
        "</p>",
    );
  }
  if (r.withTeamgames) {
    add(
      "Ride or die",
      r.withTeamgames[0],
      r.withTeamgames[1] + " times on your team.",
      "You queued alongside " +
        s.teammates +
        " different teammates. Most wins together • " +
        pair("withTeamwins") +
        ".",
      [
        r.withTeamrate
          ? "Dream team • " +
            pair("withTeamrate") +
            "% wins (" +
            r.withTeamrate[2] +
            " games)"
          : "",
        r.withTeamelo ? "Best shared ELO haul • " + pair("withTeamelo") : "",
        "Most losses against • " + pair("againstlosses"),
      ]
        .filter(Boolean)
        .join(". "),
    );
  }
  if (r.killers)
    add(
      "Arch nemesis",
      r.killers[0],
      fmt(r.killers[1]) + " kills on you.",
      "You returned the favor " +
        fmt(r.killers[2]) +
        " times." +
        (r.deniers ? " Biggest flag denier • " + pair("deniers") + "." : ""),
    );
  if (r.victims)
    add(
      "Favorite victim",
      r.victims[0],
      fmt(r.victims[1]) + " kills on them.",
      r.killers?.[0] === r.victims[0]
        ? "Yes, the same person. At this point it’s a standing appointment."
        : "You two should probably exchange holiday cards.",
      "Biggest rivalry • " +
        pair("rivalry") +
        " combined kills." +
        (r.edge ? " Largest edge • " + pair("edge") + " kills." : ""),
    );
  if (p.leaders) {
    const l = p.leaders;
    for (const [k, label, unit] of [
      ["duo", "The regulars", "games together"],
      ["rivalry", "Unfinished business", "kills traded"],
      ["games", "The Ironman", "pickups"],
      ["flag_captures", "Flag goblin", "caps"],
      ["MVP", "Most decorated", "MVP games"],
      ["winsStreak", "Unstoppable", "straight wins"],
    ]) {
      if (l[k]?.[1])
        add(
          label,
          l[k][0],
          fmt(l[k][1]) + " " + unit,
          k === "games"
            ? "That’s " +
                fmt((100 * l[k][1]) / s.games) +
                "% of every pickup. Do you live here?"
            : "Somebody save that scoreboard.",
        );
    }
  }
  if (b.kills)
    add(
      "Personal best  /  single player",
      record("kills"),
      "kills in a match",
      "Damage • " +
        record("enemy_damage") +
        ". Deaths • " +
        record("deaths") +
        ".",
      "Caps • " +
        record("flag_captures") +
        ". Touches • " +
        record("flag_touches") +
        "." +
        (b["kill run"]
          ? " Longest logged kill run • " + record("kill run") + "."
          : ""),
      "<p>" + jump("kills") + "</p>",
    );
  if (b["ten seconds"])
    add(
      "Ten seconds of chaos",
      b["ten seconds"][0] + " kills",
      b["ten seconds"][3],
      "Busiest ten-second stretch in the kill log. Somebody check the respawn timer.",
      (b["early cap"]
        ? "Earliest logged cap • " +
          record("early cap") +
          " (seconds into the round, partial events). "
        : "") +
        (b["round kills"]
          ? "Best single round • " + record("round kills") + " kills."
          : ""),
      "<p>" + jump("ten seconds") + "</p>",
    );
  if (b.blowout)
    add(
      "Scoreboard",
      record("blowout"),
      "largest winning margin",
      "Closest win • " +
        record("closest win") +
        ". Highest winning score • " +
        record("winning score") +
        ".",
      (b.upset
        ? "Biggest upset by team ELO gap • " + record("upset") + ". "
        : "") +
        "Highest combined score • " +
        record("highest total score") +
        ".",
      "<p>" + jump(b.upset ? "upset" : "blowout") + "</p>",
    );
  if (s.MVP)
    add(
      "The trophy room",
      num("MVP"),
      "MVP games",
      "Best day • " + p.mvpDays[1] + " on " + p.mvpDays[0] + ".",
      "Website awards count once per game." +
        (t.first.matchMVP
          ? " " +
            num("matchMVP") +
            " NoName awards recorded since " +
            t.first.matchMVP +
            "."
          : ""),
    );
  if (p.percentiles) {
    const [k, v] = bestEntry(p.percentiles);
    add(
      "Community standings  /  " + under,
      fmt(v) + "%",
      "of the field behind you in " + k.replaceAll("_", " "),
      Object.entries(p.percentiles)
        .map(([key, n]) => key.replaceAll("_", " ") + " " + n + "%")
        .join(" · "),
      "Strictly lower totals among " +
        t.pool +
        " qualifiers for games, " +
        t.linkedPool +
        " with linked stats for other categories.",
    );
  }
  if (!community)
    add(
      "Your player personality",
      p.title,
      "The server has spoken.",
      {
        "The Guest Star":
          "A short run. Just enough time to make someone check the scoreboard.",
        "The Specialist":
          "On defense, you kept picking " + bestEntry(classes)?.[0] + ".",
        "The Ironman":
          num("games") +
          " games. At this point you’re part of the map geometry.",
        "The Social Butterfly":
          num("teammates") + " teammates. You could start your own league.",
        "The Flag Goblin":
          num("flag_captures") +
          " captures. Please return the flags before January.",
        "The Night Owl":
          "Peak hour • " + p.hours[0] + ":00. The sun is strictly optional.",
        "The Demolition Crew":
          num("sentry_kills") +
          " sentries down. Somewhere an Engineer is quietly putting the wrench away.",
      }[p.title],
    );
  add(
    "Behind the numbers",
    "The fine print",
    period,
    "Latest recorded game • " +
      t.lastMatch +
      ". " +
      t.coverage.match_player_stats +
      " of " +
      t.games +
      " pickups with player stats. " +
      t.coverage.events +
      " with event logs. Rivalries use identified roster pairs.",
    community
      ? "Community totals include all recorded player rows."
      : s.games +
          " roster appearances. " +
          (s.linkedMatches || 0) +
          " linked stat matches, including possible substitutions. Shared Steam links excluded. Missing stats aren’t estimates.",
  );
  add(
    "NN  //  TFC",
    p.name,
    "That’s a wrap.",
    "Save your card. Tag your rival. See you in the next pickup.",
  );
  return { slides, period };
}
