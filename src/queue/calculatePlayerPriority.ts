import type { QueueAlgorithmConfig } from "../config/queueAlgorithmConfig";
import type { SessionPlayer } from "../models";
import { minutesBetween } from "../utils/time";

export interface PlayerPriority {
  playerId: string;
  score: number;
  waitingMinutes: number;
  gamesSatOut: number;
  gamesPlayed: number;
  consecutiveGames: number;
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

  const score =
    waitingMinutes * config.waitTimeWeight +
    sessionPlayer.gamesSatOut * config.gamesSatOutWeight +
    gamesPlayedDeficit * config.gamesPlayedBalanceWeight +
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

  if (gamesPlayedDeficit > 0) {
    explanation.push(`${gamesPlayedDeficit} fewer game${gamesPlayedDeficit === 1 ? "" : "s"} than the busiest player`);
  }

  return {
    playerId: sessionPlayer.playerId,
    score,
    waitingMinutes,
    gamesSatOut: sessionPlayer.gamesSatOut,
    gamesPlayed: sessionPlayer.gamesPlayed,
    consecutiveGames: sessionPlayer.consecutiveGames,
    explanation
  };
}
