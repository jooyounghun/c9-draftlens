#!/usr/bin/env python3
"""C9 DraftLens — build-time data prep.

Streams the GRID LoL feeds (lol/*.jsonl.zst) next to this project, counts
real pro pick/ban and objective events, and writes the small static JSON the
web app ships with: data/draft-tendencies.json.

Sources of truth, in priority order:
  - Picks, wins, game numbers: meta/rosters.csv + meta/games.csv (built from
    the final state of every feed; exact per-game champion picks per player).
    Feed `team-picked-character` events are counted too and must MATCH the
    roster counts — any mismatch is reported and fails validation.
  - Bans: feed `team-banned-character` events only (rosters have no bans).
    Counted per team per series, divided by the series' game count.
  - First picks: first `team-picked-character` per team per game in feed
    order, segmented by `series-started-game` markers (verified against a
    sample feed — see FEED_NOTES in this file).
  - Objectives: first `player-completed-slayDragon` / `slayRiftHerald` /
    `slayBaron` / `player-destroyed-tower` / first `player-killed-player`
    (first blood) per game, segmented the same way.

`!` reversal events (e.g. `team-!picked-character`) undo the matching
earlier event and are handled, not ignored.

NEVER commit GRID data files. This script only READS them and writes the
aggregate JSON. Run the GRID README check before every push:
  git ls-files | grep -Ei '\\.(zst|jsonl|parquet|sqlite|duckdb)$|stl-hackathon-2026-grid-starter'

Usage:
  STL_DATA_DIR=../stl-hackathon-2026-grid-starter python3 tools/precompute.py
  (default STL_DATA_DIR is ../stl-hackathon-2026-grid-starter relative to
  this repo's app/ folder)
"""

import csv
import json
import os
import sys
from collections import Counter, defaultdict
from pathlib import Path

import zstandard

APP_DIR = Path(__file__).resolve().parent.parent
DATA_DIR = Path(os.environ.get("STL_DATA_DIR", APP_DIR.parent / "stl-hackathon-2026-grid-starter"))
OUT_PATH = APP_DIR / "data" / "draft-tendencies.json"

# Showcase teams are chosen at runtime from coverage (see choose_showcase).
SHOWCASE_COUNT = 4  # Cloud9 Kia + 3 LCS opponents with the deepest coverage

# ---------------------------------------------------------------------------
# Feed event types we count
# ---------------------------------------------------------------------------
DRAFT_PICK = "team-picked-character"
DRAFT_BAN = "team-banned-character"
FIRST_BLOOD = "player-killed-player"
OBJECTIVE_EVENTS = {
    # Dragons have no generic event: each drake type is its own event.
    # (Verified 2026-12-10 on a real feed: player-completed-slayDragon
    # never occurs; the five drake types below do.)
    "player-completed-slayDragon": "firstDragon",
    "player-completed-slayOceanDrake": "firstDragon",
    "player-completed-slayInfernalDrake": "firstDragon",
    "player-completed-slayHextechDrake": "firstDragon",
    "player-completed-slayCloudDrake": "firstDragon",
    "player-completed-slayMountainDrake": "firstDragon",
    "player-completed-slayChemtechDrake": "firstDragon",
    "player-completed-slayRiftHerald": "firstHerald",
    "player-completed-slayBaron": "firstBaron",
    "player-destroyed-tower": "firstTower",
}

# ---------------------------------------------------------------------------
# Meta CSV loading
# ---------------------------------------------------------------------------

def load_csv(path, title="lol"):
    with open(path, encoding="utf-8") as f:
        return [r for r in csv.DictReader(f) if r.get("title", title) == title]


def load_meta():
    meta = DATA_DIR / "meta"
    games = load_csv(meta / "games.csv")
    rosters = load_csv(meta / "rosters.csv")
    characters = load_csv(meta / "characters.csv")
    teams = load_csv(meta / "teams.csv")
    return games, rosters, characters, teams


def load_series_index():
    with open(DATA_DIR / "lol" / "series.csv", encoding="utf-8") as f:
        return list(csv.DictReader(f))


# ---------------------------------------------------------------------------
# Showcase-team selection: deepest LCS coverage
# ---------------------------------------------------------------------------

def choose_showcase(series_rows, teams_meta):
    """Cloud9 Kia + the 3 LCS opponents with the most LCS series.

    Series rows name teams like "Cloud9 Kia (1) vs Team Liquid".
    An LCS series is one whose event name starts with "LCS".
    """
    import re

    lcs_counts = Counter()
    for row in series_rows:
        if not row["event"].strip().startswith("LCS"):
            continue
        for name in re.split(r"\s+vs\s+", row["teams"]):
            name = re.sub(r"\s*\(\d+\)\s*$", "", name).strip()
            lcs_counts[name] += 1
    ranked = [n for n, _ in lcs_counts.most_common()]
    if "Cloud9 Kia" not in ranked:
        raise SystemExit("Cloud9 Kia not found in LCS series — check series.csv")
    opponents = [n for n in ranked if n != "Cloud9 Kia"][: SHOWCASE_COUNT - 1]
    chosen = ["Cloud9 Kia"] + opponents
    return chosen, {n: lcs_counts[n] for n in chosen}


# ---------------------------------------------------------------------------
# Feed streaming
# ---------------------------------------------------------------------------

def stream_events(path):
    """Yield (envelope, event) pairs from a .jsonl.zst feed."""
    with zstandard.open(path, "rt", encoding="utf-8") as f:
        for line in f:
            line = line.strip()
            if not line:
                continue
            env = json.loads(line)
            for event in env.get("events", []):
                yield env, event


def actor_team_id(event):
    """Team id of the event actor (team events) or the killer's team."""
    actor = event.get("actor") or {}
    if actor.get("type") == "team":
        return actor.get("id")
    return None


# ---------------------------------------------------------------------------
# Per-series processing
# ---------------------------------------------------------------------------

class SeriesStats:
    def __init__(self):
        self.bans = Counter()          # (team_id, champ_name) -> ban count
        self.picks = Counter()         # team_id -> pick count (feed cross-check)
        self.first_picks = {}          # (team_id, game_number) -> first-pick champ
        self.objectives = defaultdict(Counter)  # (team_id, game_number) -> {obj: 1}
        self.reversals = Counter()     # event type -> count of '!' events seen
        self.draft_reversals = 0
        self.unresolved = Counter()    # event type -> team could not be resolved
        self.unresolved_reversals = Counter()  # reversal with no matching pick/ban


def _undo_from_drafts(current, past, tid, champ):
    """Remove champ from the current draft, else the most recent past game draft.

    current: {team_id: [champ ids]} for the draft in progress.
    past: {game_number: {team_id: [champ ids]}} snapshotted at each game start.
    Returns ("current", None), ("past", game_number), or (None, None) if the
    champion was not found in any draft.
    """
    if champ in (current.get(tid) or []):
        current[tid].remove(champ)
        return ("current", None)
    for g in sorted(past.keys(), reverse=True):
        lst = past[g].get(tid)
        if lst and champ in lst:
            lst.remove(champ)
            return ("past", g)
    return (None, None)


def process_series(path, team_ids, char_name, valid_games=None):
    """Stream one series feed; return SeriesStats.

    Game segmentation: `series-started-game` marks the start of a game.
    Empirically (verified on a sample feed) the order is:
      draft(game N) -> series-started-game(N) -> in-game events -> ...
    so draft events seen while `started == N-1` belong to game N, and
    in-game events seen while `started == N` belong to game N.

    Reversals: `team-!picked-character` / `team-!banned-character` undo the
    matching earlier draft event (a pick/ban that was walked back during the
    draft). They are undone from the draft state — otherwise the feed
    overcounts picks vs the rosters (verified 2026-12-10: the entire
    roster-vs-feed mismatch was reversal artifacts plus one invalid game).
    Invalid games (valid_games given, game number not in it) are skipped
    entirely: their draft never happened as far as the rosters are concerned.
    """
    stats = SeriesStats()
    started = 0  # series-started-game events seen (net of rollbacks)
    # Per-game draft state, reset at each game start.
    draft_picks = defaultdict(list)   # team_id -> [champ ids in pick order]
    draft_bans = defaultdict(list)
    game_drafts = {}                  # game_number -> {team_id: [champ ids]}
    game_bans = {}                    # game_number -> {team_id: [champ ids]}
    seen_first_blood = set()          # game numbers with first blood recorded
    seen_objectives = set()           # (game_number, objective) recorded
    game_pick_count = Counter()       # (team_id, game_number) -> picks

    def draft_game():
        # Draft events belong to the NEXT game to start.
        return started + 1

    def snapshot_draft(game_number):
        game_drafts[game_number] = {t: list(v) for t, v in draft_picks.items()}
        game_bans[game_number] = {t: list(v) for t, v in draft_bans.items()}

    for _env, event in stream_events(path):
        etype = event.get("type", "")
        if etype == "series-started-game":
            started += 1
            snapshot_draft(started)
            draft_picks = defaultdict(list)
            draft_bans = defaultdict(list)
            continue
        if etype == "series-!started-game":
            started = max(0, started - 1)
            stats.reversals[etype] += 1
            continue
        if etype == "team-!picked-character":
            stats.reversals[etype] += 1
            tid = actor_team_id(event)
            champ = (event.get("target") or {}).get("id")
            if tid is None or not champ:
                stats.unresolved_reversals["pick-no-actor"] += 1
                continue
            where, past_g = _undo_from_drafts(draft_picks, game_drafts, tid, champ)
            if where is None:
                stats.unresolved_reversals["pick-not-found"] += 1
                continue
            stats.picks[tid] -= 1
            stats.draft_reversals += 1
            if where == "current":
                gn = draft_game()
                remaining = draft_picks[tid]
            else:
                gn = past_g
                remaining = game_drafts[gn][tid]
            game_pick_count[(tid, gn)] -= 1
            if remaining:
                stats.first_picks[(tid, gn)] = char_name.get(remaining[0], remaining[0])
            else:
                stats.first_picks.pop((tid, gn), None)
            continue
        if etype == "team-!banned-character":
            stats.reversals[etype] += 1
            tid = actor_team_id(event)
            champ = (event.get("target") or {}).get("id")
            if tid is None or not champ:
                stats.unresolved_reversals["ban-no-actor"] += 1
                continue
            where, _past_g = _undo_from_drafts(draft_bans, game_bans, tid, champ)
            if where is None:
                stats.unresolved_reversals["ban-not-found"] += 1
                continue
            name = char_name.get(champ, champ)
            if stats.bans[(tid, name)] > 0:
                stats.bans[(tid, name)] -= 1
            continue
        if "!" in etype:
            # Generic reversal: counted, not a draft undo (draft undos are
            # handled above with their target champion).
            stats.reversals[etype] += 1
            continue

        if etype == DRAFT_PICK:
            g = draft_game()
            if valid_games is not None and g not in valid_games:
                continue
            tid = actor_team_id(event)
            if tid is None:
                continue
            champ = (event.get("target") or {}).get("id")
            if not champ:
                continue
            draft_picks[tid].append(champ)
            stats.picks[tid] += 1
            game_pick_count[(tid, g)] += 1
            if len(draft_picks[tid]) == 1:
                stats.first_picks[(tid, g)] = char_name.get(champ, champ)
        elif etype == DRAFT_BAN:
            g = draft_game()
            if valid_games is not None and g not in valid_games:
                continue
            tid = actor_team_id(event)
            if tid is None:
                continue
            champ = (event.get("target") or {}).get("id")
            if not champ:
                continue
            draft_bans[tid].append(champ)
            stats.bans[(tid, char_name.get(champ, champ))] += 1
        elif etype in OBJECTIVE_EVENTS:
            tid = actor_team_id(event)
            if tid is None:
                # Objective events are player-completed: the actor is a player;
                # resolve the team from seriesState if present.
                tid = team_from_state(event)
            if tid is None:
                stats.unresolved[etype] += 1
                continue
            g = started  # in-game: started == current game number
            if g < 1:
                continue
            if valid_games is not None and g not in valid_games:
                continue
            key = (g, OBJECTIVE_EVENTS[etype])
            if key in seen_objectives:
                continue
            seen_objectives.add(key)
            stats.objectives[(tid, g)][OBJECTIVE_EVENTS[etype]] += 1
        elif etype == FIRST_BLOOD:
            # First kill of the game. Actor is the killer (a player); resolve
            # the team from the actor's state if present.
            g = started
            if g < 1 or g in seen_first_blood:
                continue
            if valid_games is not None and g not in valid_games:
                continue
            tid = team_from_state(event)
            if tid is None:
                stats.unresolved[etype] += 1
                continue
            seen_first_blood.add(g)
            stats.objectives[(tid, g)]["firstBlood"] += 1

    return stats


def team_from_state(event):
    """Best-effort team id from the event's seriesState/player state.

    Player events carry the player's team in state; when unavailable we
    return None and the event is skipped (counted as unresolved, reported).
    """
    state = (event.get("actor") or {}).get("state") or {}
    tid = state.get("teamId") or state.get("team_id")
    if tid:
        return tid
    series_state = event.get("seriesState") or {}
    for game in series_state.get("games", []) or []:
        for team in game.get("teams", []) or []:
            for player in team.get("players", []) or []:
                if player.get("id") == (event.get("actor") or {}).get("id"):
                    return team.get("id")
    return None


# ---------------------------------------------------------------------------
# Aggregation
# ---------------------------------------------------------------------------

def main():
    games, rosters, characters, teams_meta = load_meta()
    series_rows = load_series_index()
    char_name = {c["character_id"]: c["name"] for c in characters}
    team_name = {t["team_id"]: t["name"] for t in teams_meta}

    chosen_names, lcs_series = choose_showcase(series_rows, teams_meta)
    print(f"Showcase teams (LCS series): {lcs_series}")

    # Map team name -> team id(s). Names change over time; join on the most
    # recent name first, then other_names.
    name_to_id = {}
    for t in teams_meta:
        name_to_id[t["name"]] = t["team_id"]
        for other in (t.get("other_names") or "").split(";"):
            other = other.strip()
            if other and other not in name_to_id:
                name_to_id[other] = t["team_id"]
    chosen_ids = {}
    for name in chosen_names:
        tid = name_to_id.get(name)
        if not tid:
            raise SystemExit(f"Team not found in meta/teams.csv: {name}")
        chosen_ids[name] = tid

    # --- Roster truth: picks + wins per team, per game number -------------
    # games.csv: series_id, game_id, game_number, winner_team_id, session_valid
    game_winner = {}
    game_series = {}
    valid_games = set()
    for g in games:
        if g.get("session_valid", "true").lower() != "true":
            continue
        valid_games.add((g["series_id"], g["game_id"]))
        game_winner[(g["series_id"], g["game_id"])] = g["winner_team_id"]
        game_series[(g["series_id"], g["game_id"])] = g["game_number"]

    # rosters.csv: series_id, game_id, game_number, team_id, team_name,
    # player_id, player_name, character_id, character_name
    roster_picks = defaultdict(Counter)       # team_id -> champ -> games
    roster_pick_wins = defaultdict(Counter)   # team_id -> champ -> wins
    roster_picks_by_game = defaultdict(lambda: defaultdict(Counter))
    roster_games = defaultdict(set)           # team_id -> {(series, game)}
    roster_series = defaultdict(set)
    for r in rosters:
        key = (r["series_id"], r["game_id"])
        if key not in valid_games:
            continue
        if not r["character_id"] and not r["character_name"]:
            # Listed on the roster but picked no champion (substitute /
            # did-not-play; these rows are also participation_status=inactive).
            # Counting them would invent a pick the feed never had.
            continue
        tid = r["team_id"]
        if tid not in chosen_ids.values():
            continue
        champ = r["character_name"] or char_name.get(r["character_id"], r["character_id"])
        roster_picks[tid][champ] += 1
        if game_winner.get(key) == tid:
            roster_pick_wins[tid][champ] += 1
        gn = r["game_number"]
        roster_picks_by_game[tid][gn][champ] += 1
        roster_games[tid].add(key)
        roster_series[tid].add(r["series_id"])

    # --- Feed truth: bans, first picks, objectives ------------------------
    # Only series involving a showcase team, and only LoL series.
    showcase_series = []
    for row in series_rows:
        if not row["file"].startswith("lol/"):
            continue
        # teams column: "Team A (1) vs Team B"
        names = [n.strip() for n in row["teams"].split(" vs ")]
        import re as _re
        names = [_re.sub(r"\s*\(\d+\)\s*$", "", n) for n in names]
        if any(n in chosen_names for n in names):
            showcase_series.append(row)

    feed_bans = defaultdict(Counter)        # team_id -> champ -> bans
    feed_first_picks = defaultdict(Counter)   # team_id -> champ -> games
    feed_objectives = defaultdict(lambda: defaultdict(int))  # team_id -> obj -> taken
    feed_picks = defaultdict(Counter)         # cross-check vs rosters
    feed_games = defaultdict(set)
    total_reversals = Counter()
    total_unresolved = Counter()
    total_unresolved_reversals = Counter()
    files_read = 0
    missing_files = []
    # Per-series pick cross-check: feed picks vs roster picks, per series.
    feed_picks_by_series = defaultdict(Counter)    # series_id -> team_id -> picks
    roster_picks_by_series = defaultdict(Counter)  # series_id -> team_id -> picks
    for r in rosters:
        key = (r["series_id"], r["game_id"])
        if key not in valid_games:
            continue
        if not r["character_id"] and not r["character_name"]:
            continue  # no champion picked (see above)
        tid = r["team_id"]
        if tid not in chosen_ids.values():
            continue
        roster_picks_by_series[r["series_id"]][tid] += 1
    # Valid game numbers per series (feed game N == games.csv game_number).
    valid_game_numbers = defaultdict(set)
    for g in games:
        if g.get("session_valid", "true").lower() == "true":
            valid_game_numbers[g["series_id"]].add(int(g["game_number"]))

    for row in showcase_series:
        path = DATA_DIR / row["file"]
        if not path.exists():
            missing_files.append(row["file"])
            continue
        stats = process_series(
            path, set(chosen_ids.values()), char_name,
            valid_game_numbers.get(row["series_id"]),
        )
        files_read += 1
        total_reversals.update(stats.reversals)
        total_unresolved.update(stats.unresolved)
        total_unresolved_reversals.update(stats.unresolved_reversals)
        for tid, n in stats.picks.items():
            feed_picks_by_series[row["series_id"]][tid] += n
        for (tid, champ), n in stats.bans.items():
            feed_bans[tid][champ] += n
        for tid, n in stats.picks.items():
            feed_picks[tid]["__total__"] += n
        for (tid, _g), champ in stats.first_picks.items():
            feed_first_picks[tid][champ] += 1
        for (tid, _g), objs in stats.objectives.items():
            for obj in objs:
                feed_objectives[tid][obj] += 1

    # --- Validation --------------------------------------------------------
    errors = []
    for name, tid in chosen_ids.items():
        roster_total = sum(roster_picks[tid].values())
        feed_total = feed_picks[tid]["__total__"]
        if roster_total != feed_total:
            errors.append(
                f"{name}: roster picks {roster_total} != feed picks {feed_total}"
            )
        roster_game_count = len(roster_games[tid])
        if roster_game_count == 0:
            errors.append(f"{name}: no valid games found")
    if missing_files:
        errors.append(f"missing feed files: {missing_files[:5]}")

    print(f"Files read: {files_read}, missing: {len(missing_files)}")
    print(f"Reversal events seen: {dict(total_reversals)}")
    print(f"Unresolved draft reversals: {dict(total_unresolved_reversals)}")
    print(f"Objective events with unresolvable team: {dict(total_unresolved)}")
    for name, tid in chosen_ids.items():
        print(
            f"  {name}: roster picks {sum(roster_picks[tid].values())} vs "
            f"feed picks {feed_picks[tid]['__total__']} | "
            f"games {len(roster_games[tid])} | series {len(roster_series[tid])}"
        )
    series_mismatch = []
    for sid in sorted(set(feed_picks_by_series) | set(roster_picks_by_series)):
        for tid in chosen_ids.values():
            fp = feed_picks_by_series[sid][tid]
            rp = roster_picks_by_series[sid][tid]
            if fp != rp:
                series_mismatch.append(
                    f"series {sid} team {team_name.get(tid, tid)}: feed {fp} != roster {rp}"
                )
    if series_mismatch:
        print(f"Per-series pick mismatches ({len(series_mismatch)}):")
        for m in series_mismatch[:20]:
            print("  -", m)
    if errors:
        print("VALIDATION FAILED:")
        for e in errors:
            print("  -", e)
        sys.exit(1)

    # --- Build the output --------------------------------------------------
    teams_out = {}
    global_rates = defaultdict(lambda: {"games": 0, "wins": 0})
    for name, tid in chosen_ids.items():
        games_n = len(roster_games[tid])
        wins_n = sum(1 for (s, g) in roster_games[tid] if game_winner.get((s, g)) == tid)
        picks_out = {}
        for champ, n in sorted(roster_picks[tid].items()):
            picks_out[champ] = {"games": n, "wins": roster_pick_wins[tid][champ]}
            global_rates[champ]["games"] += n
            global_rates[champ]["wins"] += roster_pick_wins[tid][champ]
        bans_out = dict(sorted(feed_bans[tid].items(), key=lambda kv: -kv[1]))
        first_picks_out = dict(sorted(feed_first_picks[tid].items(), key=lambda kv: -kv[1]))
        picks_by_game_out = {}
        for gn in sorted(roster_picks_by_game[tid], key=lambda x: int(x)):
            picks_by_game_out[str(gn)] = dict(sorted(roster_picks_by_game[tid][gn].items()))
        objectives_out = {}
        for obj in ["firstBlood", "firstDragon", "firstHerald", "firstBaron", "firstTower"]:
            objectives_out[obj] = {"taken": feed_objectives[tid][obj], "games": games_n}
        teams_out[tid] = {
            "id": tid,
            "name": name,
            "league": "LCS",
            "series": len(roster_series[tid]),
            "games": games_n,
            "wins": wins_n,
            "picks": picks_out,
            "bans": bans_out,
            "firstPicks": first_picks_out,
            "picksByGame": picks_by_game_out,
            "objectives": objectives_out,
        }

    global_out = {}
    for champ, v in sorted(global_rates.items()):
        global_out[champ] = {
            "games": v["games"],
            "wins": v["wins"],
            "rate": round(v["wins"] / v["games"], 3) if v["games"] else 0,
        }

    total_series = len({r["series_id"] for r in series_rows if r["file"].startswith("lol/")})
    total_games = len({(g["series_id"], g["game_id"]) for g in games})
    out = {
        "meta": {
            "generated": "2026-12-10",
            "source": "GRID stl-hackathon-2026-grid-starter (lol/ + meta/), 2025-2026 seasons",
            "leagues": ["LCK", "LEC", "LTA North", "LTA South", "LCS"],
            "seriesAnalyzed": total_series,
            "gamesAnalyzed": total_games,
            "filesRead": files_read,
            "dataDragonVersion": "16.24.1",
            "notes": (
                "Picks/wins from meta/rosters.csv + meta/games.csv; bans, first "
                "picks and objectives from lol/ feed events. Feed pick counts "
                "validated against roster pick counts per team. Invalid sessions "
                "(session_valid=false) excluded."
            ),
        },
        "teams": teams_out,
        "globalChampionWinRates": global_out,
    }

    OUT_PATH.parent.mkdir(parents=True, exist_ok=True)
    with open(OUT_PATH, "w", encoding="utf-8") as f:
        json.dump(out, f, indent=2, ensure_ascii=False)
    print(f"Wrote {OUT_PATH} ({OUT_PATH.stat().st_size / 1024:.1f} KB)")
    print("VALIDATION PASSED")


if __name__ == "__main__":
    main()
