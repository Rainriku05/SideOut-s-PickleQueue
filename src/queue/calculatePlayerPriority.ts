import type { QueueAlgorithmConfig } from "../config/queueAlgorithmConfig";
import type { SessionPlayer } from "../models";
import { minutesBetween } from "../utils/time";

export interface PlayerPriority {
  playerId: string;
  score: number;
  waitingMinutes: number;
  restMinutes: number;
  gamesSatOut: number;
  gamesPlayed: number;
  consecutiveGames: number;
  priorityGroup: "HIGH" | "NORMAL";
  isFirstGamePriority: boolean;
  isStarvationPriority: boolean;
  explanation: string[];
}

export function calculatePlayerPriority(
  sessionPlayer: SessionPlayer,
  allWaitingPlayers: SessionPlayer[],
  nowIso: string,
  config: QueueAlgorithmConfig
): PlayerPriority {
  const waitingMinutes = minutesBetween(sessionPlayer.queueJoinedAt, nowIso);
  const maxGamesPlayed = Math.max(
    sessionPlayer.gamesPlayed,
    ...allWaitingPlayers.map((player) => player.gamesPlayed)
  );
  const gamesPlayedDeficit = Math.max(0, maxGamesPlayed - sessionPlayer.gamesPlayed);
  const restMinutes = minutesBetween(sessionPlayer.lastPlayedAt, nowIso);
  const restBonus =
    Math.min(restMinutes, config.minimumRestMinutes) * config.restBonusWeight;
  const isFirstGamePriority = sessionPlayer.gamesPlayed === 0;
  const isStarvationPriority =
    sessionPlayer.gamesSatOut >= config.starvationGamesSatOutThreshold ||
    waitingMinutes >= config.longWaitPriorityMinutes;
  const firstGameBonus = isFirstGamePriority ? config.firstGameBonus : 0;

  const score =
    waitingMinutes * config.waitTimeWeight +
    sessionPlayer.gamesSatOut * config.gamesSatOutWeight +
    gamesPlayedDeficit * config.gamesPlayedBalanceWeight +
    firstGameBonus +
    restBonus -
    sessionPlayer.consecutiveGames * config.consecutiveGamePenalty;

  const explanation = [
    `Waiting ${Math.floor(waitingMinutes)} min`,
    `Sat out ${sessionPlayer.gamesSatOut} game${sessionPlayer.gamesSatOut === 1 ? "" : "s"}`,
    `${sessionPlayer.gamesPlayed} game${sessionPlayer.gamesPlayed === 1 ? "" : "s"} played`
  ];

  if (sessionPlayer.consecutiveGames > 0) {
    explanation.push("Recently played, so rest is preferred when possible");
  }

  if (isFirstGamePriority) {
    explanation.push("First game priority");
  }

  if (sessionPlayer.gamesSatOut >= config.starvationGamesSatOutThreshold) {
    explanation.push("Sat out multiple rotations");
  }

  if (waitingMinutes >= config.longWaitPriorityMinutes) {
    explanation.push("Long wait safeguard");
  }

  if (gamesPlayedDeficit > 0) {
    explanation.push(`${gamesPlayedDeficit} fewer game${gamesPlayedDeficit === 1 ? "" : "s"} than the busiest player`);
  }

  return {
    playerId: sessionPlayer.playerId,
    score,
    waitingMinutes,
    restMinutes,
    gamesSatOut: sessionPlayer.gamesSatOut,
    gamesPlayed: sessionPlayer.gamesPlayed,
    consecutiveGames: sessionPlayer.consecutiveGames,
    priorityGroup:
      isFirstGamePriority || isStarvationPriority ? "HIGH" : "NORMAL",
    isFirstGamePriority,
    isStarvationPriority,
    explanation
  };
}
