import type { QueueAlgorithmConfig } from "../config/queueAlgorithmConfig";
import type { Match, QueueMode } from "../models";
import type { TeamCombination } from "./generateTeamCombinations";

export interface CombinationPenaltyContext {
  matches: Match[];
  mode: QueueMode;
  config: QueueAlgorithmConfig;
  effectiveSkillByPlayerId?: Record<string, number>;
}

function pairKey(a: string, b: string): string {
  return [a, b].sort().join("|");
}

function includesPair(team: [string, string], a: string, b: string): boolean {
  return team.includes(a) && team.includes(b);
}

function werePartners(match: Match, a: string, b: string): boolean {
  return includesPair(match.teamA, a, b) || includesPair(match.teamB, a, b);
}

function wereOpponents(match: Match, a: string, b: string): boolean {
  return (
    (match.teamA.includes(a) && match.teamB.includes(b)) ||
    (match.teamA.includes(b) && match.teamB.includes(a))
  );
}

export function calculateCombinationPenalty(
  combination: TeamCombination,
  context: CombinationPenaltyContext
): number {
  const completedMatches = context.matches
    .filter((match) => match.completedAt)
    .sort(
      (a, b) =>
        new Date(b.completedAt ?? b.startedAt).getTime() -
        new Date(a.completedAt ?? a.startedAt).getTime()
    );

  const partnerPairs = [
    pairKey(combination.teamA[0], combination.teamA[1]),
    pairKey(combination.teamB[0], combination.teamB[1])
  ];

  const socialMultiplier =
    context.mode === "SOCIAL_MIX" ? context.config.socialPartnerMultiplier : 1;

  let penalty = 0;

  for (const key of partnerPairs) {
    const [a, b] = key.split("|");
    const repeatCount = completedMatches.filter((match) => werePartners(match, a, b)).length;
    penalty += repeatCount * context.config.repeatedPartnerPenalty * socialMultiplier;

    const lastPartnerMatch = completedMatches.find((match) => werePartners(match, a, b));
    if (lastPartnerMatch) {
      penalty += context.config.previousPartnerPenalty * socialMultiplier;
    }
  }

  for (const playerA of combination.teamA) {
    for (const playerB of combination.teamB) {
      const opponentCount = completedMatches.filter((match) =>
        wereOpponents(match, playerA, playerB)
      ).length;
      penalty += opponentCount * context.config.repeatedOpponentPenalty;
    }
  }

  if (context.mode === "BALANCED_TEAMS" && context.effectiveSkillByPlayerId) {
    const skillA =
      (context.effectiveSkillByPlayerId[combination.teamA[0]] ?? 3) +
      (context.effectiveSkillByPlayerId[combination.teamA[1]] ?? 3);
    const skillB =
      (context.effectiveSkillByPlayerId[combination.teamB[0]] ?? 3) +
      (context.effectiveSkillByPlayerId[combination.teamB[1]] ?? 3);
    penalty += Math.abs(skillA - skillB) * context.config.skillBalanceWeight;
  }

  return penalty;
}
