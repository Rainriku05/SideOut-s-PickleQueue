import type { Tournament, TournamentMatchCode } from "../models";
import {
  clearMatchProgress,
  hasPlayoffProgress,
  refreshPlayoffMatches
} from "./refreshPlayoffs";

export function resetDownstreamMatches(
  tournament: Tournament,
  fromMatchCode: TournamentMatchCode
): Tournament {
  const match = tournament.matches.find((item) => item.code === fromMatchCode);
  if (!match) return tournament;

  if (match.stage === "ROUND_ROBIN") {
    return refreshPlayoffMatches({
      ...tournament,
      status: tournament.status === "COMPLETED" ? "ACTIVE" : tournament.status,
      championTeamId: undefined,
      completedAt: undefined
    });
  }

  if (match.code === "SF1" || match.code === "SF2") {
    return refreshPlayoffMatches(tournament);
  }

  return tournament;
}

export function resetTournamentMatchResult(
  tournament: Tournament,
  matchId: string
): Tournament {
  const match = tournament.matches.find((item) => item.id === matchId);
  if (!match) return tournament;

  const cleared: Tournament = {
    ...tournament,
    status: tournament.status === "COMPLETED" ? "ACTIVE" : tournament.status,
    championTeamId: undefined,
    completedAt: undefined,
    matches: tournament.matches.map((item) =>
      item.id === match.id ? clearMatchProgress(item) : item
    )
  };

  return resetDownstreamMatches(cleared, match.code);
}

export function hasStartedDownstreamResult(
  tournament: Tournament,
  fromMatchCode: TournamentMatchCode
): boolean {
  const match = tournament.matches.find((item) => item.code === fromMatchCode);
  if (!match) return false;

  if (match.stage === "ROUND_ROBIN") return hasPlayoffProgress(tournament);

  if (match.code === "SF1" || match.code === "SF2") {
    return tournament.matches.some(
      (item) =>
        item.code === "CHAMPIONSHIP" &&
        (item.status === "PLAYING" || item.status === "COMPLETED")
    );
  }

  return false;
}
