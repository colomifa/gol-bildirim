import http from "node:http";

const PORT = Number(process.env.PORT || 8080);
const TOKEN = process.env.SPORTMONKS_TOKEN || "";
const BASE = "https://api.sportmonks.com/v3/football";
let result = { status: "starting" };

async function get(path) {
  const response = await fetch(`${BASE}${path}`, {
    headers: { Authorization: `Bearer ${TOKEN}`, Accept: "application/json" },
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
  const statisticTypes = [...new Set((sample?.statistics || []).map((s) => s.type?.name || s.type?.developer_name).filter(Boolean))];
  const xgRows = sample?.expected || [];
  const liveXg = xgRows.filter((x) => Number(x.type_id) === 5304 && x.data?.value != null);
  const events = sample?.events || [];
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
    sampleFixtureId: sample?.id ?? null,
    sampleLeagueId: sample?.league_id ?? null,
    sampleSeasonId: sample?.season_id ?? null,
    sampleState: sample?.state?.state || sample?.state?.developer_name || sample?.state_id || null,
    statisticTypes,
    xgRows: xgRows.length,
    liveXgRows: liveXg.length,
    eventRows: events.length,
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
