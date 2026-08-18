import type { QueueAlgorithmConfig } from "../config/queueAlgorithmConfig";
import type { Match, Player, PlayerStats, QueueMode } from "../models";
import { generateTeamCombinations, type TeamCombination } from "./generateTeamCombinations";
import { calculateCombinationPenalty } from "./calculateCombinationPenalty";

export interface TeamSelectionResult extends TeamCombination {
  penalty: number;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function buildEffectiveSkillMap(
  players: Player[],
  statsByPlayerId: Record<string, PlayerStats>
): Record<string, number> {
  return players.reduce<Record<string, number>>((map, player) => {
    const stats = statsByPlayerId[player.id];
    if (player.skillRating !== undefined) {
      map[player.id] = player.skillRating;
      return map;
    }

    const winRateSignal =
      stats?.winPercentage !== undefined ? (stats.winPercentage - 0.5) * 2 : 0;
    const experienceSignal = stats ? Math.min(stats.rankedGames, 20) / 20 : 0;
    map[player.id] = clamp(3 + winRateSignal + experienceSignal * 0.25, 1, 5);
    return map;
  }, {});
}

export function selectBestTeams(
  playerIds: [string, string, string, string],
  options: {
    matches: Match[];
    mode: QueueMode;
    config: QueueAlgorithmConfig;
    effectiveSkillByPlayerId?: Record<string, number>;
  }
): TeamSelectionResult {
  const combinations = generateTeamCombinations(playerIds);
  return combinations
    .map((combination) => ({
      ...combination,
      penalty: calculateCombinationPenalty(combination, options)
    }))
    .sort((a, b) => a.penalty - b.penalty)[0];
}
