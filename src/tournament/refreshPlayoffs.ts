import type { Tournament, TournamentMatch, TournamentMatchCode } from "../models";
import { calculateTournamentStandings } from "./calculateStandings";

export function statusFor(match: TournamentMatch): TournamentMatch["status"] {
  if (match.winnerTeamId) return "COMPLETED";
  if (match.startedAt) return "PLAYING";
  return match.team1Id && match.team2Id ? "READY" : "PENDING";
}

export function clearMatchProgress(match: TournamentMatch): TournamentMatch {
  const next = {
    ...match,
    winnerTeamId: undefined,
    team1Score: undefined,
    team2Score: undefined,
    score: undefined,
    startedAt: undefined,
    completedAt: undefined
  };
  return { ...next, status: statusFor(next) };
}

function updateParticipants(
  match: TournamentMatch,
  team1Id: string | undefined,
  team2Id: string | undefined
): TournamentMatch {
  const changed = match.team1Id !== team1Id || match.team2Id !== team2Id;
  const next = changed ? clearMatchProgress(match) : match;
  return {
    ...next,
    team1Id,
    team2Id,
    status: statusFor({ ...next, team1Id, team2Id })
  };
}

function matchByCode(
  matches: TournamentMatch[],
  code: TournamentMatchCode
): TournamentMatch | undefined {
  return matches.find((match) => match.code === code);
}

export function playoffParticipantIds(tournament: Tournament): string[] {
  return tournament.matches
    .filter((match) => match.stage !== "ROUND_ROBIN")
    .flatMap((match) => [match.team1Id, match.team2Id])
    .filter((teamId): teamId is string => Boolean(teamId));
}

export function hasPlayoffProgress(tournament: Tournament): boolean {
  return tournament.matches.some(
    (match) =>
      match.stage !== "ROUND_ROBIN" &&
      (match.status === "PLAYING" || match.status === "COMPLETED")
  );
}

export function refreshPlayoffMatches(tournament: Tournament): Tournament {
  const standings = calculateTournamentStandings(tournament);
  const sf1Team1Id = standings.A.qualifiers?.[0];
  const sf1Team2Id = standings.B.qualifiers?.[1];
  const sf2Team1Id = standings.B.qualifiers?.[0];
  const sf2Team2Id = standings.A.qualifiers?.[1];

  let matches = tournament.matches.map((match) => {
    if (match.code === "SF1") return updateParticipants(match, sf1Team1Id, sf1Team2Id);
    if (match.code === "SF2") return updateParticipants(match, sf2Team1Id, sf2Team2Id);
    return match;
  });

  const sf1 = matchByCode(matches, "SF1");
  const sf2 = matchByCode(matches, "SF2");
  const championshipTeam1Id =
    sf1?.status === "COMPLETED" ? sf1.winnerTeamId : undefined;
  const championshipTeam2Id =
    sf2?.status === "COMPLETED" ? sf2.winnerTeamId : undefined;

  matches = matches.map((match) =>
    match.code === "CHAMPIONSHIP"
      ? updateParticipants(match, championshipTeam1Id, championshipTeam2Id)
      : match
  );

  const championship = matchByCode(matches, "CHAMPIONSHIP");
  return {
    ...tournament,
    matches,
    championTeamId:
      championship?.status === "COMPLETED" ? championship.winnerTeamId : undefined,
    completedAt:
      championship?.status === "COMPLETED" ? championship.completedAt : undefined,
    status:
      championship?.status === "COMPLETED"
        ? "COMPLETED"
        : tournament.status === "COMPLETED"
          ? "ACTIVE"
          : tournament.status
  };
}
