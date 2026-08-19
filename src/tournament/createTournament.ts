import type {
  Player,
  Tournament,
  TournamentBracket,
  TournamentMatch,
  TournamentMatchCode,
  TournamentParticipant,
  TournamentTeam
} from "../models";
import { uid } from "../utils/time";
import { generateRoundRobinMatches } from "./generateRoundRobinMatches";
import { optimizeRoundRobinSchedule } from "./optimizeRoundRobinSchedule";

export const miniTournamentPreset = {
  name: "Mini Pickleball Tournament",
  bracketA: [
    ["Melrose", "Panny"],
    ["John", "Fonts"],
    ["LJ", "Gwen"],
    ["Michelle", "Gab"]
  ],
  bracketB: [
    ["Rhea", "Sham"],
    ["Jum2x", "Hannah"],
    ["Ralph", "Joshua"],
    ["Aaron", "Bem2x"]
  ]
} as const;

function normalizeName(name: string): string {
  return name.trim().toLowerCase();
}

export function teamLabel(team: TournamentTeam | undefined): string {
  if (!team) return "TBD";
  return `${team.player1.name} & ${team.player2.name}`;
}

export function linkTournamentParticipant(
  name: string,
  players: Player[]
): TournamentParticipant {
  const normalized = normalizeName(name);
  const player = players.find(
    (item) =>
      normalizeName(item.name) === normalized ||
      (item.nickname ? normalizeName(item.nickname) === normalized : false)
  );

  return {
    name: name.trim(),
    playerId: player?.id
  };
}

function teamId(tournamentId: string, bracket: TournamentBracket, index: number): string {
  return `${tournamentId}-team-${bracket.toLowerCase()}${index + 1}`;
}

function matchId(tournamentId: string, code: TournamentMatchCode): string {
  return `${tournamentId}-match-${code.toLowerCase()}`;
}

function buildTeams(
  tournamentId: string,
  bracket: TournamentBracket,
  names: readonly (readonly [string, string])[],
  players: Player[]
): TournamentTeam[] {
  return names.map(([player1, player2], index) => ({
    id: teamId(tournamentId, bracket, index),
    bracket,
    player1: linkTournamentParticipant(player1, players),
    player2: linkTournamentParticipant(player2, players)
  }));
}

export function buildTournamentMatches(
  tournamentId: string,
  bracketA: TournamentTeam[],
  bracketB: TournamentTeam[]
): TournamentMatch[] {
  const bracketAMatches = optimizeRoundRobinSchedule(
    generateRoundRobinMatches(tournamentId, "A", bracketA, 1),
    () => 0
  ).map((match, index) => ({
    ...match,
    order: index + 1,
    label: `Bracket A Match ${index + 1}`
  }));
  const bracketBMatches = optimizeRoundRobinSchedule(
    generateRoundRobinMatches(tournamentId, "B", bracketB, 7),
    () => 0
  ).map((match, index) => ({
    ...match,
    order: index + 7,
    label: `Bracket B Match ${index + 1}`
  }));

  return [
    ...bracketAMatches,
    ...bracketBMatches,
    {
      id: matchId(tournamentId, "SF1"),
      code: "SF1",
      label: "Semifinal 1",
      stage: "SEMIFINAL",
      order: 13,
      status: "PENDING",
      nextMatchCode: "CHAMPIONSHIP",
      nextMatchSlot: "team1Id"
    },
    {
      id: matchId(tournamentId, "SF2"),
      code: "SF2",
      label: "Semifinal 2",
      stage: "SEMIFINAL",
      order: 14,
      status: "PENDING",
      nextMatchCode: "CHAMPIONSHIP",
      nextMatchSlot: "team2Id"
    },
    {
      id: matchId(tournamentId, "CHAMPIONSHIP"),
      code: "CHAMPIONSHIP",
      label: "Championship",
      stage: "CHAMPIONSHIP",
      order: 15,
      status: "PENDING"
    }
  ];
}

export function createMiniTournament(
  players: Player[],
  createdAt: string,
  idFactory: (prefix?: string) => string = uid
): Tournament {
  const id = idFactory("tournament");
  const bracketA = buildTeams(id, "A", miniTournamentPreset.bracketA, players);
  const bracketB = buildTeams(id, "B", miniTournamentPreset.bracketB, players);

  return {
    id,
    name: miniTournamentPreset.name,
    status: "SETUP",
    createdAt,
    bracketA,
    bracketB,
    matches: buildTournamentMatches(id, bracketA, bracketB),
    countResultsInRankings: false,
    tieBreakDraws: {}
  };
}

export function tournamentTeams(tournament: Tournament): TournamentTeam[] {
  return [...tournament.bracketA, ...tournament.bracketB];
}

export function tournamentTeamById(
  tournament: Tournament,
  teamId: string | undefined
): TournamentTeam | undefined {
  if (!teamId) return undefined;
  return tournamentTeams(tournament).find((team) => team.id === teamId);
}

export function updateTournamentTeamParticipant(
  tournament: Tournament,
  teamId: string,
  slot: "player1" | "player2",
  name: string,
  players: Player[]
): Tournament {
  if (tournament.status !== "SETUP") return tournament;
  const updateTeam = (team: TournamentTeam): TournamentTeam =>
    team.id === teamId
      ? { ...team, [slot]: linkTournamentParticipant(name, players) }
      : team;

  return {
    ...tournament,
    bracketA: tournament.bracketA.map(updateTeam),
    bracketB: tournament.bracketB.map(updateTeam)
  };
}

export function moveTournamentTeam(
  tournament: Tournament,
  bracket: TournamentBracket,
  teamId: string,
  direction: -1 | 1
): Tournament {
  if (tournament.status !== "SETUP") return tournament;
  const teams = bracket === "A" ? [...tournament.bracketA] : [...tournament.bracketB];
  const index = teams.findIndex((team) => team.id === teamId);
  const swapIndex = index + direction;
  if (index < 0 || swapIndex < 0 || swapIndex >= teams.length) return tournament;
  [teams[index], teams[swapIndex]] = [teams[swapIndex], teams[index]];

  const bracketA = bracket === "A" ? teams : tournament.bracketA;
  const bracketB = bracket === "B" ? teams : tournament.bracketB;
  return {
    ...tournament,
    bracketA,
    bracketB,
    matches: buildTournamentMatches(tournament.id, bracketA, bracketB)
  };
}

export function resetTournamentProgress(tournament: Tournament): Tournament {
  return {
    ...tournament,
    status: "SETUP",
    startedAt: undefined,
    completedAt: undefined,
    championTeamId: undefined,
    matches: buildTournamentMatches(
      tournament.id,
      tournament.bracketA,
      tournament.bracketB
    )
  };
}
