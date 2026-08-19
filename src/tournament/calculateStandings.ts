import type {
  Tournament,
  TournamentBracket,
  TournamentMatch,
  TournamentTeamStanding
} from "../models";

export interface TournamentTieGroup {
  key: string;
  teamIds: string[];
  startRank: number;
  endRank: number;
  affectsQualification: boolean;
}

export interface BracketStandingsResult {
  bracket: TournamentBracket;
  standings: TournamentTeamStanding[];
  roundRobinMatches: TournamentMatch[];
  completedMatches: number;
  totalMatches: number;
  isComplete: boolean;
  qualificationReady: boolean;
  unresolvedTieGroups: TournamentTieGroup[];
  qualifiers: [string, string] | undefined;
}

type WorkingStanding = TournamentTeamStanding & {
  originalIndex: number;
};

function roundRobinMatches(
  tournament: Tournament,
  bracket: TournamentBracket
): TournamentMatch[] {
  return tournament.matches
    .filter((match) => match.stage === "ROUND_ROBIN" && match.bracket === bracket)
    .sort((a, b) => (a.scheduledOrder ?? a.order) - (b.scheduledOrder ?? b.order));
}

function matchBetween(
  matches: TournamentMatch[],
  teamAId: string,
  teamBId: string
): TournamentMatch | undefined {
  return matches.find(
    (match) =>
      match.status === "COMPLETED" &&
      match.winnerTeamId &&
      ((match.team1Id === teamAId && match.team2Id === teamBId) ||
        (match.team1Id === teamBId && match.team2Id === teamAId))
  );
}

function drawKey(
  bracket: TournamentBracket,
  standings: WorkingStanding[]
): string {
  const [first] = standings;
  return [
    "tie",
    bracket,
    first?.wins ?? 0,
    first?.pointDifferential ?? 0,
    first?.pointsFor ?? 0,
    standings.map((standing) => standing.teamId).sort().join("|")
  ].join(":");
}

function addUnresolvedDraw(
  unresolved: Array<{ key: string; teamIds: string[] }>,
  key: string,
  standings: WorkingStanding[]
): void {
  unresolved.push({
    key,
    teamIds: standings.map((standing) => standing.teamId)
  });
}

function applyStatisticalTieBreakers(
  bracket: TournamentBracket,
  group: WorkingStanding[],
  draws: Record<string, string[]>,
  unresolved: Array<{ key: string; teamIds: string[] }>
): WorkingStanding[] {
  const sorted = [...group].sort((a, b) => {
    if (a.pointDifferential !== b.pointDifferential) {
      return b.pointDifferential - a.pointDifferential;
    }
    if (a.pointsFor !== b.pointsFor) return b.pointsFor - a.pointsFor;
    return a.originalIndex - b.originalIndex;
  });

  const ordered: WorkingStanding[] = [];
  let index = 0;
  while (index < sorted.length) {
    const current = sorted[index];
    const tied = [current];
    index += 1;
    while (
      index < sorted.length &&
      sorted[index].pointDifferential === current.pointDifferential &&
      sorted[index].pointsFor === current.pointsFor
    ) {
      tied.push(sorted[index]);
      index += 1;
    }

    if (tied.length === 1) {
      ordered.push(tied[0]);
      continue;
    }

    const key = drawKey(bracket, tied);
    const savedDraw = draws[key];
    if (
      savedDraw &&
      savedDraw.length === tied.length &&
      tied.every((standing) => savedDraw.includes(standing.teamId))
    ) {
      ordered.push(
        ...[...tied]
          .sort((a, b) => savedDraw.indexOf(a.teamId) - savedDraw.indexOf(b.teamId))
          .map((standing) => ({
            ...standing,
            tieBreakNote: "Random draw"
          }))
      );
    } else {
      addUnresolvedDraw(unresolved, key, tied);
      ordered.push(
        ...tied.map((standing) => ({
          ...standing,
          drawGroupKey: key
        }))
      );
    }
  }

  return ordered;
}

function orderWinsGroup(
  tournament: Tournament,
  bracket: TournamentBracket,
  group: WorkingStanding[],
  matches: TournamentMatch[],
  unresolved: Array<{ key: string; teamIds: string[] }>
): WorkingStanding[] {
  if (group.length === 1) return group;

  if (group.length === 2) {
    const [first, second] = group;
    const headToHead = matchBetween(matches, first.teamId, second.teamId);
    if (headToHead?.winnerTeamId) {
      const winner = headToHead.winnerTeamId === first.teamId ? first : second;
      const loser = winner === first ? second : first;
      return [
        { ...winner, tieBreakNote: "Head-to-head" },
        { ...loser, tieBreakNote: "Head-to-head" }
      ];
    }
  }

  return applyStatisticalTieBreakers(
    bracket,
    group,
    tournament.tieBreakDraws ?? {},
    unresolved
  );
}

export function calculateBracketStandings(
  tournament: Tournament,
  bracket: TournamentBracket
): BracketStandingsResult {
  const teams = bracket === "A" ? tournament.bracketA : tournament.bracketB;
  const matches = roundRobinMatches(tournament, bracket);
  const standingsByTeamId = new Map<string, WorkingStanding>();
  teams.forEach((team, index) => {
    standingsByTeamId.set(team.id, {
      teamId: team.id,
      gamesPlayed: 0,
      wins: 0,
      losses: 0,
      pointsFor: 0,
      pointsAgainst: 0,
      pointDifferential: 0,
      originalIndex: index
    });
  });

  for (const match of matches) {
    if (
      match.status !== "COMPLETED" ||
      !match.winnerTeamId ||
      !match.team1Id ||
      !match.team2Id
    ) {
      continue;
    }

    const team1 = standingsByTeamId.get(match.team1Id);
    const team2 = standingsByTeamId.get(match.team2Id);
    if (!team1 || !team2) continue;

    const team1Won = match.winnerTeamId === match.team1Id;
    team1.gamesPlayed += 1;
    team2.gamesPlayed += 1;
    team1.wins += team1Won ? 1 : 0;
    team2.wins += team1Won ? 0 : 1;
    team1.losses += team1Won ? 0 : 1;
    team2.losses += team1Won ? 1 : 0;

    if (
      typeof match.team1Score === "number" &&
      typeof match.team2Score === "number"
    ) {
      team1.pointsFor += match.team1Score;
      team1.pointsAgainst += match.team2Score;
      team2.pointsFor += match.team2Score;
      team2.pointsAgainst += match.team1Score;
    }
  }

  for (const standing of standingsByTeamId.values()) {
    standing.pointDifferential = standing.pointsFor - standing.pointsAgainst;
  }

  const unresolvedCandidates: Array<{ key: string; teamIds: string[] }> = [];
  const winsGroups = [...standingsByTeamId.values()]
    .reduce<Map<number, WorkingStanding[]>>((groups, standing) => {
      const group = groups.get(standing.wins) ?? [];
      group.push(standing);
      groups.set(standing.wins, group);
      return groups;
    }, new Map())
    .entries();

  const ordered: WorkingStanding[] = [...winsGroups]
    .sort((a, b) => b[0] - a[0])
    .flatMap(([, group]) =>
      orderWinsGroup(tournament, bracket, group, matches, unresolvedCandidates)
    );

  const completedMatches = matches.filter((match) => match.status === "COMPLETED").length;
  const totalMatches = matches.length;
  const isComplete = totalMatches > 0 && completedMatches === totalMatches;
  const ranked = ordered.map<TournamentTeamStanding>((standing, index) => ({
    teamId: standing.teamId,
    gamesPlayed: standing.gamesPlayed,
    wins: standing.wins,
    losses: standing.losses,
    pointsFor: standing.pointsFor,
    pointsAgainst: standing.pointsAgainst,
    pointDifferential: standing.pointDifferential,
    rank: index + 1,
    tieBreakNote: standing.tieBreakNote,
    drawGroupKey: standing.drawGroupKey
  }));

  const unresolvedTieGroups = isComplete ? unresolvedCandidates.map<TournamentTieGroup>((group) => {
    const ranks = group.teamIds
      .map((teamId) => ranked.find((standing) => standing.teamId === teamId)?.rank)
      .filter((rank): rank is number => typeof rank === "number");
    const startRank = Math.min(...ranks);
    const endRank = Math.max(...ranks);
    return {
      ...group,
      startRank,
      endRank,
      affectsQualification: startRank <= 2
    };
  }) : [];
  const qualificationReady =
    isComplete && !unresolvedTieGroups.some((group) => group.affectsQualification);
  const qualifiers = qualificationReady
    ? (ranked
        .slice(0, 2)
        .map((standing) => standing.teamId) as [string, string])
    : undefined;

  return {
    bracket,
    standings: ranked.map((standing) => ({
      ...standing,
      qualified: qualificationReady && Boolean(standing.rank && standing.rank <= 2)
    })),
    roundRobinMatches: matches,
    completedMatches,
    totalMatches,
    isComplete,
    qualificationReady,
    unresolvedTieGroups,
    qualifiers
  };
}

export function calculateTournamentStandings(tournament: Tournament): {
  A: BracketStandingsResult;
  B: BracketStandingsResult;
} {
  return {
    A: calculateBracketStandings(tournament, "A"),
    B: calculateBracketStandings(tournament, "B")
  };
}
