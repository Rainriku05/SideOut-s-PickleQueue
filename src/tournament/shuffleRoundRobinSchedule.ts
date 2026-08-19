import type { Tournament, TournamentBracket, TournamentMatch } from "../models";
import { optimizeRoundRobinSchedule } from "./optimizeRoundRobinSchedule";

function shuffledCopy<T>(items: T[], random: () => number): T[] {
  const copy = [...items];
  for (let index = copy.length - 1; index > 0; index -= 1) {
    const swapIndex = Math.floor(random() * (index + 1));
    [copy[index], copy[swapIndex]] = [copy[swapIndex], copy[index]];
  }
  return copy;
}

function shuffleBracketSchedule(
  matches: TournamentMatch[],
  bracket: TournamentBracket,
  random: () => number
): TournamentMatch[] {
  const bracketMatches = matches
    .filter((match) => match.stage === "ROUND_ROBIN" && match.bracket === bracket)
    .sort((a, b) => (a.scheduledOrder ?? a.order) - (b.scheduledOrder ?? b.order));
  const randomized = optimizeRoundRobinSchedule(shuffledCopy(bracketMatches, random), random);

  return randomized.map((match, index) => ({
    ...match,
    order: bracket === "A" ? index + 1 : index + 7,
    scheduledOrder: index + 1,
    label: `Bracket ${bracket} Match ${index + 1}`
  }));
}

export function randomizeRoundRobinSchedules(
  tournament: Tournament,
  random: () => number = Math.random
): Tournament {
  if (tournament.status !== "SETUP") return tournament;

  const bracketA = shuffleBracketSchedule(tournament.matches, "A", random);
  const bracketB = shuffleBracketSchedule(tournament.matches, "B", random);
  const playoffs = tournament.matches.filter((match) => match.stage !== "ROUND_ROBIN");

  return {
    ...tournament,
    matches: [...bracketA, ...bracketB, ...playoffs].sort((a, b) => a.order - b.order)
  };
}
