export interface TeamCombination {
  teamA: [string, string];
  teamB: [string, string];
}

export function generateTeamCombinations(
  players: [string, string, string, string]
): TeamCombination[] {
  const [a, b, c, d] = players;
  return [
    { teamA: [a, b], teamB: [c, d] },
    { teamA: [a, c], teamB: [b, d] },
    { teamA: [a, d], teamB: [b, c] }
  ];
}
