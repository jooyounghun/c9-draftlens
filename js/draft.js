/**
 * Draft state machine — pure logic, no DOM.
 * Drives one best-of series: the 20-action tournament draft per game,
 * Fearless carry-over between games, side selection, undo, and series score.
 */
import { DRAFT_SEQUENCE, championAvailability, winsNeeded, maxGames, FEARLESS_MODES } from "./fearless.js";

/**
 * Create a fresh series.
 * @param {object} opts
 * @param {"BO3"|"BO5"} opts.format
 * @param {"full"|"soft"|"off"} opts.fearless
 * @param {string} opts.blueTeam name of the team on blue side in game 1
 * @param {string} opts.redTeam name of the team on red side in game 1
 * @param {"alternate"|"winner"|"loser"} opts.sideRule who gets blue side from game 2 on:
 *   "alternate" = sides swap every game (demo default), "winner"/"loser" = that
 *   side of the previous game picks blue next game (pro standard is loser picks).
 */
export function createSeries({ format = "BO3", fearless = FEARLESS_MODES.FULL, blueTeam = "Blue", redTeam = "Red", sideRule = "alternate" } = {}) {
  return {
    format,
    fearless,
    sideRule,
    teams: { blue: blueTeam, red: redTeam },
    initialTeams: { blue: blueTeam, red: redTeam },
    gameIndex: 0, // 0-based game being drafted
    games: [], // completed games: {blueTeam, redTeam, bluePicks, redPicks, blueBans, redBans, winner, winnerName}
    current: freshGame(),
    winner: null, // series winner team name once decided
  };
}

function freshGame() {
  return {
    step: 0, // index into DRAFT_SEQUENCE
    bluePicks: [],
    redPicks: [],
    blueBans: [],
    redBans: [],
    actions: [], // [{type, side, champ}]
    done: false,
  };
}

/** The action the draft is waiting for, or null when the game draft is done. */
export function currentAction(series) {
  if (series.current.done) return null;
  return DRAFT_SEQUENCE[series.current.step];
}

/** All champions picked in completed games, in the shape fearless.js expects. */
export function pickHistory(series) {
  return series.games.map((g) => ({
    blueTeam: g.blueTeam,
    redTeam: g.redTeam,
    blue: g.bluePicks,
    red: g.redPicks,
  }));
}

/**
 * Try to apply a champion to the current draft step.
 * @returns {{ok: boolean, error?: string}}
 */
export function applyChampion(series, champId) {
  const game = series.current;
  if (game.done) return { ok: false, error: "This game's draft is complete." };
  const action = DRAFT_SEQUENCE[game.step];
  const history = pickHistory(series);
  const actingTeam = series.teams[action.side];

  if (action.type === "pick") {
    const check = championAvailability(champId, actingTeam, history, series.gameIndex, series.fearless);
    if (!check.available) return { ok: false, error: check.reason };
    // Within one game a champion is unique: picked by either team, or banned
    // earlier in this game, it cannot be picked.
    if (game.bluePicks.includes(champId) || game.redPicks.includes(champId)) {
      return { ok: false, error: "Already picked this game." };
    }
    if (game.blueBans.includes(champId) || game.redBans.includes(champId)) {
      return { ok: false, error: "Banned this game — cannot be picked." };
    }
    const picks = action.side === "blue" ? game.bluePicks : game.redPicks;
    picks.push(champId);
  } else {
    const allBans = [...game.blueBans, ...game.redBans];
    if (allBans.includes(champId)) return { ok: false, error: "Already banned this game." };
    if (game.bluePicks.includes(champId) || game.redPicks.includes(champId)) {
      return { ok: false, error: "Already picked this game — cannot be banned." };
    }
    // Banning a Fearless-locked champion is pointless — it is already
    // unavailable — so block it with the reason instead of wasting a ban.
    const check = championAvailability(champId, actingTeam, history, series.gameIndex, series.fearless);
    if (!check.available) return { ok: false, error: `${check.reason} — banning it wastes a ban.` };
    const bans = action.side === "blue" ? game.blueBans : game.redBans;
    bans.push(champId);
  }

  game.actions.push({ type: action.type, side: action.side, champ: champId });
  game.step += 1;
  if (game.step >= DRAFT_SEQUENCE.length) game.done = true;
  return { ok: true };
}

/** Undo the last draft action in the current game. */
export function undo(series) {
  const game = series.current;
  if (game.actions.length === 0) return { ok: false, error: "Nothing to undo." };
  const last = game.actions.pop();
  if (last.type === "pick") {
    const picks = last.side === "blue" ? game.bluePicks : game.redPicks;
    picks.splice(picks.indexOf(last.champ), 1);
  } else {
    const bans = last.side === "blue" ? game.blueBans : game.redBans;
    bans.splice(bans.indexOf(last.champ), 1);
  }
  game.step -= 1;
  game.done = false;
  return { ok: true };
}

/** Reset only the current game's draft (keeps completed games + series score). */
export function resetGame(series) {
  series.current = freshGame();
}

/** Reset the whole series (keeps format/fearless/teams, restores game-1 sides). */
export function resetSeries(series) {
  series.gameIndex = 0;
  series.games = [];
  series.teams = { ...series.initialTeams };
  series.current = freshGame();
  series.winner = null;
}

/**
 * Record the winner of the completed game draft and advance to the next game.
 * @param {"blue"|"red"} winnerSide
 * @returns {{ok: boolean, error?: string, seriesWinner?: string}}
 */
export function finishGame(series, winnerSide) {
  const game = series.current;
  if (!game.done) return { ok: false, error: "Finish the draft before recording a winner." };
  const winnerName = series.teams[winnerSide];
  series.games.push({
    blueTeam: series.teams.blue,
    redTeam: series.teams.red,
    bluePicks: [...game.bluePicks],
    redPicks: [...game.redPicks],
    blueBans: [...game.blueBans],
    redBans: [...game.redBans],
    winner: winnerSide,
    winnerName,
  });
  // Count wins by TEAM NAME, not side: sides can swap between games, so
  // comparing winner sides across games would undercount.
  const wins = series.games.filter((g) => g.winnerName === winnerName).length;
  if (wins >= winsNeeded(series.format)) {
    series.winner = winnerName;
    return { ok: true, seriesWinner: winnerName };
  }
  if (series.gameIndex + 1 >= maxGames(series.format)) {
    // Should not happen in a valid series (someone reaches the win threshold
    // first), but guard anyway.
    series.winner = winnerName;
    return { ok: true, seriesWinner: winnerName };
  }
  series.gameIndex += 1;
  // Side selection for the next game.
  if (series.sideRule === "alternate") {
    const tmp = series.teams.blue;
    series.teams.blue = series.teams.red;
    series.teams.red = tmp;
  } else if (series.sideRule === "loser") {
    const loserSide = winnerSide === "blue" ? "red" : "blue";
    if (loserSide === "red") {
      const tmp = series.teams.blue;
      series.teams.blue = series.teams.red;
      series.teams.red = tmp;
    }
    // loser already blue -> no swap
  } else if (series.sideRule === "winner") {
    if (winnerSide === "red") {
      const tmp = series.teams.blue;
      series.teams.blue = series.teams.red;
      series.teams.red = tmp;
    }
  }
  series.current = freshGame();
  return { ok: true };
}

/** Series score keyed by team name, e.g. {"Cloud9 Kia": 1, "Team Liquid": 0}. */
export function seriesScore(series) {
  const score = {};
  for (const g of series.games) {
    score[g.winnerName] = (score[g.winnerName] || 0) + 1;
  }
  return score;
}
