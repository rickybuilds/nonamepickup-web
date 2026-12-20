export function fortress(i, headline, award) {
  const icon = award
    ? 4
    : (new Map([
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
      ]).get(headline) ?? i % 4);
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
    '<path d="M-50-40H-92Q-86 18-38 19M50-40H92Q86 18 38 19" fill="none"/><path d="M-59-68H59Q59 12 11 28V55H42V76H-42V55H-11V28Q-59 12-59-68Z" fill="#ffda68"/><path d="M-43-53H43" stroke="#fff3d7"/><path d="M-16-2L-4-34M4-2L16-34"/>',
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

// These are reporting-zone calendar dates. Never shift them to browser time.
const date = (value) =>
  value?.replace(/^(\d{4})-(\d{2})-(\d{2})$/, "$2/$3/$1") ?? "unknown";
const fmt = (n) =>
  n == null
    ? "—"
    : Number(n).toLocaleString("en-US", { maximumFractionDigits: 1 });
const count = (value, unit, plural = unit + "s") => {
  const number = fmt(value ?? 0);
  return number + " " + (number === "1" ? unit : plural);
};
const duration = (seconds) =>
  seconds < 60
    ? count(seconds, "second")
    : seconds < 3600
      ? count(seconds / 60, "minute")
      : count(seconds / 3600, "hour");
const esc = (value) =>
  String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
export function story(p, community, weaponNames = {}) {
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
  const tally = (key, unit, plural) => count(s[key], unit, plural);
  const pair = (k) => (r[k] ? r[k][0] + " · " + fmt(r[k][1]) : "—");
  const holder = (k) => community && b[k]?.[4]?.player;
  const record = (k) =>
    b[k]
      ? (holder(k) ? holder(k) + " · " : "") + fmt(b[k][0]) + " on " + b[k][3]
      : "—";
  const timestamp = (sec) =>
    Math.floor(sec / 60) + ":" + String(Math.floor(sec % 60)).padStart(2, "0");
  const report = (k, info = b[k]?.[4]) => {
    if (!info) return "";
    return [
      info.round && "Round " + info.round,
      info.end != null &&
        (info.start != null ? timestamp(info.start) + "–" : "") +
          timestamp(info.end),
      info.class && displayClass(info.class),
    ]
      .filter(Boolean)
      .join(" · ");
  };
  const jump = (k) =>
    b[k] ? link(b[k][1], "Open " + b[k][3] + " • " + date(b[k][2])) : "";
  const under = t.minimum + " games minimum";
  const partial =
    t.partial ??
    (t.start !== t.year + "-01-01" || t.until !== t.year + 1 + "-01-01");
  const zone = t.zone === "America/New_York" ? "ET" : t.zone;
  const timeZone = zone === "ET" ? "Eastern Time" : zone;
  const statRows = (items) =>
    '<dl class="stats">' + items.filter(Boolean).map(([label, value, context]) =>
      "<div><dt>" + esc(label) + "</dt><dd>" +
      (context ? "<span>" + esc(context) + "</span>" : "") +
      "<strong>" + esc(value) + "</strong></dd></div>",
    ).join("") + "</dl>";
  const clock = (h, m = "00") =>
    (Number(h) % 12 || 12) + ":" + m + (Number(h) >= 12 ? " PM" : " AM");
  const through = t.through
    ? date(t.through.slice(0, 10)) +
      " " +
      clock(t.through.slice(11, 13), t.through.slice(14, 16))
    : date(t.lastMatch);
  const period =
    (partial ? "Partial • " : "") +
    date(t.start) +
    " – " +
    through +
    " " +
    zone;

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
      ? "pickups played by " + tally("players", "player")
      : s.games === 1
        ? "rostered pickup"
        : "rostered pickups",
    community
      ? num("red") +
          " red wins. " +
          num("blue") +
          " blue wins. " +
          num("ties") +
          " ties."
      : tally("wins", "win") +
          ", " + tally("losses", "loss", "losses") +
          " and " + tally("ties", "tie") + "." +
          (s.games >= t.minimum
            ? " Win rate including ties • " + fmt((100 * (s.wins || 0)) / s.games) + "%."
            : ""),
    (s.seconds ? duration(s.seconds) + (community ? " of combined player time. " : " of logged play. ") : "") +
      "First up on " +
      date(p.first[0]) +
      ". Last seen " +
      date(p.last[0]) +
      ".",
    "<p>" +
      link(p.first[1], "First game") +
      " · " +
      link(p.last[1], "Last game") +
      "</p>",
  );
  if (s.games > 1)
    add(
      "Queue history",
      count(p.days[1], "game"),
      date(p.days[0]),
      p.days[1] > 1
        ? "The busiest day of the year. The phrase “one more” was doing a lot of work."
        : "One pickup at a time. You actually meant it.",
      "",
      statRows([
        ["Busiest month", count(p.months[1], "game"), p.months[0]],
        ["Busiest weekday", p.weekdays[0]],
        ["Peak start time", clock(p.hours[0]) + " " + zone],
        ["Longest streak", count(s.consecutive, "day")],
      ]),
    );
  if (!community && s.games > 1)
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
  if (!community && b.drought?.[0] >= 3)
    add(
      "The streak breaker",
      b.drought[0] + " losses",
      "Then you won on " + b.drought[3] + ".",
      "You kept hitting ready. On " +
        date(b.drought[2]) +
        ", the scoreboard finally apologized.",
      "",
      "<p>" + jump("drought") + "</p>",
    );
  if (!community && s.narrowLosses >= 2)
    add(
      "So close it hurts",
      num("narrowLosses"),
      "losses by 10 points or fewer",
      "Closest call • " +
        b.heartbreak[0] +
        " points on " +
        b.heartbreak[3] +
        ". Somewhere in the demo, one grenade is still bouncing.",
      "",
      "<p>" + jump("heartbreak") + "</p>",
    );
  if (!community && s.afterHours >= 5)
    add(
      "The night shift",
      num("afterHours"),
      "late-night pickups",
      "You said you’d leave after this one. The clock would like a word.",
      "",
      statRows([
        [timeZone, "Midnight – 5 AM"],
        ["Share of your pickups", fmt(100 * s.afterHours / s.games) + "%"],
      ]),
    );
  const compareMaps = r.mapsrate && r.mapsrate[0] !== r.mapsworst?.[0];
  const mapStat = (key, label, suffix = "") =>
    r[key] && [label, fmt(r[key][1]) + suffix, r[key][0]];
  add(
    "Home turf",
    r.mapsgames[0],
    r.mapsgames[1] +
      (r.mapsgames[1] === 1 ? " pickup here." : " pickups here."),
    compareMaps ? "Win rates include maps with " + t.minimum + "+ pickups." :
      s.games === 1 ? "Your first stop of the year." : "By now the walls probably recognize you.",
    "",
    statRows([
      compareMaps && mapStat("mapsrate", "Best win rate", "%"),
      compareMaps && mapStat("mapsworst", "Toughest map", "%"),
      community && mapStat("mapsflag_captures", "Most captures"),
      community && mapStat("mapsdeaths", "Most deaths"),
      mapStat("mapselo", "Best net ELO"),
      mapStat("mapFriends", "Most teammates"),
      r.improved?.[1] > 0 && mapStat("improved", "Win rate gain since July", " points"),
    ]),
  );
  const displayClass = (key) =>
    key === "hwguy" ? "HWGuy" : key.charAt(0).toUpperCase() + key.slice(1);
  // The archive includes brief off-class switches on the defending team.
  // Keep the bars, headline and hours on the same four-class denominator.
  const coreDefense = ["soldier", "demoman", "engineer", "hwguy"];
  const defenseTime = coreDefense
    .map((key) => [key, classes?.[key] || 0])
    .filter(([, seconds]) => seconds > 0)
    .sort((a, b) => b[1] - a[1]);
  const defenseSeconds = defenseTime.reduce((sum, [, n]) => sum + n, 0);
  if (defenseSeconds) {
    const [main, sec] = defenseTime[0];
    const share = (n) => {
      const percent = (100 * n) / defenseSeconds;
      return percent > 0 && percent < 0.1 ? "<0.1%" : fmt(percent) + "%";
    };
    const bars = defenseTime
      .map(
        ([c, n]) =>
          '<div class="bar"><span>' +
          esc(displayClass(c)) +
          '</span><b style="width:' +
          (100 * n) / defenseSeconds +
          '%"></b>' +
          "<span>" + esc(share(n)) + "</span></div>",
      )
      .join("");
    add(
      "Time on defense  /  " + duration(defenseSeconds),
      main,
      share(sec) + " of core defense time",
      duration(sec) +
        " on " +
        displayClass(main) +
        ". " +
        ({
          soldier: "The floor took most of the splash damage.",
          engineer: "That sentry had a longer shift than the night crew.",
          demoman:
            "You left a little something by the flag. Several little somethings.",
          hwguy: "Nobody got through without a very loud conversation.",
        }[main] || "The flag room remembers."),
      community && Object.keys(p.classKills || {}).length
        ? (() => {
            const [role, kills] = bestEntry(p.classKills);
            return "Most enemy kills on defense • " + displayClass(role) + " • " + fmt(kills);
          })()
        : "",
      bars,
    );
  }
  if (!community && s.defenseRounds && Object.keys(p.classKills || {}).length) {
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
        count(o.flag_captures, "flag") + " delivered",
        count(value, "capture") +
          " per attacking round. The flag stand has started asking for a deposit.",
      ],
      openers: [
        count(o.initial_touches, "opening touch", "opening touches"),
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
        count(o.flag_captures, "capture") + " from " +
          count(o.flag_touches, "touch", "touches") + ". No signature required.",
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
        tally("games", "rostered pickup"),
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
              count(o.rounds, "attacking round") + " logged."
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
      const meanings = {
        "Wrecking Ball": "Enemy damage / round",
        Kamikaze: "Enemy-caused deaths / cap",
        "Door Opener": "First touches / round",
        "Delivery Driver": "Caps per flag touch",
        "Flag Goblin": "Caps per round",
        "Speed Demon": "% of time as Scout",
        Infiltrator: "% of time as Spy",
      };
      add(
        "Attack styles  /  " + t.minimum + "+ attacking rounds",
        title,
        n + " of " + total + " attackers",
        "Players by highest-ranked stat among attackers.",
        "",
        '<dl class="styles">' + styles.map(([label, players]) => {
          const name = label.replace(/^The /, "");
          return "<div><dt><b>" + fmt(players) + "</b> " + esc(name) +
            "</dt><dd>" + esc(meanings[name] || "Other style") + "</dd></div>";
        }).join("") + "</dl>",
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
  if (community && s.statRows) {
    add(
      "Combat report",
      tally("kills", "kill"),
      num("enemy_damage") + " enemy damage",
      "",
      "",
      statRows([
        ["Sentries destroyed", num("sentry_kills")],
        ["Flag carriers stopped", num("carrierKills")],
        ["Team kills", num("team_kills")],
        ["Conc jumps", num("conc_jumps")],
        ["Time carrying the flag", duration(s.flag_time_seconds || 0)],
      ]),
    );
  } else if (s.statRows) {
    add(
      "Frag report",
      num("kills"),
      (s.kills === 1 ? "kill" : "kills") + " • " + tally("deaths", "death"),
      "",
      "",
      statRows([
        s.deaths && ["Kill/death ratio", (s.kills / s.deaths).toFixed(2)],
        ["Kills while concussed", num("conced_kills")],
        ["Sentries destroyed", num("sentry_kills")],
        p.weapons && ["Top weapon", count(p.weapons[1], "kill"), p.weapons[0]],
        ["Self-inflicted deaths", num("suicides")],
      ]),
    );
    add(
      "Damage report",
      num("enemy_damage"),
      "damage to the other team",
      s.team_kills ? "The uniforms really are different colors." : "Excellent color recognition.",
      "",
      statRows([
        ["Damage taken", num("damage_taken")],
        ["Damage to teammates", num("team_damage")],
        ["Team kills", num("team_kills")],
        r.friendly && ["Most team kills against", count(r.friendly[1], "kill"), r.friendly[0]],
      ]),
    );
    add(
      "Frequent flyer",
      num("conc_jumps"),
      s.conc_jumps === 1 ? "conc jump" : "conc jumps",
      "Gravity filed a complaint.",
      "",
      statRows([
        ["Captures", num("flag_captures")],
        ["Flag touches", num("flag_touches")],
        ["Opening touches", num("initial_touches")],
        ["Time carrying the flag", duration(s.flag_time_seconds || 0)],
        ["Flag carriers stopped", num("carrierKills")],
      ]),
    );
    add(
      "Map memories",
      r.mapsflag_captures?.[0] || r.mapsgames[0],
      count(r.mapsflag_captures?.[1], "capture") + " here",
      "",
      "",
      statRows([
        mapStat("mapsdeaths", "Most deaths"),
        mapStat("mapsMVP", "Most MVPs"),
      ]),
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
      "Partial tracking  /  since " + date(t.first.pickup_flag_carry_players),
      num("carry_count"),
      "recorded flag carries",
      num("distance") +
        " map units traveled. " +
        (s.flagDeaths >= 10 && !community
          ? num("flagDeaths") +
            " times you died with the flag. Throwing it is free. Tracking"
          : num("flagDeaths") + " logged flag deaths") +
        (t.first.pickup_flag_deaths
          ? " since " + date(t.first.pickup_flag_deaths)
          : " (coverage unavailable)") +
        ".",
      "Longest distance in one logged player session • " +
        record("carry distance") +
        (report("carry distance") ? " · " + report("carry distance") : "") +
        ". Replay availability varies.",
      '<p><a target="_blank" rel="noopener" href="round-playback.html?match=' +
        encodeURIComponent(p.replay[0]) +
        "&round=" +
        Number(p.replay[1]) +
        '">Try the round replay ↗</a></p>',
    );
  }
  if (elo.length) {
    // Adjustments between games can set a new low or peak before the next result.
    const values = elo.flatMap(([, before, after], i) =>
      i && before === elo[i - 1][2] ? [after] : [before, after],
    );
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
      "Rating history  /  " + count(elo.length, "rated game"),
      values[0] + " → " + values.at(-1),
      "ELO • low " + low + " / peak " + high,
      "Largest rise from an earlier low • " + count(bounce, "point") + ".",
      Object.keys(p.monthlyElo).length === 1
        ? "Only rated month • " + bestEntry(p.monthlyElo).join(" / ")
        : "Best month • " +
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
      count(r.withTeamgames[1], "game") + " together.",
      "You queued alongside " +
        s.teammates +
        " different teammates." +
        (r.withTeamwins
          ? " Most wins together • " + pair("withTeamwins") + "."
          : ""),
      [
        r.withTeamrate
          ? "Dream team • " +
            pair("withTeamrate") +
            "% wins (" +
            r.withTeamrate[2] +
            " games)"
          : "",
        r.withTeamelo ? "Your best net Elo with a teammate • " + pair("withTeamelo") : "",
        r.againstlosses ? "Most losses against • " + pair("againstlosses") : "",
      ]
        .filter(Boolean)
        .join(". "),
    );
  }
  if (r.friendly?.[1] >= 3)
    add(
      "Check your fire",
      r.friendly[0],
      fmt(r.friendly[1]) + " times you killed this teammate",
      "They trusted you to watch their back. Technically, you did.",
      "Partial coverage • only games with identified team-kill events count here.",
    );
  if (r.killers)
    add(
      "Arch nemesis",
      r.killers[0],
      count(r.killers[1], "kill") + " against you.",
      "You returned the favor " +
        count(r.killers[2], "time") + "." +
        (r.deniers ? " Biggest flag denier • " + pair("deniers") + "." : ""),
    );
  if (r.victims)
    add(
      "Favorite victim",
      r.victims[0],
      count(r.victims[1], "kill") + " against them.",
      r.killers?.[0] === r.victims[0]
        ? "Yes, the same person. At this point it’s a standing appointment."
        : "You two should probably exchange holiday cards.",
      "Biggest rivalry • " +
        pair("rivalry") +
        " combined kills." +
        (r.edge ? " Largest edge • " + pair("edge") + (r.edge[1] === 1 ? " kill." : " kills.") : ""),
    );
  if (community && p.leaders) {
    const groups = [
      ["Regulars", [
        ["games", "The Ironman", "pickups"],
        ["afterHours", "The Night Shift", "starts from midnight to 5 AM " + timeZone],
        ["duo", "The Package Deal", "games together"],
      ]],
      ["Flag runners", [
        ["flag_captures", "The Flag Goblin", "total caps"],
        ["carrierKills", "Return to Sender", "enemy carriers stopped"],
        ["conc_jumps", "Frequent Flyer", "conc jumps"],
      ]],
      ["Mayhem", [
        ["rivalry", "Unfinished Business", "combined kills"],
        ["sentry_kills", "Warranty Void", "sentries destroyed"],
        ["team_kills", "Friendly Fire Specialist", "team kills"],
        ["kills", "The Respawn Coordinator", "kills"],
      ]],
      ["Final whistle", [
        ["narrowLosses", "The Heartbreak Kid", "losses by 10 points or fewer"],
        ["winsStreak", "Unstoppable", "straight wins"],
        ["MVP", "Most Decorated", "website MVP games"],
      ]],
    ];
    for (const [heading, entries] of groups) {
      const awards = entries.filter(([key]) => p.leaders[key]?.[1]);
      if (!awards.length) continue;
      const rows = awards.map(([key, title, unit]) => {
        const rate = p.leaders[key + "Rate"];
        const [winner, total, tied] = rate || p.leaders[key];
        const roster = key === "afterHours" || key === "narrowLosses";
        const result = !rate
          ? fmt(total) + " " + unit
          : roster
            ? fmt(total * 100) + "% of pickups " + (key === "afterHours"
              ? "started from midnight to 5 AM " + timeZone
              : "lost by 10 points or fewer")
            : total.toFixed(2) + " " + unit + " per tracked game";
        return "<div><dt>" + esc(title) + (tied > 1 ? " · Shared" : "") +
          "</dt><dd><strong>" + esc(winner) + "</strong> · " + esc(result) + "</dd></div>";
      });
      const rated = awards.find(([key]) => p.leaders[key + "Rate"]);
      const minimum = rated
        ? (["afterHours", "narrowLosses"].includes(rated[0]) ? "Percentages require " : "Averages require ") +
          p.awardMinimum + (["afterHours", "narrowLosses"].includes(rated[0]) ? "+ pickups." : "+ tracked games.")
        : "";
      add(
        "NoName Awards  /  " + t.year,
        heading,
        "",
        "",
        "",
        '<dl class="honors">' + rows.join("") + "</dl>" +
          (minimum ? "<p>" + esc(minimum) + "</p>" : ""),
      );
    }
  }
  if (b.kills) {
    const records = [
      ["enemy_damage", "Damage"],
      ["deaths", "Deaths"],
      ["flag_captures", "Caps"],
      ["flag_touches", "Touches"],
    ];
    add(
      community
        ? "Server record  /  single player"
        : "Personal best  /  single player",
      count(b.kills[0], "kill"),
      [holder("kills"), b.kills[3]].filter(Boolean).join(" · "),
      "Full match • Round 1 and Round 2 combined.",
      "",
      "<p>" +
        jump("kills") +
        "</p>" +
        records
          .filter(([k]) => b[k])
          .map(
            ([k, label]) =>
              "<p>" + esc(label) + " • " + link(b[k][1], record(k)) + "</p>",
          )
          .join(""),
    );
  }
  if (b["ten seconds"]) {
    const k = "ten seconds",
      burst = b[k][4];
    const weapons = (info) =>
      Object.entries(info?.weapons || {})
        .map(
          ([weapon, n]) =>
            (Object.hasOwn(weaponNames, weapon)
              ? weaponNames[weapon]
              : weapon.replaceAll("-", " ")) +
            " × " +
            n,
        )
        .join(" · ");
    const ties = community ? p.burstTies || [] : [];
    add(
      "Ten seconds of chaos" + (ties.length ? "  /  Shared record" : ""),
      fmt(b[k][0]) + (b[k][0] === 1 ? " kill" : " kills"),
      [holder(k), b[k][3]].filter(Boolean).join(" · "),
      report(k) || "Busiest ten-second stretch in the kill log.",
      weapons(burst),
      "<p>" + jump(k) + "</p>",
    );
    if (ties.length)
      add(
        "Ten seconds of chaos  /  Co-holders",
        fmt(ties.length + 1) + " players",
        fmt(b[k][0]) + " kills apiece",
        holder(k) + " set the record first. Expand a round for weapons.",
        "",
        ties
          .map(
            (play) =>
              "<p>" +
              link(
                play.match,
                play.player + " · " + play.map + " · " + date(play.day),
              ) +
              "</p><details><summary>" + esc(report(k, play)) +
              "</summary>" + esc(weapons(play)) + "</details>",
          )
          .join(""),
      );
  }
  if (b["kill run"] || b["round kills"] || b["early cap"]) {
    const plays = [
      ["kill run", "Longest kill streak in fully identified rounds"],
      ["round kills", "Kills in one round"],
      ["early cap", "Earliest cap (partial logs)"],
    ].filter(([key]) => b[key]);
    const [[key, label], ...others] = plays;
    add(
      "Highlight reel",
      holder(key) || b[key][3],
      label + " • " + fmt(b[key][0]) + (key === "early cap" ? " seconds" : ""),
      [holder(key) && b[key][3], report(key)].filter(Boolean).join(" · "),
      "",
      "<p>" +
        jump(key) +
        "</p>" +
        others
          .map(
            ([k, title]) =>
              "<p>" +
              esc(title) +
              " • " +
              link(
                b[k][1],
                [
                  holder(k),
                  fmt(b[k][0]) + (k === "early cap" ? "s" : ""),
                  b[k][3],
                  report(k),
                ]
                  .filter(Boolean)
                  .join(" · "),
              ) +
              "</p>",
          )
          .join(""),
    );
  }
  if (b.blowout)
    add(
      "Scoreboard  /  Matches over 28 minutes",
      record("blowout"),
      "largest winning margin",
      "",
      "",
      "<p>" + jump("blowout") + "</p>" +
        [
          ["closest win", "Closest win"],
          ["winning score", "Highest winning score"],
          ["upset", "Biggest upset by team ELO gap"],
          ["highest total score", "Highest combined score"],
        ]
          .filter(([key]) => b[key])
          .map(([key, label]) =>
            "<p>" + label + " • " + link(b[key][1], record(key)) + "</p>",
          )
          .join(""),
    );
  if (!community && (s.MVP || s.matchMVP))
    add(
      "The trophy room",
      num("MVP"),
      s.MVP === 1 ? "website MVP game" : "website MVP games",
      p.mvpDays
        ? "Best day • " + fmt(p.mvpDays[1]) + " on " + date(p.mvpDays[0]) + "."
        : "Your NoName MVP awards are tracked separately.",
      "Website awards count once per game." +
        (t.first.matchMVP
          ? " " +
            tally("matchMVP", "NoName MVP award") +
            " recorded since " +
            date(t.first.matchMVP) +
            "."
          : ""),
    );
  if (p.percentiles) {
    const [k, v] = bestEntry(p.percentiles);
    add(
      "Community standings  /  " + under,
      fmt(v) + "%",
      "of qualifying players ranked below you in " + k.replaceAll("_", " "),
      Object.entries(p.percentiles)
        .map(([key, n]) => key.replaceAll("_", " ") + " " + n + "%")
        .join(" · "),
      "Ties don’t count as lower. We compared " +
        t.pool +
        " players for games and " +
        t.linkedPool +
        " with linked stats for the other categories.",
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
          "Peak hour • " +
          clock(p.hours[0]) +
          " " +
          zone +
          ". The sun is strictly optional.",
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
      date(t.lastMatch) +
      ". " +
      fmt(t.coverage.match_player_stats || 0) +
      " of " +
      fmt(t.games) +
      " pickups with player stats. " +
      fmt(t.coverage.events || 0) +
      " with event logs. Rivalries use identified roster pairs. Team-kill logs cover only part of the year.",
    community
      ? "Community totals include all recorded player rows."
      : tally("games", "roster appearance") + ". " +
          tally("linkedMatches", "linked match", "linked matches") + ", including possible substitutions. Shared Steam links excluded. Missing stats aren’t estimates.",
  );
  const defense = bestEntry(classes)?.[0];
  const signature = p.percentiles && bestEntry(p.percentiles);
  add(
    "NN  //  " + t.year + "  //  That’s a wrap",
    p.name,
    community ? num("games") + " pickups together" : p.title,
    community
      ? num("players") + " players. Two flags. Same time tomorrow?"
      : [
          p.attack?.title && "Offense • " + p.attack.title,
          defense && "Defense • " + displayClass(defense),
          signature &&
            signature[1] > 0 &&
            "Ahead of " +
              fmt(signature[1]) +
              "% in " +
              signature[0].replaceAll("_", " "),
          r.rivalry && "Rival • " + r.rivalry[0],
        ]
          .filter(Boolean)
          .join("  /  ") || "Your first chapter is on the tape.",
    "Save your card. See you in the next pickup.",
  );
  return { slides, period };
}
