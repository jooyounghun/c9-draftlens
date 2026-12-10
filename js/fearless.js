/**
 * Fearless Draft rule module — pure logic, no DOM.
 *
 * Verified semantics (2025–2026 tier-1 standard, LCK/LTA/LEC/LCS, First Stand,
 * MSI, Worlds 2025 & 2026 — "Full" / "Hard" Fearless):
 *   - A champion PICKED in an earlier game of a series cannot be picked again
 *     by EITHER team for the rest of the series.
 *   - BANS do NOT carry over. Every game has the normal 10 fresh bans
 *     (5 per team). A champion banned but never picked is available next game.
 *   - Pool shrink (Full Fearless): 10 champions locked after Game 1, 20 after
 *     Game 2, 30 after Game 3, 40 after Game 4 — plus that game's 10 fresh bans.
 *   - Rules reset when the series ends; Fearless never applies to Bo1.
 *
 * "Soft" Fearless (LPL 2024 variant, NOT the current standard) is supported
 * as a configurable option: a champion is locked only for the team that
 * picked it; the opponent may still pick it once.
 *
 * Standard tournament draft sequence (20 actions per game, since 2017):
 *   Ban phase 1:  B R B R B R        (3 bans per team)
 *   Pick phase 1: B R R B B R        (3 picks per team)
 *   Ban phase 2:  R B R B            (2 bans per team)
 *   Pick phase 2: R B B R            (2 picks per team)
 * Total: 10 bans + 10 picks.
 */

// ---------------------------------------------------------------------------
// Config
// ---------------------------------------------------------------------------

export const FEARLESS_MODES = Object.freeze({
  FULL: "full", // 2025-2026 standard: pick locks the champion for both teams
  SOFT: "soft", // LPL 2024 variant: pick locks it only for the picking team
  OFF: "off", // standard draft, no carry-over
});

/** Total champions in the game (Data Dragon 16.24.1 roster size). */
export const CHAMPION_COUNT = 173;

/** The 20-action tournament draft sequence. `side` is "blue" | "red". */
export const DRAFT_SEQUENCE = Object.freeze([
  { type: "ban", side: "blue" },
  { type: "ban", side: "red" },
  { type: "ban", side: "blue" },
  { type: "ban", side: "red" },
  { type: "ban", side: "blue" },
  { type: "ban", side: "red" },
  { type: "pick", side: "blue" },
  { type: "pick", side: "red" },
  { type: "pick", side: "red" },
  { type: "pick", side: "blue" },
  { type: "pick", side: "blue" },
  { type: "pick", side: "red" },
  { type: "ban", side: "red" },
  { type: "ban", side: "blue" },
  { type: "ban", side: "red" },
  { type: "ban", side: "blue" },
  { type: "pick", side: "red" },
  { type: "pick", side: "blue" },
  { type: "pick", side: "blue" },
  { type: "pick", side: "red" },
]);

// ---------------------------------------------------------------------------
// Fearless pool logic
// ---------------------------------------------------------------------------

/**
 * A series' pick history: array of games, each game is
 *   { blueTeam: string, redTeam: string,
 *     blue: [champId, ...5 picks], red: [champId, ...5 picks] }
 * Bans are intentionally NOT part of the history — bans never carry over.
 * Team NAMES (not sides) are recorded because sides can swap between games;
 * Soft Fearless locks per team, so the lock key must follow the team.
 *
 * @param {Array} history completed games
 * @param {number} gameIndex 0-based index of the game being drafted
 * @param {"full"|"soft"|"off"} mode
 * @returns {Map<string, {game: number, team: string}>}
 *   champion id (full) or "team:champion" (soft) -> the game (1-based) and
 *   team that locked it
 */
export function lockedChampions(history, gameIndex, mode = FEARLESS_MODES.FULL) {
  const locked = new Map();
  if (mode === FEARLESS_MODES.OFF) return locked;
  for (let g = 0; g < Math.min(gameIndex, history.length); g++) {
    const game = history[g];
    for (const side of ["blue", "red"]) {
      const team = side === "blue" ? game.blueTeam : game.redTeam;
      for (const champ of game[side] || []) {
        if (mode === FEARLESS_MODES.FULL) {
          if (!locked.has(champ)) locked.set(champ, { game: g + 1, team });
        } else {
          // soft: lock is per-team, keyed by team name so side swaps don't
          // confuse who actually picked the champion.
          locked.set(`${team}:${champ}`, { game: g + 1, team });
        }
      }
    }
  }
  return locked;
}

/**
 * Is a champion available for a team to PICK in a given game?
 * (Bans are never subject to Fearless — a locked champion cannot be picked,
 * and banning a locked champion is pointless, so the UI disables both.)
 *
 * @param {string} champId
 * @param {string} team the team asking (team NAME; sides can swap between games)
 * @param {Array} history completed games (see lockedChampions)
 * @param {number} gameIndex 0-based game being drafted
 * @param {"full"|"soft"|"off"} mode
 * @returns {{available: boolean, reason: string|null}}
 */
export function championAvailability(champId, team, history, gameIndex, mode = FEARLESS_MODES.FULL) {
  if (mode === FEARLESS_MODES.OFF) return { available: true, reason: null };
  const locked = lockedChampions(history, gameIndex, mode);
  if (mode === FEARLESS_MODES.FULL) {
    const hit = locked.get(champId);
    if (hit) {
      return {
        available: false,
        reason: `Picked in Game ${hit.game} — unavailable under Fearless Draft`,
      };
    }
    return { available: true, reason: null };
  }
  // soft: only the picking team's own picks lock it for them
  const hit = locked.get(`${team}:${champId}`);
  if (hit) {
    return {
      available: false,
      reason: `Picked by your team in Game ${hit.game} — unavailable under Soft Fearless`,
    };
  }
  return { available: true, reason: null };
}

/**
 * Pool statistics for the draft board header / banner.
 * @returns {{locked: number, bansThisGame: number, unavailable: number, remaining: number}}
 */
export function poolStats(history, gameIndex, mode = FEARLESS_MODES.FULL, bansThisGame = 0) {
  const locked = lockedChampions(history, gameIndex, mode);
  const lockedCount = mode === FEARLESS_MODES.FULL ? locked.size : new Set([...locked.keys()].map((k) => k.split(":")[1])).size;
  const unavailable = lockedCount + bansThisGame;
  return {
    locked: lockedCount,
    bansThisGame,
    unavailable,
    remaining: Math.max(0, CHAMPION_COUNT - unavailable),
  };
}

/** Games needed to win a series format. */
export function winsNeeded(format) {
  return format === "BO5" ? 3 : 2;
}

/** Maximum games in a series format. */
export function maxGames(format) {
  return format === "BO5" ? 5 : 3;
}
