import http from "node:http";

const PORT = Number(process.env.PORT || 8080);
const TOKEN = process.env.SPORTMONKS_TOKEN || "";
const BASE = "https://api.sportmonks.com/v3/football";
let result = { status: "starting" };

async function get(path) {
  const response = await fetch(`${BASE}${path}`, {
    headers: { Authorization: TOKEN, Accept: "application/json" },
    signal: AbortSignal.timeout(15000),
  });
  const payload = await response.json().catch(() => ({}));
  return {
    ok: response.ok,
    status: response.status,
    data: payload.data ?? null,
    message: payload.message || payload.error?.message || null,
    remaining: response.headers.get("X-RateLimit-Remaining") || response.headers.get("x-ratelimit-remaining") || null,
  };
}

async function inspect() {
  if (!TOKEN) return { status: "missing_token" };
  const rich = await get("/livescores/inplay?include=participants;league;state;scores;periods;statistics.type;xGFixture");
  if (!rich.ok) {
    const base = await get("/livescores/inplay?include=participants;league;state;scores;periods;statistics.type");
    return {
      status: "api_error",
      richStatus: rich.status,
      richMessage: rich.message,
      baseStatus: base.status,
      baseMessage: base.message,
      liveFixtures: Array.isArray(base.data) ? base.data.length : base.data ? 1 : 0,
      quotaRemaining: base.remaining,
    };
  }
  const fixtures = Array.isArray(rich.data) ? rich.data : rich.data ? [rich.data] : [];
  const sample = fixtures[0] || null;
  const statisticTypes = [...new Set(fixtures.flatMap((f) => (f.statistics || []).map((s) => s.type?.name || s.type?.developer_name)).filter(Boolean))];
  const xgRows = fixtures.flatMap((f) => f.expected || []);
  const liveXg = xgRows.filter((x) => Number(x.type_id) === 5304 && x.data?.value != null);
  const eventRows = fixtures.reduce((sum, f) => sum + (f.events || []).length, 0);
  const fixtureSummary = fixtures.map((f) => ({
    id: f.id,
    name: f.name || null,
    leagueId: f.league_id ?? null,
    state: f.state?.state || f.state?.developer_name || f.state_id || null,
    stats: (f.statistics || []).length,
    xg: (f.expected || []).filter((x) => Number(x.type_id) === 5304 && x.data?.value != null).length,
    events: (f.events || []).length,
  }));
  const today = new Date().toISOString().slice(0, 10);
  const daily = await get(`/fixtures/date/${today}?include=participants;league;state;scores;statistics.type;xGFixture&per_page=50`);
  const dailyFixtures = Array.isArray(daily.data) ? daily.data : daily.data ? [daily.data] : [];
  const dailyXgFixtures = dailyFixtures.filter((f) => (f.expected || []).some((x) => Number(x.type_id) === 5304 && x.data?.value != null)).length;
  const dailyStatisticTypes = [...new Set(dailyFixtures.flatMap((f) => (f.statistics || []).map((x) => x.type?.name || x.type?.developer_name)).filter(Boolean))];
  const statsSample = dailyFixtures.find((f) => (f.statistics || []).length > 0) || null;
  const sampleData = statsSample ? {
    fixtureId: statsSample.id,
    fixtureName: statsSample.name || null,
    state: statsSample.state?.state || statsSample.state_id || null,
    participants: (statsSample.participants || []).map((p) => ({ id: p.id, name: p.name, meta: p.meta || null })),
    scores: statsSample.scores || [],
    statisticRows: (statsSample.statistics || []).filter((x) => /shots total|shots on target|shots inside|shots outside/i.test(String(x.type?.name || x.type?.developer_name || ""))).map((x) => ({
      typeId: x.type_id, typeName: x.type?.name || x.type?.developer_name || null,
      participantId: x.participant_id, location: x.location || null, value: x.data?.value ?? null,
    })),
    xgRows: statsSample.expected || [],
  } : null;
  const leagues = await get("/leagues?include=country&per_page=50");
  const leagueRows = Array.isArray(leagues.data) ? leagues.data : leagues.data ? [leagues.data] : [];
  let oddsStatus = null;
  let standingsStatus = null;
  if (sample?.id) {
    const odds = await get(`/odds/inplay/fixtures/${sample.id}?include=bookmaker;market`);
    oddsStatus = odds.status;
    if (sample.season_id) {
      const standings = await get(`/standings/seasons/${sample.season_id}?include=participant;form`);
      standingsStatus = standings.status;
    }
  }
  return {
    status: "ok",
    liveFixtures: fixtures.length,
    fixtures: fixtureSummary,
    statisticTypes,
    dailyFixtures: dailyFixtures.length,
    dailyXgFixtures,
    dailyStatisticTypes,
    sampleData,
    availableLeagues: leagueRows.map((l) => ({ id: l.id, name: l.name, country: l.country?.name || null })),
    dailyStatus: daily.status,
    leaguesStatus: leagues.status,
    xgRows: xgRows.length,
    liveXgRows: liveXg.length,
    eventRows,
    oddsStatus,
    standingsStatus,
    quotaRemaining: rich.remaining,
  };
}

const server = http.createServer((req, res) => {
  res.setHeader("Content-Type", "application/json");
  if (req.url === "/health") return res.end(JSON.stringify({ ok: true, service: "sportmonks-api-probe" }));
  res.end(JSON.stringify(result));
});
server.listen(PORT, "0.0.0.0", () => {
  console.log(`Sportmonks probe listening on ${PORT}`);
  inspect().then((value) => {
    result = value;
    console.log("Sportmonks probe result:", JSON.stringify(value));
  }).catch((error) => {
    result = { status: "probe_failed", message: String(error?.message || error) };
    console.log("Sportmonks probe result:", JSON.stringify(result));
  });
});
