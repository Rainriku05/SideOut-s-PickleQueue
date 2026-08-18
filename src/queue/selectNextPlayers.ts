import type { QueueAlgorithmConfig } from "../config/queueAlgorithmConfig";
import type { QueueMode, SessionPlayer } from "../models";
import { calculatePlayerPriority, type PlayerPriority } from "./calculatePlayerPriority";

export interface SelectedPlayer {
  sessionPlayer: SessionPlayer;
  priority: PlayerPriority;
}

function byFifo(a: SessionPlayer, b: SessionPlayer): number {
  const aTime = new Date(a.queueJoinedAt ?? a.joinedAt).getTime();
  const bTime = new Date(b.queueJoinedAt ?? b.joinedAt).getTime();
  if (aTime !== bTime) return aTime - bTime;
  return a.queueOrder - b.queueOrder;
}

function sortFairly(
  players: SessionPlayer[],
  nowIso: string,
  config: QueueAlgorithmConfig
): SelectedPlayer[] {
  const scored = players.map((sessionPlayer) => ({
    sessionPlayer,
    priority: calculatePlayerPriority(sessionPlayer, players, nowIso, config)
  }));

  return scored.sort((a, b) => {
    const waitDifference = b.priority.waitingMinutes - a.priority.waitingMinutes;
    if (Math.abs(waitDifference) >= config.fifoDominanceMinutes) {
      return waitDifference > 0 ? 1 : -1;
    }

    const scoreDifference = b.priority.score - a.priority.score;
    if (Math.abs(scoreDifference) > 0.001) return scoreDifference;
    return byFifo(a.sessionPlayer, b.sessionPlayer);
  });
}

export function selectNextPlayers(
  sessionPlayers: SessionPlayer[],
  nowIso: string,
  mode: QueueMode,
  config: QueueAlgorithmConfig,
  count = 4
): SelectedPlayer[] {
  const waiting = sessionPlayers
    .filter((player) => player.status === "WAITING")
    .sort(byFifo);

  if (waiting.length < count) return [];

  if (mode === "PURE_FIFO") {
    return waiting.slice(0, count).map((sessionPlayer) => ({
      sessionPlayer,
      priority: calculatePlayerPriority(sessionPlayer, waiting, nowIso, config)
    }));
  }

  const restedPlayers = waiting.filter((player) => player.consecutiveGames === 0);
  const pool = restedPlayers.length >= count ? restedPlayers : waiting;
  return sortFairly(pool, nowIso, config).slice(0, count);
}

export function selectNextPlayerIds(
  sessionPlayers: SessionPlayer[],
  nowIso: string,
  mode: QueueMode,
  config: QueueAlgorithmConfig,
  count = 4
): string[] {
  return selectNextPlayers(sessionPlayers, nowIso, mode, config, count).map(
    (selected) => selected.sessionPlayer.playerId
  );
}
