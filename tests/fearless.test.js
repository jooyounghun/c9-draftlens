import { test } from "node:test";
import assert from "node:assert/strict";
import {
  lockedChampions, championAvailability, poolStats,
  DRAFT_SEQUENCE, FEARLESS_MODES, CHAMPION_COUNT, winsNeeded, maxGames,
} from "../js/fearless.js";

const G1 = { blueTeam: "C9", redTeam: "TL", blue: ["Ahri", "LeeSin", "Jinx", "Thresh", "Renekton"], red: ["Azir", "Vi", "Caitlyn", "Lulu", "Kennen"] };
const G2 = { blueTeam: "TL", redTeam: "C9", blue: ["Syndra", "Sejuani", "Aphelios", "Nautilus", "Gnar"], red: ["Orianna", "Wukong", "Zeri", "Rakan", "Sion"] };

test("draft sequence is 20 actions: 10 bans + 10 picks", () => {
  assert.equal(DRAFT_SEQUENCE.length, 20);
  assert.equal(DRAFT_SEQUENCE.filter((a) => a.type === "ban").length, 10);
  assert.equal(DRAFT_SEQUENCE.filter((a) => a.type === "pick").length, 10);
  assert.equal(DRAFT_SEQUENCE.filter((a) => a.type === "ban" && a.side === "blue").length, 5);
  assert.equal(DRAFT_SEQUENCE.filter((a) => a.type === "pick" && a.side === "red").length, 5);
  // standard order: bans first, then picks interleaved
  assert.deepEqual(DRAFT_SEQUENCE.slice(0, 6).map((a) => a.type), ["ban", "ban", "ban", "ban", "ban", "ban"]);
});

test("game 1: nothing locked", () => {
  assert.equal(lockedChampions([], 0, "full").size, 0);
  assert.equal(championAvailability("Ahri", "C9", [], 0, "full").available, true);
});

test("full fearless: game-1 picks lock for BOTH teams in game 2", () => {
  const locked = lockedChampions([G1], 1, "full");
  assert.equal(locked.size, 10);
  for (const champ of [...G1.blue, ...G1.red]) {
    assert.equal(championAvailability(champ, "C9", [G1], 1, "full").available, false);
    assert.equal(championAvailability(champ, "TL", [G1], 1, "full").available, false);
  }
  assert.equal(championAvailability("Ahri", "C9", [G1], 1, "full").reason, "Picked in Game 1 — unavailable under Fearless Draft");
  // a fresh champion is still available
  assert.equal(championAvailability("Syndra", "TL", [G1], 1, "full").available, true);
});

test("full fearless: bans do NOT carry over", () => {
  // Ahri was banned in game 1 but never picked: it is NOT in the pick
  // history, so it stays available. The history only records picks.
  const history = [{ blueTeam: "C9", redTeam: "TL", blue: ["LeeSin", "Jinx", "Thresh", "Renekton", "Aatrox"], red: ["Azir", "Vi", "Caitlyn", "Lulu", "Kennen"] }];
  assert.equal(championAvailability("Ahri", "C9", history, 1, "full").available, true);
});

test("full fearless: pool shrinks 10 per game (BO5 game 5 = 40 locked)", () => {
  const h = [G1, G2];
  assert.equal(lockedChampions(h, 2, "full").size, 20);
  const stats = poolStats(h, 2, "full", 4);
  assert.equal(stats.locked, 20);
  assert.equal(stats.unavailable, 24); // 20 locked + 4 bans so far this game
  assert.equal(stats.remaining, CHAMPION_COUNT - 24);
  // game 5 of a BO5 after 4 games: 40 locked + 10 bans = 50 unavailable
  const four = [G1, G2,
    { blue: ["A", "B", "C", "D", "E"], red: ["F", "G", "H", "I", "J"] },
    { blue: ["K", "L", "M", "N", "O"], red: ["P", "Q", "R", "S", "T"] }];
  const s5 = poolStats(four, 4, "full", 10);
  assert.equal(s5.locked, 40);
  assert.equal(s5.unavailable, 50);
});

test("soft fearless: own picks lock only for the picking team", () => {
  assert.equal(championAvailability("Ahri", "C9", [G1], 1, "soft").available, false);
  assert.equal(championAvailability("Ahri", "TL", [G1], 1, "soft").available, true);
  // red's own pick is locked for red but free for blue
  assert.equal(championAvailability("Azir", "TL", [G1], 1, "soft").available, false);
  assert.equal(championAvailability("Azir", "C9", [G1], 1, "soft").available, true);
  // ...and the lock follows the TEAM, not the side: in game 2 the sides
  // swap (G2 has TL on blue), but Ahri is still locked for C9, not TL.
  assert.equal(championAvailability("Ahri", "C9", [G1, G2], 2, "soft").available, false);
  assert.equal(championAvailability("Ahri", "TL", [G1, G2], 2, "soft").available, true);
});

test("fearless off: everything available", () => {
  assert.equal(championAvailability("Ahri", "C9", [G1, G2], 2, "off").available, true);
  assert.equal(poolStats([G1, G2], 2, "off").locked, 0);
});

test("series formats", () => {
  assert.equal(winsNeeded("BO3"), 2);
  assert.equal(winsNeeded("BO5"), 3);
  assert.equal(maxGames("BO3"), 3);
  assert.equal(maxGames("BO5"), 5);
  assert.equal(FEARLESS_MODES.FULL, "full");
});
