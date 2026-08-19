import type { Tournament } from "../models";
import { refreshPlayoffMatches, statusFor } from "./refreshPlayoffs";

function validScore(score: number | undefined): score is number {
  return typeof score === "number" && Number.isFinite(score) && score >= 0;
}

function normalizeScores(
  winnerTeamId: string,
  team1Id: string,
  team2Id: string,
  team1Score?: number,
  team2Score?: number
): { team1Score?: number; team2Score?: number } | undefined {
  const hasTeam1Score = validScore(team1Score);
  const hasTeam2Score = validScore(team2Score);
  if (!hasTeam1Score && !hasTeam2Score) return {};
  if (!hasTeam1Score || !hasTeam2Score || team1Score === team2Score) {
    return undefined;
  }

  const scoreWinner = team1Score > team2Score ? team1Id : team2Id;
  if (scoreWinner !== winnerTeamId) return undefined;
  return { team1Score, team2Score };
}

export function startTournament(tournament: Tournament, startedAt: string): Tournament {
  if (tournament.status !== "SETUP") return tournament;
  const refreshed = refreshPlayoffMatches(tournament);
  return {
    ...refreshed,
    status: "ACTIVE",
    startedAt,
    matches: refreshed.matches.map((match) => ({
      ...match,
      status: statusFor(match)
    }))
  };
}

export function startTournamentMatch(
  tournament: Tournament,
  matchId: string,
  startedAt: string
): Tournament {
  if (tournament.status === "SETUP") return tournament;
  return {
    ...tournament,
    matches: tournament.matches.map((match) =>
      match.id === matchId && match.team1Id && match.team2Id && match.status === "READY"
        ? { ...match, status: "PLAYING", startedAt }
        : match
    )
  };
}

export function completeTournamentMatch(
  tournament: Tournament,
  matchId: string,
  winnerTeamId: string,
  completedAt: string,
  team1Score?: number,
  team2Score?: number
): Tournament {
  const match = tournament.matches.find((item) => item.id === matchId);
  if (tournament.status === "SETUP") return tournament;
  if (!match || !match.team1Id || !match.team2Id) return tournament;
  if (winnerTeamId !== match.team1Id && winnerTeamId !== match.team2Id) {
    return tournament;
  }

  const scores = normalizeScores(
    winnerTeamId,
    match.team1Id,
    match.team2Id,
    team1Score,
    team2Score
  );
  if (!scores) return tournament;

  const activeTournament: Tournament = {
    ...tournament,
    status: tournament.status === "COMPLETED" ? "ACTIVE" : tournament.status,
    completedAt: undefined,
    championTeamId: undefined,
    matches: tournament.matches.map((item) =>
      item.id === match.id
        ? {
            ...item,
            status: "COMPLETED",
            startedAt: item.startedAt ?? completedAt,
            completedAt,
            winnerTeamId,
            team1Score: scores.team1Score,
            team2Score: scores.team2Score,
            score:
              validScore(scores.team1Score) && validScore(scores.team2Score)
                ? `${scores.team1Score} - ${scores.team2Score}`
                : undefined
          }
        : item
    )
  };

  if (match.stage === "CHAMPIONSHIP") {
    return {
      ...activeTournament,
      status: "COMPLETED",
      championTeamId: winnerTeamId,
      completedAt
    };
  }

  return refreshPlayoffMatches(activeTournament);
}
