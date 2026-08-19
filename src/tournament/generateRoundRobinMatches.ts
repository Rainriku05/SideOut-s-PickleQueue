import type {
  TournamentBracket,
  TournamentMatch,
  TournamentMatchCode,
  TournamentTeam
} from "../models";

function roundRobinMatchCode(
  bracket: TournamentBracket,
  index: number
): TournamentMatchCode {
  return `${bracket}-RR${index + 1}` as TournamentMatchCode;
}

function matchId(tournamentId: string, code: TournamentMatchCode): string {
  return `${tournamentId}-match-${code.toLowerCase()}`;
}

export function generateRoundRobinMatches(
  tournamentId: string,
  bracket: TournamentBracket,
  teams: TournamentTeam[],
  orderStart: number
): TournamentMatch[] {
  const matches: TournamentMatch[] = [];

  for (let first = 0; first < teams.length; first += 1) {
    for (let second = first + 1; second < teams.length; second += 1) {
      const code = roundRobinMatchCode(bracket, matches.length);
      matches.push({
        id: matchId(tournamentId, code),
        code,
        label: `Bracket ${bracket} Match ${matches.length + 1}`,
        stage: "ROUND_ROBIN",
        bracket,
        order: orderStart + matches.length,
        scheduledOrder: matches.length + 1,
        team1Id: teams[first].id,
        team2Id: teams[second].id,
        status: teams[first] && teams[second] ? "READY" : "PENDING"
      });
    }
  }

  return matches;
}
