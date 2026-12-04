import test from "node:test";
import assert from "node:assert/strict";
import {
  sportmonksFixtureToLegacy,
  sportmonksEventsToLegacy,
  sportmonksStandingsToLegacy,
  stripSportmonksFixtureId,
} from "./sportmonks-provider.mjs";

const fixture = {
  id: 98765,
  league_id: 8,
  season_id: 2026,
  starting_at: "2026-12-04 12:00:00",
  starting_at_timestamp: 1796385600,
  state_id: 2,
  state: { state: "INPLAY_1ST_HALF" },
  periods: [{ ticking: true, minutes: 34 }],
  participants: [
    { id: 10, name: "Home FC", meta: { location: "home" } },
    { id: 20, name: "Away FC", meta: { location: "away" } },
  ],
  scores: [
    { description: "CURRENT", score: { participant: "home", goals: 1 } },
    { description: "CURRENT", score: { participant: "away", goals: 0 } },
  ],
  statistics: [
    { participant_id: 10, location: "home", type: { name: "Shots Total" }, data: { value: 7 } },
    { participant_id: 20, location: "away", type: { name: "Shots Total" }, data: { value: 3 } },
    { participant_id: 10, location: "home", type: { name: "Shots On Target" }, data: { value: 2 } },
  ],
  expected: [
    { type_id: 5304, participant_id: 10, location: "home", data: { value: 0.8 } },
    { type_id: 5304, participant_id: 20, location: "away", data: { value: 0.2 } },
  ],
  events: [
    { minute: 12, participant_id: 10, type: { name: "Goal" }, info: "Normal Goal" },
  ],
};

test("normalizes fixture, participants, state, score and xG", () => {
  const result = sportmonksFixtureToLegacy(fixture);
  assert.equal(result.fixture.id, "sm:98765");
  assert.equal(result.fixture.status.short, "1H");
  assert.equal(result.fixture.status.elapsed, 34);
  assert.equal(result.teams.home.name, "Home FC");
  assert.equal(result.goals.home, 1);
  assert.equal(result.goals.away, 0);
  assert.equal(result.statistics[0].statistics.find((s) => s.type === "expected_goals").value, 0.8);
});

test("does not invent missing xG or missing statistics", () => {
  const result = sportmonksFixtureToLegacy({ ...fixture, expected: [], statistics: [] });
  assert.equal(result.statistics[0].statistics.length, 0);
  assert.equal(result.statistics[1].statistics.length, 0);
});

test("normalizes goal events", () => {
  const [goal] = sportmonksEventsToLegacy(fixture);
  assert.equal(goal.type, "Goal");
  assert.equal(goal.team.id, 10);
  assert.equal(goal.time.elapsed, 12);
});

test("normalizes standings and namespaces provider fixture ids", () => {
  const [result] = sportmonksStandingsToLegacy([
    { position: 2, participant_id: 10, participant: { name: "Home FC" }, form: "WWDLW" },
  ]);
  assert.equal(result.league.standings[0][0].rank, 2);
  assert.equal(result.league.standings[0][0].team.id, 10);
  assert.equal(stripSportmonksFixtureId("sm:98765"), "98765");
});


test("maps real Sportmonks shot statistic labels and participant locations", () => {
  const result = sportmonksFixtureToLegacy({
    ...fixture,
    participants: [
      { id: 20, name: "Away FC", meta: { location: "away" } },
      { id: 10, name: "Home FC", meta: { location: "home" } },
    ],
    scores: [
      { description: "CURRENT", score: { participant: "home", goals: 2 } },
      { description: "CURRENT", score: { participant: "away", goals: 1 } },
    ],
    statistics: [
      { participant_id: 20, location: "away", type: { name: "Shots Total" }, data: { value: 9 } },
      { participant_id: 10, location: "home", type: { name: "Shots Total" }, data: { value: 14 } },
      { participant_id: 10, location: "home", type: { name: "Shots On Target" }, data: { value: 6 } },
      { participant_id: 20, location: "away", type: { name: "Shots Insidebox" }, data: { value: 4 } },
      { participant_id: 10, location: "home", type: { name: "Shots Outsidebox" }, data: { value: 5 } },
    ],
    expected: [],
  });
  assert.equal(result.teams.home.id, 10);
  assert.equal(result.teams.away.id, 20);
  assert.equal(result.goals.home, 2);
  assert.equal(result.goals.away, 1);
  assert.equal(result.statistics[0].statistics.find((s) => s.type === "Total Shots").value, 14);
  assert.equal(result.statistics[1].statistics.find((s) => s.type === "Total Shots").value, 9);
  assert.equal(result.statistics[0].statistics.find((s) => s.type === "Shots on Goal").value, 6);
});
