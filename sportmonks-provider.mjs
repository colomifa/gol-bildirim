const STATE_MAP = {
  NS: "NS", INPLAY_1ST_HALF: "1H", HT: "HT", BREAK: "BT", FT: "FT",
  INPLAY_ET: "ET", AET: "AET", FT_PEN: "PEN", INPLAY_PENALTIES: "P",
  POSTPONED: "PST", SUSPENDED: "SUSP", CANCELLED: "CANC", TBA: "TBD",
  WO: "WO", ABANDONED: "ABD", DELAYED: "TBD", AWARDED: "AWD",
  INTERRUPTED: "INT", AWAITING_UPDATES: "INT", INPLAY_2ND_HALF: "2H",
  INPLAY_ET_2ND_HALF: "ET", EXTRA_TIME_BREAK: "BT", PEN_BREAK: "BT",
  PENDING: "TBD",
};

const STATE_ID_MAP = {
  1: "NS", 2: "INPLAY_1ST_HALF", 3: "HT", 4: "BREAK", 5: "FT",
  6: "INPLAY_ET", 7: "AET", 8: "FT_PEN", 9: "INPLAY_PENALTIES",
  10: "POSTPONED", 11: "SUSPENDED", 12: "CANCELLED", 13: "TBA",
  14: "WO", 15: "ABANDONED", 16: "DELAYED", 17: "AWARDED",
  18: "INTERRUPTED", 19: "AWAITING_UPDATES", 21: "EXTRA_TIME_BREAK",
  22: "INPLAY_2ND_HALF", 23: "INPLAY_ET_2ND_HALF", 25: "PEN_BREAK", 26: "PENDING",
};

const STATUS_LABEL = {
  FT: "MS", AET: "UZ", PEN: "PEN", HT: "D.A.", BT: "D.A.",
  P: "PEN", PST: "ERT", CANC: "İPT", SUSP: "ASK", INT: "ASK",
  ABD: "TRK", AWD: "HÜK", WO: "WO", TBD: "–",
};

const num = (value) => {
  if (value === null || value === undefined || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
};

const scalar = (data) => {
  if (data === null || data === undefined) return null;
  if (typeof data !== "object") return num(data);
  return num(data.value ?? data.total ?? data.count ?? data.goals);
};

const included = (value) => Array.isArray(value) ? value : value ? [value] : [];

function participantSide(participant) {
  const meta = participant?.meta || {};
  const location = String(meta.location || meta.position || participant?.location || "").toLowerCase();
  if (location === "home" || location === "local") return "home";
  if (location === "away" || location === "visitor") return "away";
  return null;
}

function scorePair(scores = []) {
  const rows = included(scores);
  const current = rows.filter((row) => /current|live|total/i.test(String(row.description || "")));
  const source = current.length ? current : rows;
  const out = { home: null, away: null };
  for (const row of source) {
    const side = String(row.score?.participant || row.participant || row.location || "").toLowerCase();
    const goals = num(row.score?.goals ?? row.goals);
    if (side === "home" || side === "local") out.home = goals;
    if (side === "away" || side === "visitor") out.away = goals;
  }
  return out;
}

function eventToLegacy(event) {
  const typeName = String(event.type?.name || event.type?.developer_name || event.type_name || "").toLowerCase();
  const info = String(event.info || event.addition || event.sub_type?.name || "");
  let type = "Other";
  if (/goal|own goal|penalty scored/.test(typeName)) type = "Goal";
  else if (/card/.test(typeName)) type = "Card";
  else if (/substitution/.test(typeName)) type = "subst";
  else if (/var/.test(typeName)) type = "Var";
  const minute = num(event.minute);
  const extra = num(event.extra_minute);
  return {
    type,
    detail: info || event.type?.name || "",
    team: { id: event.participant_id ?? event.team_id ?? null },
    time: { elapsed: minute === null ? 0 : minute, extra: extra ?? null },
    player: { name: event.player_name || null },
    assist: { name: event.related_player_name || null },
  };
}

function statName(stat) {
  return String(stat.type?.name || stat.type?.developer_name || stat.type_name || "").toLowerCase();
}

function statLegacyName(stat) {
  const name = statName(stat);
  if (/expected goals|expected_goals|\bxg\b/.test(name)) return "expected_goals";
  if (/shots on target|shots on goal|shots_on_target/.test(name)) return "Shots on Goal";
  if (/total shots|shots total|total_shots/.test(name)) return "Total Shots";
  if (/red cards?|redcards?|red_cards?/.test(name)) return "Red Cards";
  if (/shots inside box|shots insidebox|inside the box/.test(name)) return "Shots insidebox";
  if (/shots outside box|shots outsidebox|outside the box/.test(name)) return "Shots outsidebox";
  if (/fouls?/.test(name)) return "Fouls";
  if (/corner kicks?|corners/.test(name)) return "Corner Kicks";
  if (/touches.*(penalty|opposition).*box|penalty area touches/.test(name)) return "Touches in Opposition Box";
  return null;
}

function mapStatistics(statistics, expected, homeId, awayId) {
  const bySide = { home: [], away: [] };
  for (const stat of included(statistics)) {
    const side = Number(stat.participant_id) === Number(homeId) ? "home"
      : Number(stat.participant_id) === Number(awayId) ? "away"
      : String(stat.location || "").toLowerCase() === "home" ? "home"
      : String(stat.location || "").toLowerCase() === "away" ? "away" : null;
    const type = statLegacyName(stat);
    const value = scalar(stat.data ?? stat.value);
    if (!side || !type || value === null) continue;
    bySide[side].push({ type, value });
  }

  // Sportmonks serves fixture xG separately through xGFixture. Type 5304 is team xG.
  for (const item of included(expected)) {
    if (Number(item.type_id) !== 5304) continue;
    const side = String(item.location || "").toLowerCase() === "home" ? "home"
      : String(item.location || "").toLowerCase() === "away" ? "away"
      : Number(item.participant_id) === Number(homeId) ? "home"
      : Number(item.participant_id) === Number(awayId) ? "away" : null;
    const value = scalar(item.data ?? item.value);
    if (side && value !== null) bySide[side].push({ type: "expected_goals", value });
  }

  return [homeId, awayId].map((id, index) => ({
    team: { id },
    statistics: bySide[index === 0 ? "home" : "away"],
  }));
}

export function sportmonksFixtureToLegacy(fixture) {
  const participants = included(fixture.participants);
  const homeParticipant = participants.find((p) => participantSide(p) === "home") || participants[0] || null;
  const awayParticipant = participants.find((p) => participantSide(p) === "away") || participants[1] || null;
  const homeId = homeParticipant?.id ?? null;
  const awayId = awayParticipant?.id ?? null;
  const stateCode = String(fixture.state?.state || fixture.state?.developer_name || fixture.state?.short_name || STATE_ID_MAP[fixture.state_id] || "");
  const short = STATE_MAP[stateCode] || "TBD";
  const period = included(fixture.periods).find((p) => p.ticking === true);
  const minute = num(period?.minutes ?? period?.minute ?? fixture.minute ?? fixture.time?.minute) ?? 0;
  const score = scorePair(fixture.scores);
  const startingAt = fixture.starting_at ? new Date(String(fixture.starting_at).replace(" ", "T") + (String(fixture.starting_at).includes("Z") ? "" : "Z")) : null;
  const timestamp = num(fixture.starting_at_timestamp) ?? (startingAt && Number.isFinite(startingAt.getTime()) ? Math.floor(startingAt.getTime() / 1000) : null);
  const league = fixture.league || {};
  const events = included(fixture.events).map(eventToLegacy);

  return {
    _provider: "sportmonks",
    fixture: {
      id: `sm:${fixture.id}`,
      date: fixture.starting_at || null,
      timestamp,
      status: { short, elapsed: minute },
    },
    teams: {
      home: { id: homeId, name: homeParticipant?.name || "Home" },
      away: { id: awayId, name: awayParticipant?.name || "Away" },
    },
    league: {
      id: fixture.league_id ?? league.id ?? null,
      name: league.name || null,
      country: league.country?.name || league.country?.name_en || null,
      season: fixture.season_id ?? fixture.season?.id ?? null,
    },
    goals: score,
    statistics: mapStatistics(fixture.statistics, fixture.expected, homeId, awayId),
    events,
    periods: included(fixture.periods),
  };
}

export function sportmonksEventsToLegacy(fixture) {
  return included(fixture?.events).map(eventToLegacy);
}

function groupOdds(rows) {
  const bookmakers = new Map();
  for (const row of included(rows)) {
    const bookmakerId = String(row.bookmaker_id ?? "unknown");
    if (!bookmakers.has(bookmakerId)) bookmakers.set(bookmakerId, {
      id: bookmakerId,
      name: row.bookmaker?.name || bookmakerId,
      bets: [],
    });
    const bookmaker = bookmakers.get(bookmakerId);
    const marketName = row.market_description || row.market?.name || "Market";
    let market = bookmaker.bets.find((item) => item.name === marketName);
    if (!market) {
      market = { name: marketName, values: [] };
      bookmaker.bets.push(market);
    }
    market.values.push({
      value: row.label || row.name || "",
      odd: row.value ?? row.dp3 ?? null,
      handicap: row.handicap ?? row.total ?? null,
      suspended: Boolean(row.suspended || row.stopped),
    });
  }
  return [...bookmakers.values()];
}

export function sportmonksOddsToLegacy(rows) {
  return [{ bookmakers: groupOdds(rows) }];
}

export function sportmonksLiveOddsToLegacy(rows) {
  const all = groupOdds(rows);
  return [{ bookmakers: all }];
}

export function sportmonksStandingsToLegacy(rows) {
  const data = included(rows).map((row) => ({
    rank: row.position ?? null,
    form: row.form || null,
    team: { id: row.participant_id ?? row.participant?.id ?? null, name: row.participant?.name || null },
    points: row.points ?? null,
    all: row.details || null,
  })).filter((row) => row.team.id != null);
  return [{ league: { standings: [data] } }];
}

export function stripSportmonksFixtureId(value) {
  return String(value ?? "").replace(/^sm:/, "");
}

export function sportmonksStatus(short) {
  return STATE_MAP[String(short || "")] || String(short || "TBD");
}
