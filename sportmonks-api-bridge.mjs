import express from "express";
const app = express();
const PORT = Number(process.env.PORT || 3000);
const SPORTMONKS_TOKEN = process.env.SPORTMONKS_TOKEN || "";
const BRIDGE_ACCESS_TOKEN = process.env.BRIDGE_ACCESS_TOKEN || "";
const TIMEZONE = process.env.TIMEZONE || "Europe/Istanbul";
const BASE = "https://api.sportmonks.com/v3/football";
const INCLUDE = "participants;league.country;season;state;scores;periods;events.type;statistics.type;xGFixture";
function todayInTimezone() {
  return new Intl.DateTimeFormat("en-CA", { timeZone: TIMEZONE, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
}
async function sportmonksGet(path) {
  if (!SPORTMONKS_TOKEN) throw new Error("SPORTMONKS_TOKEN is not configured");
  const response = await fetch(BASE + path, { headers: { Authorization: SPORTMONKS_TOKEN, Accept: "application/json" }, signal: AbortSignal.timeout(15000) });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) { const error = new Error(payload?.message || payload?.error?.message || `HTTP ${response.status}`); error.status = response.status; throw error; }
  if (payload?.errors && (Array.isArray(payload.errors) ? payload.errors.length : Object.keys(payload.errors).length)) throw new Error("Sportmonks rejected the request");
  return Array.isArray(payload?.data) ? payload.data : payload?.data ? [payload.data] : [];
}
function authorize(req, res, next) {
  if (!BRIDGE_ACCESS_TOKEN) return res.status(503).json({ error: "Bridge authentication is not configured" });
  const supplied = String(req.get("authorization") || "").replace(/^Bearer\s+/i, "");
  if (supplied !== BRIDGE_ACCESS_TOKEN) return res.status(401).json({ error: "Unauthorized" });
  next();
}
app.get("/health", (_req, res) => res.json({ ok: true, providerConfigured: Boolean(SPORTMONKS_TOKEN), timezone: TIMEZONE }));
app.get("/diagnostics", async (_req, res) => {
  const date = todayInTimezone();
  try {
    const [fixtures, live] = await Promise.all([
      sportmonksGet(`/fixtures/date/${date}?include=${INCLUDE}`),
      sportmonksGet(`/livescores/inplay?include=${INCLUDE}`)
    ]);
    res.json({ ok: true, provider: "Sportmonks", date, fixturesCount: fixtures.length, liveCount: live.length, checkedAt: new Date().toISOString() });
  } catch (error) {
    console.error("Public Sportmonks diagnostics:", error.message);
    res.status(error.status || 502).json({ ok: false, provider: "Sportmonks", date, error: "Sportmonks API test failed", status: error.status || 502 });
  }
});
app.get("/fixtures-summary", async (_req, res) => {
  const date = todayInTimezone();
  try {
    const data = await sportmonksGet(`/fixtures/date/${date}?include=${INCLUDE}`);
    const matches = data.map((fixture) => ({
      id: fixture.id,
      name: fixture.name || null,
      starting_at: fixture.starting_at || null,
      state: fixture.state?.name || fixture.state?.short_name || null,
      league: fixture.league?.name || null,
      participants: (fixture.participants || []).map((p) => p.name).filter(Boolean),
      scores: (fixture.scores || []).map((s) => ({ description: s.description, score: s.score?.goals ?? s.score ?? null, participant: s.participant?.name || null }))
    }));
    res.json({ ok: true, date, count: matches.length, matches });
  } catch (error) {
    console.error("Fixture summary:", error.message);
    res.status(error.status || 502).json({ ok: false, date, error: "Could not retrieve fixture summary", status: error.status || 502 });
  }
});
app.get("/v1/diagnostics", authorize, async (_req, res) => {
  const date = todayInTimezone();
  try {
    const [fixtures, live] = await Promise.all([
      sportmonksGet(`/fixtures/date/${date}?include=${INCLUDE}`),
      sportmonksGet(`/livescores/inplay?include=${INCLUDE}`)
    ]);
    res.json({ ok: true, provider: "Sportmonks", date, fixturesCount: fixtures.length, liveCount: live.length, checkedAt: new Date().toISOString() });
  } catch (error) {
    console.error("Sportmonks diagnostics:", error.message);
    res.status(error.status || 502).json({ ok: false, provider: "Sportmonks", date, error: "Sportmonks API test failed", status: error.status || 502 });
  }
});
app.get("/v1/fixtures/today", authorize, async (req, res) => {
  try {
    const date = /^\d{4}-\d{2}-\d{2}$/.test(String(req.query.date || "")) ? String(req.query.date) : todayInTimezone();
    const data = await sportmonksGet(`/fixtures/date/${encodeURIComponent(date)}?include=${INCLUDE}`);
    res.json({ date, count: data.length, data });
  } catch (error) { console.error("today fixtures:", error.message); res.status(error.status || 502).json({ error: "Could not retrieve today's fixtures from Sportmonks" }); }
});
app.get("/v1/livescores/inplay", authorize, async (_req, res) => {
  try { const data = await sportmonksGet(`/livescores/inplay?include=${INCLUDE}`); res.json({ count: data.length, data }); }
  catch (error) { console.error("live scores:", error.message); res.status(error.status || 502).json({ error: "Could not retrieve live scores from Sportmonks" }); }
});
app.listen(PORT, () => console.log("Sportmonks bridge listening on", PORT));
