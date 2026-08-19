import type { Tournament, TournamentMatch } from "../models";
import { calculateTournamentStandings } from "./calculateStandings";

export interface TournamentProgress {
  totalMatches: number;
  completedMatches: number;
  percent: number;
  roundRobinCompleted: number;
  roundRobinTotal: number;
  bracketACompleted: number;
  bracketATotal: number;
  bracketBCompleted: number;
  bracketBTotal: number;
  playoffCompleted: number;
  playoffTotal: number;
  championshipStatus: TournamentMatch["status"];
  readyMatches: TournamentMatch[];
}

export function calculateTournamentProgress(
  tournament: Tournament
): TournamentProgress {
  const totalMatches = tournament.matches.length;
  const completedMatches = tournament.matches.filter(
    (match) => match.status === "COMPLETED"
  ).length;
  const roundRobinMatches = tournament.matches.filter(
    (match) => match.stage === "ROUND_ROBIN"
  );
  const bracketAMatches = roundRobinMatches.filter((match) => match.bracket === "A");
  const bracketBMatches = roundRobinMatches.filter((match) => match.bracket === "B");
  const playoffMatches = tournament.matches.filter(
    (match) => match.stage !== "ROUND_ROBIN"
  );
  const championship = tournament.matches.find(
    (match) => match.stage === "CHAMPIONSHIP"
  );

  return {
    totalMatches,
    completedMatches,
    percent: totalMatches ? Math.round((completedMatches / totalMatches) * 100) : 0,
    roundRobinCompleted: roundRobinMatches.filter(
      (match) => match.status === "COMPLETED"
    ).length,
    roundRobinTotal: roundRobinMatches.length,
    bracketACompleted: bracketAMatches.filter((match) => match.status === "COMPLETED").length,
    bracketATotal: bracketAMatches.length,
    bracketBCompleted: bracketBMatches.filter((match) => match.status === "COMPLETED").length,
    bracketBTotal: bracketBMatches.length,
    playoffCompleted: playoffMatches.filter((match) => match.status === "COMPLETED").length,
    playoffTotal: playoffMatches.length,
    championshipStatus: championship?.status ?? "PENDING",
    readyMatches: tournament.matches
      .filter((match) => match.status === "PLAYING" || match.status === "READY")
      .sort((a, b) => a.order - b.order)
  };
}

function latestTeamActivity(tournament: Tournament): Map<string, number> {
  const map = new Map<string, number>();
  for (const match of tournament.matches) {
    const activityAt = match.completedAt ?? match.startedAt;
    if (!activityAt || !match.team1Id || !match.team2Id) continue;
    const time = new Date(activityAt).getTime();
    for (const teamId of [match.team1Id, match.team2Id]) {
      map.set(teamId, Math.max(map.get(teamId) ?? 0, time));
    }
  }
  return map;
}

export function teamRestWarning(
  tournament: Tournament,
  match: TournamentMatch
): string | undefined {
  if (match.stage !== "ROUND_ROBIN" || !match.team1Id || !match.team2Id) {
    return undefined;
  }
  const lastCompleted = tournament.matches
    .filter(
      (item) =>
        item.stage === "ROUND_ROBIN" &&
        item.bracket === match.bracket &&
        item.status === "COMPLETED" &&
        item.completedAt
    )
    .sort(
      (a, b) =>
        new Date(b.completedAt ?? "").getTime() -
        new Date(a.completedAt ?? "").getTime()
    )[0];

  if (
    lastCompleted &&
    [lastCompleted.team1Id, lastCompleted.team2Id].some((teamId) =>
      [match.team1Id, match.team2Id].includes(teamId)
    )
  ) {
    return "One team just finished a match. Play anyway or choose another ready match.";
  }

  return undefined;
}

export function recommendedNextTournamentMatch(
  tournament: Tournament
): TournamentMatch | undefined {
  const playing = tournament.matches
    .filter((match) => match.status === "PLAYING")
    .sort((a, b) => a.order - b.order)[0];
  if (playing) return playing;

  const standings = calculateTournamentStandings(tournament);
  const groupReady = tournament.matches.filter(
    (match) => match.stage === "ROUND_ROBIN" && match.status === "READY"
  );
  const playoffReady = tournament.matches.filter(
    (match) => match.stage !== "ROUND_ROBIN" && match.status === "READY"
  );
  const candidates =
    standings.A.isComplete && standings.B.isComplete && playoffReady.length > 0
      ? playoffReady
      : groupReady.length > 0
        ? groupReady
        : playoffReady;
  if (candidates.length === 0) return undefined;

  const latestActivity = latestTeamActivity(tournament);
  return [...candidates].sort((a, b) => {
    const aWarning = teamRestWarning(tournament, a) ? 1 : 0;
    const bWarning = teamRestWarning(tournament, b) ? 1 : 0;
    if (aWarning !== bWarning) return aWarning - bWarning;

    const aRest = Math.min(
      latestActivity.get(a.team1Id ?? "") ?? 0,
      latestActivity.get(a.team2Id ?? "") ?? 0
    );
    const bRest = Math.min(
      latestActivity.get(b.team1Id ?? "") ?? 0,
      latestActivity.get(b.team2Id ?? "") ?? 0
    );
    if (aRest !== bRest) return aRest - bRest;
    return a.order - b.order;
  })[0];
}
