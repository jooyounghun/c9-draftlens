/**
 * Tendency math — pure functions, no DOM.
 * All rates are computed from the precomputed GRID aggregates in
 * data/draft-tendencies.json. Every result carries its sample size so the
 * UI can always show "based on N games/series".
 */

// ---------------------------------------------------------------------------
// Basic rates
// ---------------------------------------------------------------------------

/** Pick rate of a champion for a team: share of the team's games. */
export function pickRate(team, champ) {
  const p = team.picks?.[champ];
  if (!p || !team.games) return { games: 0, rate: 0 };
  return { games: p.games, rate: p.games / team.games };
}

/** Ban rate of a champion for a team: share of the team's games. */
export function banRate(team, champ) {
  const b = team.bans?.[champ] ?? 0;
  if (!team.games) return { games: 0, rate: 0 };
  return { games: b, rate: b / team.games };
}

/** Top N picks/bans by count, with rates. */
export function topEntries(counts, totalGames, n = 5) {
  return Object.entries(counts || {})
    .map(([champ, c]) => {
      const games = typeof c === "number" ? c : c.games;
      return { champ, games, rate: totalGames ? games / totalGames : 0 };
    })
    .sort((a, b) => b.games - a.games || a.champ.localeCompare(b.champ))
    .slice(0, n);
}

/** Distinct champions a team has picked — pool depth. */
export function poolDepth(team) {
  return Object.keys(team.picks || {}).length;
}

/** First-pick priority: how often the team first-picks each champion in Game 1. */
export function firstPickPriority(team, n = 3) {
  const total = Object.values(team.firstPicks || {}).reduce((a, b) => a + b, 0);
  return topEntries(team.firstPicks, total, n);
}

// ---------------------------------------------------------------------------
// Game 1 vs later-game shifts (Fearless forces teams deeper into their pool)
// ---------------------------------------------------------------------------

/**
 * Champions whose pick rate rises in later games (game 2+) vs game 1.
 * Returns [{champ, g1Rate, laterRate, delta, g1Games, laterGames}] sorted by delta.
 */
export function laterGameRisers(team, n = 3, minLaterGames = 2) {
  const g1 = team.picksByGame?.["1"] || {};
  const later = {};
  for (const [gn, picks] of Object.entries(team.picksByGame || {})) {
    if (gn === "1") continue;
    for (const [champ, c] of Object.entries(picks)) {
      later[champ] = (later[champ] || 0) + (typeof c === "number" ? c : c.games);
    }
  }
  const g1Games = Object.values(g1).reduce((a, c) => a + (typeof c === "number" ? c : c.games), 0) / 5 || 0;
  const laterGames = Object.values(later).reduce((a, b) => a + b, 0) / 5 || 0;
  const champs = new Set([...Object.keys(g1), ...Object.keys(later)]);
  const out = [];
  for (const champ of champs) {
    const g1c = typeof g1[champ] === "number" ? g1[champ] : g1[champ]?.games || 0;
    const lc = later[champ] || 0;
    if (lc < minLaterGames) continue;
    const g1Rate = g1Games ? g1c / g1Games : 0;
    const laterRate = laterGames ? lc / laterGames : 0;
    out.push({ champ, g1Rate, laterRate, delta: laterRate - g1Rate, g1Games: g1c, laterGames: lc });
  }
  return out.sort((a, b) => b.delta - a.delta).slice(0, n);
}

// ---------------------------------------------------------------------------
// "How to win" cards — every card is a data-backed claim with its sample size
// ---------------------------------------------------------------------------

/**
 * Build counter-strategy cards for a team. Each card: {title, body, evidence}.
 * Rules (all computed, never invented):
 *  1. First-pick habit: their most first-picked champion in Game 1.
 *  2. Most banned: the champion they ban most — they fear it most.
 *  3. Later-game riser: a champion they lean on more as Fearless shrinks pools.
 *  4. Weakest comfort pick: their most-picked champion with the lowest win
 *     rate (min 3 games) — let them have it.
 *  5. Macro: first-dragon rate (if the dataset has it).
 */
export function howToWinCards(team) {
  const cards = [];
  const total = team.games || 0;

  const fp = firstPickPriority(team, 1)[0];
  if (fp && fp.games >= 2) {
    cards.push({
      title: `Ban ${fp.champ} early in Game 1`,
      body: `${team.name} first-picks ${fp.champ} in ${Math.round(fp.rate * 100)}% of their Game 1s. Removing it forces them off their comfort opener.`,
      evidence: `First-picked ${fp.games}× in Game 1 (of ${total} games)`,
    });
  }

  const topBan = topEntries(team.bans, total, 1)[0];
  if (topBan && topBan.games >= 2) {
    cards.push({
      title: `They fear ${topBan.champ} — consider taking it`,
      body: `${team.name} bans ${topBan.champ} in ${Math.round(topBan.rate * 100)}% of games. If it fits your comp, first-picking it turns their fear into your weapon.`,
      evidence: `Banned ${topBan.games}× in ${total} games`,
    });
  }

  const riser = laterGameRisers(team, 1)[0];
  if (riser && riser.delta > 0.05) {
    cards.push({
      title: `Save a ${riser.champ} answer for Game 3+`,
      body: `As Fearless shrinks the pool, ${team.name} leans on ${riser.champ} more (${Math.round(riser.g1Rate * 100)}% in Game 1 → ${Math.round(riser.laterRate * 100)}% in later games). Keep a counter-pick in reserve.`,
      evidence: `Picked ${riser.laterGames}× in later games vs ${riser.g1Games}× in Game 1`,
    });
  }

  const comfort = Object.entries(team.picks || {})
    .map(([champ, c]) => ({ champ, games: c.games, wins: c.wins, rate: c.games ? c.wins / c.games : 0 }))
    .filter((p) => p.games >= 3)
    .sort((a, b) => a.rate - b.rate || b.games - a.games)[0];
  if (comfort && comfort.rate < 0.5) {
    cards.push({
      title: `Let them have ${comfort.champ}`,
      body: `${team.name} keeps picking ${comfort.champ} (${comfort.games}×) but only wins ${Math.round(comfort.rate * 100)}% of those games. Don't waste a ban on it.`,
      evidence: `${comfort.wins}W–${comfort.games - comfort.wins}L in ${comfort.games} games`,
    });
  }

  const fd = team.objectives?.firstDragon;
  if (fd && fd.games >= 5) {
    const rate = fd.taken / fd.games;
    cards.push({
      title: rate >= 0.55 ? "Contest the first dragon" : "Trade the first dragon",
      body: rate >= 0.55
        ? `${team.name} secures the first dragon in ${Math.round(rate * 100)}% of games — draft early-dragon control or plan a cross-map trade.`
        : `${team.name} only takes the first dragon in ${Math.round(rate * 100)}% of games — you can usually secure it and play around the bot side.`,
      evidence: `First dragon in ${fd.taken} of ${fd.games} games`,
    });
  }

  return cards;
}

// ---------------------------------------------------------------------------
// Live draft win-rate estimate — HONEST historical estimate, not a model
// ---------------------------------------------------------------------------

/**
 * Estimate a team's win rate for the current (possibly partial) draft from
 * the GLOBAL historical per-champion win rates in the dataset.
 * Method: mean of the picked champions' historical win rates; unpicked
 * slots count as 50% (league average). Sample size = the smallest games
 * count among the picked champions (0 if none picked yet).
 *
 * @param {string[]} picks champion DISPLAY names picked so far (0-5) —
 *   the global rates table is keyed by display name, not champion id, so
 *   callers must map ids to names first (see app.js renderWinRate)
 * @param {object} globalRates {champ display name: {games, wins, rate}}
 * @returns {{estimate: number|null, sample: number, note: string}}
 */
export function draftWinRateEstimate(picks, globalRates) {
  if (!picks || picks.length === 0) {
    return { estimate: null, sample: 0, note: "Pick a champion to see the estimate." };
  }
  let sum = 0;
  let sample = Infinity;
  let counted = 0;
  for (const champ of picks) {
    const r = globalRates?.[champ];
    if (r && r.games >= 3) {
      sum += r.rate;
      sample = Math.min(sample, r.games);
      counted += 1;
    } else {
      sum += 0.5; // unknown / tiny sample: league average, not a guess
      if (r) sample = Math.min(sample, r.games);
    }
  }
  // 5 slots: picked champions contribute their rate (or 50% on tiny sample),
  // each unpicked slot counts as 50% (league average).
  const estimate = (sum + 0.5 * (5 - picks.length)) / 5;
  return {
    estimate,
    sample: sample === Infinity ? 0 : sample,
    note: `Historical estimate: mean win rate of the picked champions across ${counted} champion(s) with data, unpicked slots at league average (50%). Not a prediction model.`,
  };
}

/** Format a 0-1 rate as a percentage string. */
export function pct(rate) {
  return `${Math.round(rate * 100)}%`;
}
