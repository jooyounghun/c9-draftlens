import { test } from "node:test";
import assert from "node:assert/strict";
import {
  createSeries, currentAction, applyChampion, undo, resetGame, resetSeries,
  finishGame, seriesScore, pickHistory,
} from "../js/draft.js";

const PICKS_BLUE = ["Ahri", "LeeSin", "Jinx", "Thresh", "Renekton"];
const PICKS_RED = ["Azir", "Vi", "Caitlyn", "Lulu", "Kennen"];

function playFullGame(series, bluePicks, redPicks, blueBans = ["B1", "B2", "B3", "B4", "B5"], redBans = ["R1", "R2", "R3", "R4", "R5"]) {
  // Walk the 20-action sequence, feeding bans/picks in turn order.
  let bi = 0, ri = 0, bp = 0, rp = 0;
  for (let i = 0; i < 20; i++) {
    const a = currentAction(series);
    assert.ok(a, `expected an action at step ${i}`);
    let champ;
    if (a.type === "ban") champ = a.side === "blue" ? blueBans[bi++] : redBans[ri++];
    else champ = a.side === "blue" ? bluePicks[bp++] : redPicks[rp++];
    const res = applyChampion(series, champ);
    assert.ok(res.ok, `step ${i} (${a.type} ${a.side} ${champ}): ${res.error || ""}`);
  }
  assert.equal(series.current.done, true);
  assert.equal(currentAction(series), null);
}

test("a full 20-action game draft completes in standard order", () => {
  const s = createSeries({ format: "BO3", blueTeam: "Cloud9 Kia", redTeam: "Team Liquid" });
  assert.equal(currentAction(s).type, "ban");
  assert.equal(currentAction(s).side, "blue");
  playFullGame(s, PICKS_BLUE, PICKS_RED);
  assert.deepEqual(s.current.bluePicks, PICKS_BLUE);
  assert.deepEqual(s.current.redPicks, PICKS_RED);
  assert.equal(s.current.blueBans.length, 5);
  assert.equal(s.current.redBans.length, 5);
});

test("cannot pick or ban the same champion twice in one game", () => {
  const s = createSeries({ format: "BO3" });
  // 6 bans then first pick
  for (const b of ["A", "B", "C", "D", "E", "F"]) assert.ok(applyChampion(s, b).ok);
  assert.ok(applyChampion(s, "Ahri").ok); // blue pick 1
  // red tries Ahri: already picked by blue this game (Fearless off would
  // allow it in a later game, but within one game a pick is unique)
  const res = applyChampion(s, "Ahri");
  assert.equal(res.ok, false);
});

test("duplicate ban in the same game is rejected", () => {
  const s = createSeries({ format: "BO3" });
  assert.ok(applyChampion(s, "Ahri").ok);
  assert.equal(applyChampion(s, "Ahri").ok, false);
});

test("undo reverses the last action", () => {
  const s = createSeries({ format: "BO3" });
  applyChampion(s, "Ahri");
  applyChampion(s, "Azir");
  assert.equal(s.current.step, 2);
  assert.ok(undo(s).ok);
  assert.equal(s.current.step, 1);
  assert.deepEqual(s.current.redBans, []);
  assert.ok(applyChampion(s, "Vi").ok);
  assert.deepEqual(s.current.redBans, ["Vi"]);
  // undo on an empty draft fails
  const s2 = createSeries({ format: "BO3" });
  assert.equal(undo(s2).ok, false);
});

test("resetGame clears only the current game", () => {
  const s = createSeries({ format: "BO3" });
  applyChampion(s, "Ahri");
  resetGame(s);
  assert.equal(s.current.step, 0);
  assert.deepEqual(s.current.blueBans, []);
  assert.equal(s.gameIndex, 0);
});

test("full fearless: game-1 picks are blocked in game 2 for both teams", () => {
  const s = createSeries({ format: "BO3", fearless: "full", blueTeam: "C9", redTeam: "TL" });
  playFullGame(s, PICKS_BLUE, PICKS_RED);
  assert.ok(finishGame(s, "blue").ok);
  assert.equal(s.gameIndex, 1);
  // sides alternate: C9 is now red
  assert.equal(s.teams.blue, "TL");
  // try to pick Ahri (picked by C9/blue in game 1) — blocked for either side
  // First action of game 2 is a blue ban; bans of locked champs are blocked too.
  const banRes = applyChampion(s, "Ahri");
  assert.equal(banRes.ok, false);
  assert.match(banRes.error, /Picked in Game 1/);
  // finish the draft with fresh champions and check a pick is blocked
  const fresh = ["X1", "X2", "X3", "X4", "X5", "X6", "Y1", "Y2", "Y3", "Y4", "Y5", "Y6"];
  let i = 0;
  while (!s.current.done) {
    const a = currentAction(s);
    if (a.type === "pick" && i === 6) {
      // blue's first pick of game 2: try a game-1 pick
      const r = applyChampion(s, "LeeSin");
      assert.equal(r.ok, false);
      assert.match(r.error, /Picked in Game 1/);
      break;
    }
    const res = applyChampion(s, fresh[i++]);
    assert.ok(res.ok, res.error);
  }
});

test("soft fearless: opponent may still pick your game-1 champion", () => {
  const s = createSeries({ format: "BO3", fearless: "soft", blueTeam: "C9", redTeam: "TL" });
  playFullGame(s, PICKS_BLUE, PICKS_RED);
  finishGame(s, "blue");
  // sides alternate: TL is now blue, C9 is red.
  // TL (blue) picks Ahri — C9 picked it in game 1, but soft allows the
  // opponent to use it once.
  // Walk to blue's first pick: 6 bans first.
  for (const b of ["Z1", "Z2", "Z3", "Z4", "Z5", "Z6"]) assert.ok(applyChampion(s, b).ok);
  const r = applyChampion(s, "Ahri");
  assert.ok(r.ok, r.error);
});

test("series ends at 2 wins in BO3 and records the winner", () => {
  const s = createSeries({ format: "BO3", blueTeam: "C9", redTeam: "TL" });
  const freshSets = [
    { b: ["a1", "a2", "a3", "a4", "a5"], r: ["b1", "b2", "b3", "b4", "b5"] },
    { b: ["c1", "c2", "c3", "c4", "c5"], r: ["d1", "d2", "d3", "d4", "d5"] },
  ];
  // Game 1: C9 is blue and wins. Game 2: sides alternate, so C9 is red.
  const winners = ["blue", "red"];
  for (let g = 0; g < 2; g++) {
    playFullGame(s, freshSets[g].b, freshSets[g].r);
    const res = finishGame(s, winners[g]);
    if (g === 1) assert.equal(res.seriesWinner, "C9");
    else assert.equal(res.seriesWinner, undefined);
  }
  assert.equal(s.winner, "C9");
  assert.deepEqual(seriesScore(s), { C9: 2 });
  assert.equal(pickHistory(s).length, 2);
});

test("resetSeries clears games and score but keeps settings", () => {
  const s = createSeries({ format: "BO5", fearless: "full", blueTeam: "C9", redTeam: "TL" });
  playFullGame(s, PICKS_BLUE, PICKS_RED);
  finishGame(s, "red");
  resetSeries(s);
  assert.equal(s.games.length, 0);
  assert.equal(s.gameIndex, 0);
  assert.equal(s.winner, null);
  assert.equal(s.format, "BO5");
  assert.equal(s.teams.blue, "C9");
});

test("finishGame before the draft is done fails", () => {
  const s = createSeries({ format: "BO3" });
  applyChampion(s, "Ahri");
  assert.equal(finishGame(s, "blue").ok, false);
});
