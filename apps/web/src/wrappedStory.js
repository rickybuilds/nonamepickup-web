// A player at the tunnel entrance, looking out across the two bases.
export const personalCover = `<figure aria-hidden="true"><svg viewBox="0 0 700 750">
  <defs>
    <linearGradient id="wrapped-sky" x2="0" y2="1">
      <stop stop-color="#294575"/><stop offset=".62" stop-color="#90565e"/><stop offset="1" stop-color="#ff9e51"/>
    </linearGradient>
    <radialGradient id="wrapped-hot">
      <stop stop-color="#ff4520" stop-opacity=".7"/>
      <stop offset="1" stop-color="#ff4520" stop-opacity="0"/>
    </radialGradient>
    <g id="wrapped-tower">
      <path fill="#151628" d="M30 400L58 152H82L98 400Z"/>
      <path fill="#ffedb5" opacity=".22" d="M60 145L475 433L211 376Z"/>
      <g transform="translate(41 121) rotate(16)">
        <rect width="93" height="50" fill="#181825"/>
        <path stroke="#fff5cc" stroke-width="14" stroke-dasharray="15 5" d="M9 14h76M9 35h76"/>
      </g>
    </g>
  </defs>
  <g id="wrapped-horizon">
    <path fill="url(#wrapped-sky)" d="M0 0h700v720H0z"/>
    <circle cx="350" cy="390" r="222" fill="#ff9e51"/>
    <path fill="#ffcd79" d="M137 326a222 222 0 0 1 426 0z"/>
    <path stroke="#b55848" stroke-width="8" d="M111 362h480m-480 24h480m-480 26h480m-480 28h480m-480 32h480"/>
    <use href="#wrapped-tower"/>
    <use href="#wrapped-tower" transform="translate(700 0) scale(-1 1)"/>
    <path fill="#363551" d="M0 390l99-40 84 66 55-32 135 53 104-68 60 29 83-69 80 49v310H0z"/>
    <path stroke="#fff3d7" stroke-width="5" d="M156 424V246m384 178V246"/>
    <g class="flag" stroke="#101320" stroke-width="5">
      <path fill="#ff5845" d="M154 253l-97 12 22 25-25 32 100-14z"/>
      <path fill="#559aff" d="M543 253l97 12-22 25 25 32-100-14z"/>
    </g>
    <path fill="#151729" d="M0 399h179v41h50v250H0zm700 0H521v41h-50v250h229z"/>
    <path stroke="#ff5845" stroke-width="15" d="M0 417h179"/>
    <path stroke="#559aff" stroke-width="15" d="M521 417h179"/>
    <path stroke="#ffcf73" stroke-dasharray="25 14" stroke-width="11" d="M68 450h110m345 0h110"/>
  </g>
  <g stroke="#090e1b" stroke-linejoin="round" stroke-width="9">
    <path fill="#191e31" d="M289 329h122l-6 75 81 46 81 31 56 207H77l56-207 81-31 81-46z"/>
    <path fill="#353b50" d="M257 315l12-57 37-34h88l37 34 12 57-10 49-54 14h-58l-54-14z"/>
    <path fill="#171c2c" d="M258 307l92 9 92-9 8 28-100 11-100-11z"/>
    <path fill="#30364b" d="M229 447l27-48 94 13 94-13 27 48-27 232H256z"/>
    <path fill="#151a29" d="M223 454l127 22 127-22-21 216H244z"/>
    <path fill="#42465a" d="M239 447l-82 8-44 32-27 82 117 30 50-103zm222 0 82 8 44 32 27 82-117 30-50-103z"/>
  </g>
  <path fill="#ffb566" d="M263 299l11-40 34-30h84l34 30 11 40-23-35-31-21h-66l-31 21zM264 405l86 13 86-13-16 14-70 11-70-11z"/>
  <path fill="#ff6952" d="M95 559l23-69 42-30 74-7-67 23-33 27-13 63z"/>
  <path fill="#68acff" d="M605 559l-23-69-42-30-74-7 67 23 33 27 13 63z"/>
  <path fill="#fff3d7" fill-rule="evenodd" d="M276 518l13-13h43l12 12v39l-40 25v7h40v20h-68v-38l43-27v-18h-19v13h-24zm81 0 13-13h50v20h-39v18h32l12 12v40l-13 13h-42l-13-13zm24 44v26h20v-26z"/>
  <circle cx="64" cy="537" r="220" fill="url(#wrapped-hot)"/>
  <circle cx="644" cy="537" r="220" fill="url(#wrapped-hot)" style="filter:hue-rotate(200deg)"/>
  <g stroke="#ffcb74">${Array.from({ length: 85 }, (_, i) =>
    `<path stroke-width="${1 + i % 4}" d="M${i * 137 % 697} ${160 + i * 73 % 487}l4 -7"/>`
  ).join("")}</g>
</svg></figure>`;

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
export function served(seconds) {
  if (seconds < 60) return seconds + "s";
  const minutes = Math.floor(seconds / 60);
  const hours = Math.floor(minutes / 60);
  return [Math.floor(hours / 24) + "d", hours % 24 + "h", minutes % 60 + "m"]
    .filter(part => !part.startsWith("0")).join(" ");
}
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
const awardGroups = (timeZone) => [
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

function awardResult(key, unit, total, rate, timeZone) {
  if (!rate) return fmt(total) + " " + unit;
  if (key === "afterHours" || key === "narrowLosses")
    return fmt(total * 100) + "% of pickups " + (key === "afterHours"
      ? "started from midnight to 5 AM " + timeZone
      : "lost by 10 points or fewer");
  return total.toFixed(2) + " " + unit + " per tracked game";
}

export function profileAwards({ awards, period }) {
  const zone = period.zone === "America/New_York" ? "Eastern Time" : period.zone;
  return awardGroups(zone).flatMap(([, entries]) => entries.flatMap(([key, title, unit]) => {
    const award = awards?.[key];
    if (!award) return [];
    return [{
      key, title, shared: award.shared, partners: award.partners,
      result: awardResult(key, unit, award.value, award.rate, zone),
    }];
  }));
}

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
  const decided = (s.wins || 0) + (s.losses || 0);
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
    '<dl class="stats">' + items.filter(Boolean).map(([label, value, context, match]) =>
      "<div><dt>" + esc(label) + "</dt><dd>" +
      (context ? "<span>" + esc(context) + "</span>" : "") +
      "<strong>" + (match ? link(match, value) : esc(value)) + "</strong></dd></div>",
    ).join("") + "</dl>";
  const mapTable = (items) => {
    const rows = items.filter(Boolean);
    if (!rows.length) return "";
    return '<table class="breakdown" aria-label="Map records"><tbody>' +
      rows.map(([label, value, map, match, note]) =>
        '<tr><th scope="row">' + esc(label) + "</th><td>" +
        (match ? link(match, map + " ↗") : esc(map)) +
        (note ? "<small>" + esc(note) + "</small>" : "") +
        "</td><td>" + esc(value) + "</td></tr>",
      ).join("") + "</tbody></table>";
  };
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
    "",
    "",
    '<dl class="results">' +
      [[community ? "Red wins" : "Wins", community ? "red" : "wins"],
       [community ? "Blue wins" : "Losses", community ? "blue" : "losses"],
       ["Ties", "ties"]].map(([label, key]) =>
        '<div class="' + key + '"><dt>' + label + "</dt><dd>" + num(key) + "</dd></div>"
      ).join("") + "</dl>" +
      statRows([
        !community && s.games >= t.minimum && decided > 0 &&
          ["Win rate (ties excluded)", fmt(100 * (s.wins || 0) / decided) + "%"],
        s.seconds && [community ? "Combined player time" : "Time played", duration(s.seconds)],
        ["First game", date(p.first[0]) + " ↗", "", p.first[1]],
        ["Last game", date(p.last[0]) + " ↗", "", p.last[1]],
      ]),
  );
  if (s.games > 1)
    add(
      "Queue history",
      count(p.days[1], "game"),
      date(p.days[0]),
      p.days[1] > 1
        ? "The busiest day of the year.\nThe phrase “one more” was doing a lot of work."
        : "One pickup at a time. You actually meant it.",
      "",
      statRows([
        ["Busiest month", count(p.months[1], "game"), p.months[0]],
        ["Busiest weekday", p.weekdays[0]],
        ["Peak start time", clock(p.hours[0]) + " " + zone],
        ["Longest streak", count(s.consecutive, "day")],
      ]),
    );
  if (+t.year === 2026 && s.jailSeconds > 0) {
    add(
      "Time served",
      served(s.jailSeconds),
      community ? "Combined time in Discord jail" : "Your time in Discord jail",
      community ? "Players with at least one rated pickup in 2026." : "You finally stayed on defense.",
      community ? "" : count(s.jailStays, "recorded stay"),
    );
  }
  if (!community && s.games > 1 && s.winsStreak)
    add(
      "Momentum",
      num("winsStreak") + " straight",
      "Longest winning streak",
      "Ties don’t break a streak.",
    );
  if (!community && s.games > 1 && s.lossesStreak) {
    const breaker = p.streakBreaker ?? (p.streakBreaker === undefined &&
      b.drought?.[0] === s.lossesStreak && b.drought[2] >= (p.streakGames?.losses?.at(-1)?.[1] || "")
        ? b.drought : null);
    add(
      breaker ? "The streak breaker" : "Tough stretch",
      tally("lossesStreak", "loss", "losses"),
      breaker ? "Then you won on " + breaker[3] + "." : "Longest losing streak",
      "Ties don’t break a streak.",
      "",
      breaker ? "<p>" + link(breaker[1], "Open " + breaker[3] + " • " + date(breaker[2])) + "</p>" : "",
    );
  }
  if (!community && s.narrowLosses >= 2)
    add(
      "So close it hurts",
      num("narrowLosses"),
      "losses by 10 points or fewer",
      "Closest call • " +
        b.heartbreak[0] +
        " points on " +
        b.heartbreak[3] +
        ".\nSomewhere in the demo, one grenade is still bouncing.",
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
  const rankedStat = (key, label, suffix = "") =>
    r[key] && [label, fmt(r[key][1]) + suffix, r[key][0]];
  add(
    "Home turf",
    r.mapsgames[0],
    r.mapsgames[1] +
      (r.mapsgames[1] === 1 ? " pickup here." : " pickups here."),
    compareMaps ? "Maps with " + t.minimum + "+ pickups. Win rates exclude ties." :
      s.games === 1 ? "Your first stop of the year." : "By now the walls probably recognize you.",
    "",
    mapTable([
      compareMaps && rankedStat("mapsrate", "Best win rate", "%"),
      compareMaps && rankedStat("mapsworst", "Toughest map", "%"),
      community && rankedStat("mapsflag_captures", "Most captures"),
      community && rankedStat("mapsdeaths", "Most deaths"),
      rankedStat("mapselo", "Best net ELO"),
      rankedStat("mapFriends", "Most teammates"),
      r.improved?.[1] > 0 && rankedStat("improved", "Win rate gain since July", " points"),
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
    const bars = '<table class="breakdown defense" aria-label="Core defense time by class"><tbody>' +
      defenseTime.map(([c, n]) =>
        '<tr><th scope="row">' + esc(displayClass(c)) +
        '</th><td><span class="bar"><b style="width:' +
        (100 * n) / defenseSeconds + '%"></b></span></td><td>' +
        esc(share(n)) + "</td></tr>",
      ).join("") + "</tbody></table>";
    add(
      "Time on defense  /  " + duration(defenseSeconds),
      main,
      share(sec) + " of core defense time",
      duration(sec) +
        " on " +
        displayClass(main) +
        ".\n" +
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
      "Most time on defense by map and month",
      "",
      statRows([
        favorite && [r.mapsgames[0], displayClass(favorite[0])],
        month && [p.months[0], displayClass(month[0])],
      ]),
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
          " per attacking round.\nThe flag stand has started asking for a deposit.",
      ],
      openers: [
        count(o.initial_touches, "opening touch", "opening touches"),
        fmt(value) +
          " per attacking round.\nYou got the flag moving. Somebody else got the parade.",
      ],
      damage: [
        stat("enemy_damage") + " damage on offense",
        fmt(value) +
          " per attacking round.\nThe plan was to get past defense. You chose demolition.",
      ],
      conversion: [
        fmt(value * 100) + " caps per 100 touches",
        count(o.flag_captures, "capture") + " from " +
          count(o.flag_touches, "touch", "touches") + ".\nNo signature required.",
      ],
      deaths: [
        fmt(value) + " deaths to defenders per cap",
        "Defenders took you out " +
          stat("deaths_by_enemy") +
          " times. You came back with " +
          stat("flag_captures") +
          " flags.\nRespawn was part of the route.",
      ],
      scout: [
        fmt(value * 100) + "% Scout on offense",
        fmt((o.scout || 0) / 60) +
          " minutes at full sprint.\nThe rest of the team is still catching up.",
      ],
      spy: [
        fmt(value * 100) + "% Spy on offense",
        fmt((o.spy || 0) / 60) +
          " minutes undercover.\nTheir defense is still counting teammates.",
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
        "Only rounds with known sides count here.",
        "",
        statRows([
          ["Enemy damage", fmt(o.enemy_damage || 0)],
          ["Attacking player-rounds", fmt(o.rounds)],
        ]),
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
      mapTable([
        rankedStat("mapsdeaths", "Most deaths"),
        rankedStat("mapsMVP", "Most MVPs"),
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
      "",
      "",
      statRows([
        ["Distance traveled", num("distance") + " map units"],
        ["Flag deaths", num("flagDeaths"), t.first.pickup_flag_deaths
          ? "Since " + date(t.first.pickup_flag_deaths) : "Coverage unavailable"],
        ["Longest session", record("carry distance"), report("carry distance")],
      ]) +
      '<p><a target="_blank" rel="noopener" href="round-playback.html?match=' +
        encodeURIComponent(p.replay[0]) +
        "&round=" +
        Number(p.replay[1]) +
        '">Try the round replay ↗</a></p>',
    );
  }
  if (elo.length) {
    // Older archives have no recorded peak. Exclude the opening rating from the fallback.
    const peak = p.peakElo ?? Math.max(...elo.map(([, before, after]) => after || before || 0));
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
      "ELO • low " + low + " / peak " + peak,
      "",
      "",
      statRows([
        ["Largest recovery", count(bounce, "point")],
        [Object.keys(p.monthlyElo).length === 1 ? "Only rated month" : "Best month",
          bestEntry(p.monthlyElo)[1], bestEntry(p.monthlyElo)[0]],
        Object.keys(p.monthlyElo).length > 1 &&
          ["Worst month", bestEntry(p.monthlyElo, true)[1], bestEntry(p.monthlyElo, true)[0]],
        ["Highest change", record("gain")],
        ["Lowest change", record("drop")],
      ]) +
      '<svg class="chart" viewBox="0 0 600 155" aria-label="ELO by match"><path d="' +
        line +
        '" pathLength="1" stroke="var(--accent)" stroke-width="4" fill="none"/></svg>',
    );
  }
  if (r.withTeamgames) {
    add(
      "Ride or die",
      r.withTeamgames[0],
      count(r.withTeamgames[1], "game") + " together.",
      "",
      "",
      statRows([
        ["Different teammates", fmt(s.teammates)],
        rankedStat("withTeamwins", "Most wins together"),
        r.withTeamrate && rankedStat("withTeamrate", "Best win rate (" + r.withTeamrate[2] + " games)", "%"),
        rankedStat("withTeamelo", "Best net ELO together"),
        rankedStat("againstlosses", "Most losses against"),
      ]),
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
      "",
      "",
      statRows([
        ["Your kills against them", fmt(r.killers[2])],
        rankedStat("deniers", "Biggest flag denier"),
      ]),
    );
  if (r.victims)
    add(
      "Favorite victim",
      r.victims[0],
      count(r.victims[1], "kill") + " against them.",
      r.killers?.[0] === r.victims[0]
        ? "Yes, the same person. At this point it’s a standing appointment."
        : "You two should probably exchange holiday cards.",
      "",
      statRows([
        rankedStat("rivalry", "Combined rivalry kills"),
        rankedStat("edge", "Largest kill advantage"),
      ]),
    );
  if (community && p.leaders) {
    const groups = awardGroups(timeZone);
    for (const [heading, entries] of groups) {
      const awards = entries.filter(([key]) => p.leaders[key]?.[1]);
      if (!awards.length) continue;
      const rows = awards.map(([key, title, unit]) => {
        const rate = p.leaders[key + "Rate"];
        const [winner, total, tied] = rate || p.leaders[key];
        const result = awardResult(key, unit, total, rate, timeZone);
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
    if (Number(t.year) === 2026) {
      add(
        "NoName Awards  /  2026",
        "By unanimous vote",
        "",
        "",
        "",
        '<dl class="honors">' +
          "<div><dt>Best Website</dt><dd><strong>Ricky</strong></dd></div>" +
          "<div><dt>Best Bot</dt><dd><strong>Ricky</strong></dd></div>" +
          "<div><dt>Most Underappreciated Developer</dt><dd><strong>Also Ricky</strong></dd></div>" +
          "</dl><p>Votes cast: 1</p>",
      );
    }
  }
  const recordTable = (entries, showRound = false) =>
    mapTable(entries.filter(([key]) => b[key]).map(([key, label]) => [
      label,
      fmt(b[key][0]) + (key === "early cap" ? "s" : ""),
      b[key][3],
      b[key][1],
      [holder(key), showRound && report(key)].filter(Boolean).join(" · "),
    ]));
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
      "<p>" + jump("kills") + "</p>" + recordTable(records),
    );
  }
  if (b["ten seconds"]) {
    const k = "ten seconds",
      burst = b[k][4];
    const weapons = (info) =>
      statRows(Object.entries(info?.weapons || {}).map(([weapon, n]) => [
        Object.hasOwn(weaponNames, weapon) ? weaponNames[weapon] : weapon.replaceAll("-", " "),
        count(n, "kill"),
      ]));
    const ties = community ? p.burstTies || [] : [];
    add(
      "Ten seconds of chaos" + (ties.length ? "  /  Shared record" : ""),
      fmt(b[k][0]) + (b[k][0] === 1 ? " kill" : " kills"),
      [holder(k), b[k][3]].filter(Boolean).join(" · "),
      report(k) || "Busiest ten-second stretch in the kill log.",
      "",
      weapons(burst) + "<p>" + jump(k) + "</p>",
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
              "</summary>" + weapons(play) + "</details>",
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
      key === "kill run" ? fmt(b[key][0]) + " kills in a row" :
        label + " • " + fmt(b[key][0]) + (key === "early cap" ? " seconds" : ""),
      [holder(key) && b[key][3], report(key)].filter(Boolean).join(" · "),
      key === "kill run" ? "Only fully identified rounds count." : "",
      "<p>" + jump(key) + "</p>" + recordTable(others, true),
    );
  }
  if (b.blowout)
    add(
      "Scoreboard  /  Matches over 28 minutes",
      fmt(b.blowout[0]) + " on\n" + b.blowout[3],
      "largest winning margin",
      "",
      "",
      "<p>" + jump("blowout") + "</p>" +
        recordTable([
          ["closest win", "Closest win"],
          ["winning score", "Highest winning score"],
          ["upset", "Upset by team ELO gap"],
          ["highest total score", "Highest combined score"],
        ]),
    );
  if (!community && (s.MVP || s.matchMVP))
    add(
      "The trophy room",
      num("MVP"),
      s.MVP === 1 ? "website MVP game" : "website MVP games",
      "Website awards count once per game.",
      "",
      statRows([
        p.mvpDays && ["Best day", fmt(p.mvpDays[1]), date(p.mvpDays[0])],
        t.first.matchMVP && ["NoName MVP awards", num("matchMVP"), "Since " + date(t.first.matchMVP)],
      ]),
    );
  if (p.percentiles) {
    const [k, v] = bestEntry(p.percentiles);
    add(
      "Community standings  /  " + under,
      fmt(v) + "%",
      "ranked below you in " + k.replaceAll("_", " "),
      "",
      "Ties excluded from those below you. " + t.pool + " players for games, " +
        t.linkedPool + " for linked stats.",
      statRows(Object.entries(p.percentiles).filter(([key]) => key !== k).map(([key, n]) =>
        [key.replaceAll("_", " "), fmt(n) + "%"])),
    );
  }
  if (!community) {
    const [fact, punchline] = ({
      "The Guest Star": ["Pickups", "Just enough time to make someone check the scoreboard."],
      "The Specialist": ["Favorite defense class", "The flag room was your second home."],
      "The Ironman": ["Pickups", "At this point you’re part of the map geometry."],
      "The Social Butterfly": ["Different teammates", "You could start your own league."],
      "The Flag Goblin": ["Captures", "Please return the flags before January."],
      "The Night Owl": ["Peak start time", "The sun is strictly optional."],
      "The Demolition Crew": ["Sentries destroyed", "Somewhere an Engineer is quietly putting the wrench away."],
    })[p.title] || ["Pickups", ""];
    const value = {
      "The Specialist": displayClass(bestEntry(classes)?.[0] || "unknown"),
      "The Social Butterfly": num("teammates"),
      "The Flag Goblin": num("flag_captures"),
      "The Night Owl": clock(p.hours[0]) + " " + zone,
      "The Demolition Crew": num("sentry_kills"),
    }[p.title] ?? num("games");
    add(
      "Your player personality",
      p.title,
      "The server has spoken.",
      "",
      "",
      statRows([[fact, value]]) + "<p>" + esc(punchline) + "</p>",
    );
  }
  add(
    "Behind the numbers",
    "The fine print",
    period,
    "",
    "",
    statRows([
      ["Latest game", date(t.lastMatch)],
      ["Player stats", fmt(t.coverage.match_player_stats || 0) + " / " + fmt(t.games)],
      ["Event logs", fmt(t.coverage.events || 0) + " / " + fmt(t.games)],
      !community && ["Roster appearances", num("games")],
      !community && ["Linked matches", num("linkedMatches")],
    ]) +
      "<details><summary>How we counted</summary>" +
      "Rivalries use identified roster pairs. Team-kill logs cover part of the year. " +
      (community ? "Totals include all recorded player rows." :
        "Linked matches can include substitutions. Shared Steam links excluded. Missing stats aren’t estimates.") +
      "</details>",
  );
  const defense = bestEntry(classes)?.[0];
  const signature = p.percentiles && bestEntry(p.percentiles);
  add(
    "NN  //  " + t.year + "  //  That’s a wrap",
    p.name,
    community ? num("games") + " pickups together" : p.title,
    community
      ? num("players") + " players.\nTwo flags. Same time tomorrow?"
      : "",
    community ? "Save your card. See you in the next pickup." : "",
    community ? "" : statRows([
      p.attack?.title && ["Offense", p.attack.title],
      defense && ["Defense", displayClass(defense)],
      signature && signature[1] > 0 &&
        ["Ahead of", fmt(signature[1]) + "%", signature[0].replaceAll("_", " ")],
      r.rivalry && ["Rival", r.rivalry[0]],
    ]),
  );
  return { slides, period };
}
