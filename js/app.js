/**
 * C9 DraftLens — UI controller.
 * Static single-page app: no framework, no login, deterministic demo state
 * (state lives in memory and resets on refresh).
 *
 * Data: data/champions.json (Riot Data Dragon 16.24.1) and
 * data/draft-tendencies.json (aggregates computed by tools/precompute.py
 * from the GRID LoL feeds + meta CSVs — every number carries its sample).
 */
import { championAvailability, poolStats } from "./fearless.js";
import { topEntries, poolDepth, firstPickPriority, laterGameRisers, howToWinCards, draftWinRateEstimate, pct } from "./tendencies.js";
import { createSeries, currentAction, applyChampion, undo, resetGame, resetSeries, finishGame, seriesScore, pickHistory } from "./draft.js";

// Draft.js is the state machine, fearless.js the rules.
const newSeries = createSeries;

const $ = (id) => document.getElementById(id);
const DD_VERSION = "16.24.1";
const iconUrl = (champId) => `https://ddragon.leagueoflegends.com/cdn/${DD_VERSION}/img/champion/${champId}.png`;

let CHAMPIONS = [];          // [{id, name, tags}]
let CHAMP_BY_ID = new Map();
let TENDENCIES = null;       // parsed draft-tendencies.json
let TEAMS = [];              // [{id, name, ...}] from tendencies
let series = null;
let roleFilter = "All";
let searchText = "";
let toastTimer = null;

const ROLES = ["All", "Assassin", "Fighter", "Mage", "Marksman", "Support", "Tank"];

// ---------------------------------------------------------------------------
// Data loading
// ---------------------------------------------------------------------------

async function loadData() {
  const [champs, tend] = await Promise.all([
    fetch("data/champions.json").then((r) => r.json()),
    fetch("data/draft-tendencies.json").then((r) => r.json()),
  ]);
  CHAMPIONS = champs.champions;
  CHAMP_BY_ID = new Map(CHAMPIONS.map((c) => [c.id, c]));
  TENDENCIES = tend;
  TEAMS = Object.values(tend.teams).sort((a, b) => b.games - a.games);
  $("data-source").textContent =
    `GRID pro data: ${tend.meta.seriesAnalyzed} series · ${tend.meta.gamesAnalyzed} games · 2025–26 · ` +
    `champions: Data Dragon v${champs.version}`;
  $("about-data").textContent =
    `All tendency numbers come from the official GRID dataset (Cloud9 x JetBrains starter repo), ` +
    `2025–26 seasons — ${tend.meta.seriesAnalyzed} series, ${tend.meta.gamesAnalyzed} games. ` +
    `Picks and wins are cross-checked against the meta tables; every number shows its sample size. ` +
    `Champion icons: Riot Data Dragon CDN (v${champs.version}).`;
}

// ---------------------------------------------------------------------------
// Setup
// ---------------------------------------------------------------------------

function selectedTeams() {
  return { a: $("team-a").value, b: $("team-b").value };
}

function teamById(id) {
  return TEAMS.find((t) => t.id === id);
}

function setupSeries() {
  const { a, b } = selectedTeams();
  const format = document.querySelector("#format-seg .seg-btn.active").dataset.format;
  const fearless = document.querySelector("#fearless-seg .seg-btn.active").dataset.mode;
  const sideRule = document.querySelector("#side-seg .seg-btn.active").dataset.side;
  const teamA = teamById(a);
  const teamB = teamById(b);
  series = newSeries({ format, fearless, blueTeam: teamA.name, redTeam: teamB.name, sideRule });
  renderAll();
}

function fillTeamSelects() {
  for (const sel of [$("team-a"), $("team-b")]) {
    sel.innerHTML = "";
    for (const t of TEAMS) {
      const opt = document.createElement("option");
      opt.value = t.id;
      opt.textContent = `${t.name} (${t.games} games)`;
      sel.appendChild(opt);
    }
  }
  const c9 = TEAMS.find((t) => t.name === "Cloud9 Kia");
  if (c9) $("team-a").value = c9.id;
  const firstOpponent = TEAMS.find((t) => t.name !== "Cloud9 Kia");
  if (firstOpponent) $("team-b").value = firstOpponent.id;
}

function buildRoleFilters() {
  const wrap = $("role-filters");
  wrap.innerHTML = "";
  for (const role of ROLES) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "role-btn" + (role === roleFilter ? " active" : "");
    btn.textContent = role;
    btn.addEventListener("click", () => {
      roleFilter = role;
      buildRoleFilters();
      renderGrid();
    });
    wrap.appendChild(btn);
  }
}

// ---------------------------------------------------------------------------
// Rendering
// ---------------------------------------------------------------------------

function renderAll() {
  renderScoreboard();
  renderBoard();
  renderGrid();
  renderScouting();
  renderWinRate();
}

function renderScoreboard() {
  const score = seriesScore(series);
  const names = Object.keys(score);
  $("score-blue").querySelector(".score-name").textContent = series.teams.blue;
  $("score-red").querySelector(".score-name").textContent = series.teams.red;
  $("score-blue").querySelector(".score-num").textContent = score[series.teams.blue] ?? 0;
  $("score-red").querySelector(".score-num").textContent = score[series.teams.red] ?? 0;
  const wins = series.format === "BO5" ? 3 : 2;
  $("score-line").textContent = series.winner
    ? `${series.winner} wins the series`
    : `First to ${wins} · ${series.format} · ${series.fearless === "full" ? "Full Fearless" : series.fearless === "soft" ? "Soft Fearless" : "No Fearless"}`;
  $("game-line").textContent = series.winner ? "Series complete" : `Game ${series.gameIndex + 1} of ${series.format === "BO5" ? 5 : 3}`;
  const stats = poolStats(pickHistory(series), series.gameIndex, series.fearless, series.current.blueBans.length + series.current.redBans.length);
  $("pool-banner").textContent = series.fearless === "off"
    ? `Champion pool: ${stats.remaining} available (Fearless off — no carry-over)`
    : `Fearless: ${stats.locked} champions locked from earlier games · ${stats.bansThisGame} banned this game · ${stats.remaining} of 173 available`;
  const wb = $("winner-banner");
  if (series.winner) {
    wb.classList.remove("hidden");
    wb.textContent = `🏆 ${series.winner} wins the series ${score[series.winner] ?? ""}–${Math.max(...Object.values(score).filter((v) => v !== score[series.winner]), 0)} — start a new series from the setup above.`;
  } else {
    wb.classList.add("hidden");
  }
}

function slotEl(champId, kind) {
  const div = document.createElement("div");
  div.className = `slot ${kind === "ban" ? "ban-slot" : ""}`;
  if (champId) {
    const champ = CHAMP_BY_ID.get(champId);
    const img = document.createElement("img");
    img.src = iconUrl(champId);
    img.alt = champ ? champ.name : champId;
    div.appendChild(img);
    const name = document.createElement("div");
    name.className = "slot-name";
    name.textContent = champ ? champ.name : champId;
    div.appendChild(name);
  }
  return div;
}

function fillSlots(el, ids, count, kind) {
  el.innerHTML = "";
  for (let i = 0; i < count; i++) el.appendChild(slotEl(ids[i] || null, kind));
}

function renderBoard() {
  const game = series.current;
  $("blue-label").textContent = `Blue — ${series.teams.blue}`;
  $("red-label").textContent = `Red — ${series.teams.red}`;
  fillSlots($("blue-bans"), game.blueBans, 5, "ban");
  fillSlots($("red-bans"), game.redBans, 5, "ban");
  fillSlots($("blue-picks"), game.bluePicks, 5, "pick");
  fillSlots($("red-picks"), game.redPicks, 5, "pick");

  $("draft-step").textContent = `Game ${series.gameIndex + 1} · ${game.step}/20`;
  const action = currentAction(series);
  const turn = $("turn-line");
  if (series.winner) {
    turn.innerHTML = `Series complete — <strong>${series.winner}</strong> takes it.`;
  } else if (!action) {
    turn.textContent = "Draft complete — record the game winner below.";
  } else {
    const team = series.teams[action.side];
    const sideClass = action.side === "blue" ? "side-blue" : "side-red";
    turn.innerHTML = `Game ${series.gameIndex + 1} — <span class="${sideClass}">${team} (${action.side})</span> ${action.type}s · step ${game.step + 1} of 20`;
  }
  $("undo-btn").disabled = game.actions.length === 0 || !!series.winner;
  $("record-winner").classList.toggle("hidden", !game.done || !!series.winner);
  if (game.done && !series.winner) {
    $("win-blue").textContent = `${series.teams.blue} won`;
    $("win-red").textContent = `${series.teams.red} won`;
  }
}

function tileState(champId) {
  const game = series.current;
  const history = pickHistory(series);
  if (series.winner || game.done) return { disabled: true, reason: "Draft is over." };
  if (game.bluePicks.includes(champId) || game.redPicks.includes(champId)) {
    return { disabled: true, reason: "Already picked this game.", cls: "picked" };
  }
  if (game.blueBans.includes(champId) || game.redBans.includes(champId)) {
    return { disabled: true, reason: "Already banned this game.", cls: "banned" };
  }
  const action = currentAction(series);
  const team = series.teams[action.side];
  const check = championAvailability(champId, team, history, series.gameIndex, series.fearless);
  if (!check.available) return { disabled: true, reason: check.reason, cls: "locked" };
  return { disabled: false, reason: null, cls: "" };
}

function renderGrid() {
  const grid = $("champ-grid");
  grid.innerHTML = "";
  const q = searchText.trim().toLowerCase();
  const list = CHAMPIONS.filter((c) => {
    if (roleFilter !== "All" && !c.tags.includes(roleFilter)) return false;
    if (q && !c.name.toLowerCase().includes(q)) return false;
    return true;
  });
  for (const champ of list) {
    const st = tileState(champ.id);
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = `champ-tile ${st.cls || ""}`;
    btn.disabled = st.disabled;
    btn.title = st.reason || `${champ.name} — ${champ.tags.join(" / ")}`;
    const img = document.createElement("img");
    img.src = iconUrl(champ.id);
    img.alt = champ.name;
    img.loading = "lazy";
    const name = document.createElement("div");
    name.className = "tile-name";
    name.textContent = champ.name;
    btn.appendChild(img);
    btn.appendChild(name);
    btn.addEventListener("click", () => onChampionClick(champ.id));
    grid.appendChild(btn);
  }
  $("grid-count").textContent = `Showing ${list.length} of ${CHAMPIONS.length} champions` +
    (series.fearless !== "off" ? ` · greyed-out tiles are locked by Fearless Draft or already used this game.` : ".");
}

function renderScouting() {
  const opp = teamById($("team-b").value);
  const ours = teamById($("team-a").value);
  if (!opp) return;
  $("opp-sample").textContent =
    `${opp.name} — based on ${opp.series} series, ${opp.games} games (LCS, 2025–26). ` +
    `Record ${opp.wins}W–${opp.games - opp.wins}L. Pool depth: ${poolDepth(opp)} champions.`;
  renderStatList($("opp-picks"), topEntries(opp.picks, opp.games, 5), (e) => {
    const w = opp.picks[e.champ];
    return `${e.champ} — ${e.games}× (${pct(e.rate)}) · ${w.wins}W–${w.games - w.wins}L`;
  });
  renderStatList($("opp-bans"), topEntries(opp.bans, opp.games, 5), (e) => `${e.champ} — banned ${e.games}× (${pct(e.rate)})`);
  renderStatList($("opp-first"), firstPickPriority(opp, 3), (e) => `${e.champ} — first-picked ${e.games}× (${pct(e.rate)})`);
  const risers = laterGameRisers(opp, 3);
  renderStatList($("opp-shift"), risers, (e) =>
    `${e.champ} — ${pct(e.g1Rate)} in Game 1 → ${pct(e.laterRate)} in later games (${e.laterGames} picks)`);
  if (!risers.length) $("opp-shift").innerHTML = `<li class="empty">No clear Game 1 → later shift (sample too small).</li>`;
  $("opp-depth").textContent = `Pool depth: ${poolDepth(opp)} distinct champions picked in ${opp.games} games.`;

  // How-to-win cards
  const cards = howToWinCards(opp);
  const wrap = $("howto-cards");
  wrap.innerHTML = "";
  if (!cards.length) {
    wrap.innerHTML = `<p class="stat-note">Not enough data to build counter-strategy cards for this opponent.</p>`;
  }
  for (const c of cards) {
    const div = document.createElement("div");
    div.className = "howto-card";
    div.innerHTML = `<h4></h4><p></p><p class="evidence"></p>`;
    div.querySelector("h4").textContent = c.title;
    div.querySelector("p").textContent = c.body;
    div.querySelector(".evidence").textContent = "Evidence: " + c.evidence;
    wrap.appendChild(div);
  }

  // Macro tab
  $("macro-opp-name").textContent = opp.name;
  $("macro-our-name").textContent = ours ? ours.name : "—";
  const rows = [
    ["First blood", "firstBlood"],
    ["First dragon", "firstDragon"],
    ["First herald", "firstHerald"],
    ["First baron", "firstBaron"],
    ["First tower", "firstTower"],
  ];
  const body = $("macro-body");
  body.innerHTML = "";
  for (const [label, key] of rows) {
    const tr = document.createElement("tr");
    const fmt = (t) => {
      const o = t.objectives?.[key];
      if (!o || !o.games) return "—";
      return `${o.taken}/${o.games} (${pct(o.taken / o.games)})`;
    };
    tr.innerHTML = `<td></td><td class="num"></td><td class="num"></td>`;
    tr.children[0].textContent = label;
    tr.children[1].textContent = fmt(opp);
    tr.children[2].textContent = ours ? fmt(ours) : "—";
    body.appendChild(tr);
  }
}

function renderStatList(el, entries, fmt) {
  el.innerHTML = "";
  if (!entries.length) {
    el.innerHTML = `<li class="empty">No data.</li>`;
    return;
  }
  for (const e of entries) {
    const li = document.createElement("li");
    li.textContent = fmt(e);
    el.appendChild(li);
  }
}

function renderWinRate() {
  const game = series.current;
  // draftWinRateEstimate looks up the NAME-keyed global win-rate table, but
  // the draft state stores champion IDs — map to display names first, so
  // champions whose ID differs from their name (Xin Zhao, Miss Fortune,
  // Lee Sin, ...) use their real rate instead of the 50% fallback.
  const toNames = (ids) => ids.map((id) => CHAMP_BY_ID.get(id)?.name || id);
  const blue = draftWinRateEstimate(toNames(game.bluePicks), TENDENCIES.globalChampionWinRates);
  const red = draftWinRateEstimate(toNames(game.redPicks), TENDENCIES.globalChampionWinRates);
  const fmtSide = (el, team, est) => {
    el.innerHTML = "";
    const name = document.createElement("div");
    name.textContent = team;
    const val = document.createElement("strong");
    val.textContent = est.estimate === null ? "—" : pct(est.estimate);
    const note = document.createElement("div");
    note.className = "wr-note";
    note.style.textAlign = "left";
    note.textContent = est.estimate === null
      ? "No picks yet."
      : `Based on ${est.sample}+ pro games per champion (2025–26).`;
    el.appendChild(name);
    el.appendChild(val);
    el.appendChild(note);
  };
  fmtSide($("wr-blue"), series.teams.blue, blue);
  fmtSide($("wr-red"), series.teams.red, red);
}

// ---------------------------------------------------------------------------
// Actions
// ---------------------------------------------------------------------------

function showToast(msg) {
  const t = $("toast");
  t.textContent = msg;
  t.classList.remove("hidden");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.add("hidden"), 4500);
}

function onChampionClick(champId) {
  const res = applyChampion(series, champId);
  if (!res.ok) {
    showToast(res.error);
    return;
  }
  renderAll();
}

function buildSummary() {
  const { a, b } = selectedTeams();
  const opp = teamById(b);
  const ours = teamById(a);
  const score = seriesScore(series);
  const lines = [];
  lines.push(`C9 DraftLens — Series draft plan`);
  lines.push(`${ours.name} vs ${opp.name} — ${series.format}, ${series.fearless === "full" ? "Full Fearless" : series.fearless === "soft" ? "Soft Fearless" : "Standard draft"}`);
  const scoreLine = Object.entries(score).map(([n, s]) => `${n} ${s}`).join(" – ");
  lines.push(`Score: ${scoreLine || "0–0"}${series.winner ? ` — ${series.winner} wins the series` : ""}`);
  lines.push("");
  series.games.forEach((g, i) => {
    lines.push(`Game ${i + 1} (${g.blueTeam} blue):`);
    lines.push(`  Bans — ${g.blueTeam}: ${g.blueBans.map((c) => CHAMP_BY_ID.get(c)?.name || c).join(", ")}`);
    lines.push(`  Bans — ${g.redTeam}: ${g.redBans.map((c) => CHAMP_BY_ID.get(c)?.name || c).join(", ")}`);
    lines.push(`  Picks — ${g.blueTeam}: ${g.bluePicks.map((c) => CHAMP_BY_ID.get(c)?.name || c).join(", ")}`);
    lines.push(`  Picks — ${g.redTeam}: ${g.redPicks.map((c) => CHAMP_BY_ID.get(c)?.name || c).join(", ")}`);
    lines.push(`  Winner: ${g.winnerName}`);
  });
  const g = series.current;
  if (g.step > 0 && !series.winner) {
    lines.push(`Game ${series.gameIndex + 1} (in progress, ${g.step}/20):`);
    lines.push(`  Picks — ${series.teams.blue}: ${g.bluePicks.map((c) => CHAMP_BY_ID.get(c)?.name || c).join(", ") || "—"}`);
    lines.push(`  Picks — ${series.teams.red}: ${g.redPicks.map((c) => CHAMP_BY_ID.get(c)?.name || c).join(", ") || "—"}`);
  }
  lines.push("");
  lines.push(`Opponent tendencies (${opp.name}, ${opp.series} series, ${opp.games} games):`);
  for (const e of topEntries(opp.picks, opp.games, 3)) {
    lines.push(`  - Picks ${e.champ} ${e.games}× (${pct(e.rate)})`);
  }
  for (const e of topEntries(opp.bans, opp.games, 3)) {
    lines.push(`  - Bans ${e.champ} ${e.games}× (${pct(e.rate)})`);
  }
  lines.push("");
  lines.push(`How to win:`);
  for (const c of howToWinCards(opp)) {
    lines.push(`  - ${c.title} (${c.evidence})`);
  }
  lines.push("");
  lines.push(`Data: GRID pro matches 2025–26 (Cloud9 x JetBrains starter repo). Win-rate figures are historical estimates, not predictions.`);
  return lines.join("\n");
}

async function copySummary() {
  const text = buildSummary();
  try {
    await navigator.clipboard.writeText(text);
    showToast("Draft summary copied.");
  } catch {
    const ta = document.createElement("textarea");
    ta.value = text;
    document.body.appendChild(ta);
    ta.select();
    document.execCommand("copy");
    ta.remove();
    showToast("Draft summary copied.");
  }
}

// ---------------------------------------------------------------------------
// Wiring
// ---------------------------------------------------------------------------

function segHandler(id, onChange) {
  $(id).addEventListener("click", (e) => {
    const btn = e.target.closest(".seg-btn");
    if (!btn) return;
    $(id).querySelectorAll(".seg-btn").forEach((b) => b.classList.remove("active"));
    btn.classList.add("active");
    onChange();
  });
}

function init() {
  fillTeamSelects();
  buildRoleFilters();
  segHandler("format-seg", setupSeries);
  segHandler("fearless-seg", setupSeries);
  segHandler("side-seg", setupSeries);
  $("team-a").addEventListener("change", () => {
    if ($("team-a").value === $("team-b").value) {
      const other = TEAMS.find((t) => t.id !== $("team-a").value);
      if (other) $("team-b").value = other.id;
    }
    setupSeries();
  });
  $("team-b").addEventListener("change", () => {
    if ($("team-b").value === $("team-a").value) {
      const other = TEAMS.find((t) => t.id !== $("team-b").value);
      if (other) $("team-a").value = other.id;
    }
    setupSeries();
  });
  $("start-series").addEventListener("click", setupSeries);
  $("reset-series").addEventListener("click", () => {
    resetSeries(series);
    renderAll();
    showToast("Series reset.");
  });
  $("undo-btn").addEventListener("click", () => {
    const res = undo(series);
    if (!res.ok) showToast(res.error);
    renderAll();
  });
  $("reset-game-btn").addEventListener("click", () => {
    resetGame(series);
    renderAll();
    showToast("Current game draft reset.");
  });
  $("win-blue").addEventListener("click", () => recordWinner("blue"));
  $("win-red").addEventListener("click", () => recordWinner("red"));
  $("copy-summary").addEventListener("click", copySummary);
  $("champ-search").addEventListener("input", (e) => {
    searchText = e.target.value;
    renderGrid();
  });
  document.querySelectorAll(".tab").forEach((tab) => {
    tab.addEventListener("click", () => {
      document.querySelectorAll(".tab").forEach((t) => {
        t.classList.remove("active");
        t.setAttribute("aria-selected", "false");
      });
      tab.classList.add("active");
      tab.setAttribute("aria-selected", "true");
      document.querySelectorAll(".tab-panel").forEach((p) => p.classList.add("hidden"));
      $(`panel-${tab.dataset.tab}`).classList.remove("hidden");
    });
  });
}

function recordWinner(side) {
  const res = finishGame(series, side);
  if (!res.ok) {
    showToast(res.error);
    return;
  }
  if (res.seriesWinner) showToast(`${res.seriesWinner} wins the series!`);
  renderAll();
}

// ---------------------------------------------------------------------------
// Boot
// ---------------------------------------------------------------------------

loadData()
  .then(() => {
    init();
    setupSeries(); // deterministic demo state: a series is ready on load
  })
  .catch((err) => {
    $("data-source").textContent = `Could not load data files (${err.message}). Serve the app over HTTP and make sure data/draft-tendencies.json exists (run tools/precompute.py).`;
    console.error(err);
  });
