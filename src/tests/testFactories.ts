import type { AppData, Court, Match, Player, SessionPlayer } from "../models";
import { createEmptyAppData } from "../services/storage/db";

export function player(id: string, name = id): Player {
  return {
    id,
    name,
    color: "#116149",
    createdAt: "2026-08-19T08:00:00.000Z"
  };
}

export function sessionPlayer(
  playerId: string,
  overrides: Partial<SessionPlayer> = {}
): SessionPlayer {
  return {
    playerId,
    sessionId: "session_1",
    status: "WAITING",
    joinedAt: "2026-08-19T08:00:00.000Z",
    queueJoinedAt: "2026-08-19T08:00:00.000Z",
    queueOrder: Number(playerId.replace(/\D+/g, "")) || 1,
    gamesPlayed: 0,
    rankedGames: 0,
    wins: 0,
    losses: 0,
    consecutiveGames: 0,
    gamesSatOut: 0,
    totalWaitingMilliseconds: 0,
    totalPlayMilliseconds: 0,
    ...overrides
  };
}

export function court(id: string, courtNumber: number, overrides: Partial<Court> = {}): Court {
  return {
    id,
    sessionId: "session_1",
    courtNumber,
    availableSince: "2026-08-19T08:00:00.000Z",
    ...overrides
  };
}

export function completedMatch(
  id: string,
  teamA: [string, string],
  teamB: [string, string],
  winner?: "TEAM_A" | "TEAM_B",
  overrides: Partial<Match> = {}
): Match {
  return {
    id,
    sessionId: "session_1",
    courtId: "court_1",
    courtNumber: 1,
    teamA,
    teamB,
    winner,
    startedAt: "2026-08-19T08:00:00.000Z",
    completedAt: "2026-08-19T08:12:00.000Z",
    durationMilliseconds: 720000,
    resultRecorded: Boolean(winner),
    queueOrderAtSelection: [...teamA, ...teamB],
    ...overrides
  };
}

export function appData(overrides: Partial<AppData> = {}): AppData {
  return {
    ...createEmptyAppData(),
    ...overrides
  };
}
