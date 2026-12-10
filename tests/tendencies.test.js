import { test } from "node:test";
import assert from "node:assert/strict";
import {
  pickRate, banRate, topEntries, poolDepth, firstPickPriority,
  laterGameRisers, howToWinCards, draftWinRateEstimate, pct,
} from "../js/tendencies.js";

// Synthetic team built to resemble a real aggregate (rates are invented
// HERE only as test fixtures for the math — never shipped as data).
const TEAM = {
  name: "Team Liquid",
  games: 20, series: 8, wins: 11,
  picks: {
    Ahri: { games: 8, wins: 5 },
    Azir: { games: 6, wins: 2 },
    Jinx: { games: 5, wins: 4 },
    Vi: { games: 4, wins: 3 },
    Rell: { games: 3, wins: 1 },
  },
  bans: { Sylas: 9, Kalista: 7, Aurora: 4 },
  firstPicks: { Ahri: 4, Azir: 2, Jinx: 1 },
  picksByGame: {
    "1": { Ahri: 4, Azir: 3, Jinx: 2, Vi: 1 },
    "2": { Ahri: 2, Azir: 1, Jinx: 2, Vi: 2, Rell: 2 },
    "3": { Ahri: 2, Azir: 2, Jinx: 1, Vi: 1, Rell: 1 },
  },
  objectives: {
    firstDragon: { taken: 13, games: 20 },
    firstHerald: { taken: 9, games: 20 },
    firstBaron: { taken: 8, games: 16 },
    firstTower: { taken: 11, games: 20 },
  },
};

test("pick/ban rates divide by team games", () => {
  assert.deepEqual(pickRate(TEAM, "Ahri"), { games: 8, rate: 0.4 });
  assert.deepEqual(banRate(TEAM, "Sylas"), { games: 9, rate: 0.45 });
  assert.deepEqual(pickRate(TEAM, "Nope"), { games: 0, rate: 0 });
});

test("topEntries sorts by count and caps at n", () => {
  const top = topEntries(TEAM.bans, 20, 2);
  assert.equal(top.length, 2);
  assert.equal(top[0].champ, "Sylas");
  assert.equal(top[0].rate, 0.45);
  assert.equal(top[1].champ, "Kalista");
});

test("poolDepth counts distinct picks", () => {
  assert.equal(poolDepth(TEAM), 5);
  assert.equal(poolDepth({ games: 0 }), 0);
});

test("firstPickPriority ranks game-1 first picks", () => {
  const fp = firstPickPriority(TEAM, 2);
  assert.equal(fp[0].champ, "Ahri");
  assert.equal(fp.length, 2);
});

test("laterGameRisers finds champions picked more in later games", () => {
  const risers = laterGameRisers(TEAM, 3);
  // Rell: 0 in game 1, 3 in later games -> biggest riser
  assert.equal(risers[0].champ, "Rell");
  assert.ok(risers[0].delta > 0);
  assert.equal(risers[0].laterGames, 3);
  assert.equal(risers[0].g1Games, 0);
});

test("howToWinCards are data-backed with evidence strings", () => {
  const cards = howToWinCards(TEAM);
  assert.ok(cards.length >= 4, `expected >=4 cards, got ${cards.length}`);
  // first-pick habit card names Ahri (4 first-picks)
  assert.ok(cards.some((c) => c.title.includes("Ahri")), JSON.stringify(cards.map((c) => c.title)));
  // most-banned card names Sylas
  assert.ok(cards.some((c) => c.title.includes("Sylas")));
  // weakest comfort pick: Azir 2/6 = 33% -> "let them have Azir"
  assert.ok(cards.some((c) => c.title.includes("Azir")), JSON.stringify(cards.map((c) => c.title)));
  // every card carries an evidence string with a number in it
  for (const c of cards) {
    assert.ok(c.evidence && /\d/.test(c.evidence), `card without numeric evidence: ${c.title}`);
    assert.ok(c.body.length > 20);
  }
});

test("howToWinCards stays empty-ish for a team with no data", () => {
  const cards = howToWinCards({ name: "Nobody", games: 0, picks: {}, bans: {}, firstPicks: {}, picksByGame: {}, objectives: {} });
  assert.equal(cards.length, 0);
});

test("draftWinRateEstimate averages champion win rates, 50% for empty slots", () => {
  const global = {
    Ahri: { games: 100, wins: 55, rate: 0.55 },
    Jinx: { games: 80, wins: 40, rate: 0.5 },
    Vi: { games: 60, wins: 36, rate: 0.6 },
  };
  // 3 picks: (0.55 + 0.5 + 0.6 + 0.5 + 0.5) / 5 = 0.53
  const est = draftWinRateEstimate(["Ahri", "Jinx", "Vi"], global);
  assert.ok(Math.abs(est.estimate - 0.53) < 1e-9, `got ${est.estimate}`);
  assert.equal(est.sample, 60); // smallest sample among picked champs
  assert.match(est.note, /Not a prediction model/);
});

test("draftWinRateEstimate with no picks returns null", () => {
  const est = draftWinRateEstimate([], {});
  assert.equal(est.estimate, null);
  assert.equal(est.sample, 0);
});

test("draftWinRateEstimate treats tiny-sample champions as league average", () => {
  const global = { NewChamp: { games: 1, wins: 1, rate: 1.0 } };
  const est = draftWinRateEstimate(["NewChamp"], global);
  // 1.0 win rate on 1 game must NOT inflate the estimate: counts as 50%
  assert.equal(est.estimate, 0.5);
  assert.equal(est.sample, 1);
});

test("draftWinRateEstimate uses real rates for spaced display names (regression)", () => {
  // globalChampionWinRates is keyed by DISPLAY name ('Xin Zhao'), not id
  // ('XinZhao'). Passing ids silently fell back to the 50% league average
  // for every champion whose id differs from its name.
  const global = {
    "Xin Zhao": { games: 54, wins: 24, rate: 0.444 },
    "Miss Fortune": { games: 12, wins: 4, rate: 0.333 },
    Rumble: { games: 64, wins: 38, rate: 0.594 },
  };
  // (0.444 + 0.333 + 0.594 + 0.5 + 0.5) / 5 = 0.4742 — real rates, not 50%
  const est = draftWinRateEstimate(["Xin Zhao", "Miss Fortune", "Rumble"], global);
  assert.ok(Math.abs(est.estimate - 0.4742) < 1e-9, `got ${est.estimate}`);
  assert.equal(est.sample, 12); // smallest sample among picked champions
  // The same champions passed as ids must NOT get the real rates — this is
  // what the old call site did, and it produced the wrong 53% on screen.
  const byId = draftWinRateEstimate(["XinZhao", "MissFortune", "Rumble"], global);
  assert.ok(Math.abs(byId.estimate - 0.5188) < 1e-9, `id lookup unexpectedly matched: ${byId.estimate}`);
});

test("pct formats rates", () => {
  assert.equal(pct(0.667), "67%");
  assert.equal(pct(0), "0%");
});
