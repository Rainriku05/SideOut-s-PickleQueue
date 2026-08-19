import type { QueueAlgorithmConfig } from "../config/queueAlgorithmConfig";
import type { QueueMode, SessionPlayer } from "../models";
import { calculatePlayerPriority, type PlayerPriority } from "./calculatePlayerPriority";

export interface SelectedPlayer {
  sessionPlayer: SessionPlayer;
  priority: PlayerPriority;
}

function byFifo(a: SessionPlayer, b: SessionPlayer): number {
  if (a.queueOrder !== b.queueOrder) return a.queueOrder - b.queueOrder;
  const aTime = new Date(a.queueJoinedAt ?? a.joinedAt).getTime();
  const bTime = new Date(b.queueJoinedAt ?? b.joinedAt).getTime();
  return aTime - bTime;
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
    if (a.priority.priorityGroup !== b.priority.priorityGroup) {
      return a.priority.priorityGroup === "HIGH" ? -1 : 1;
    }

    if (a.priority.priorityGroup === "HIGH") {
      if (a.priority.isFirstGamePriority && b.priority.isFirstGamePriority) {
        return byFifo(a.sessionPlayer, b.sessionPlayer);
      }

      const waitDifference = b.priority.waitingMinutes - a.priority.waitingMinutes;
      if (Math.abs(waitDifference) > 0.001) return waitDifference;
      return byFifo(a.sessionPlayer, b.sessionPlayer);
    }

    const satOutDifference = b.priority.gamesSatOut - a.priority.gamesSatOut;
    if (satOutDifference !== 0) return satOutDifference;

    const restDifference = b.priority.restMinutes - a.priority.restMinutes;
    if (Math.abs(restDifference) > 0.001) return restDifference;

    const waitDifference = b.priority.waitingMinutes - a.priority.waitingMinutes;
    if (Math.abs(waitDifference) > 0.001) return waitDifference;

    const gamesPlayedDifference = a.priority.gamesPlayed - b.priority.gamesPlayed;
    if (gamesPlayedDifference !== 0) return gamesPlayedDifference;

    return byFifo(a.sessionPlayer, b.sessionPlayer);
  });
}

export function rankWaitingPlayers(
  sessionPlayers: SessionPlayer[],
  nowIso: string,
  mode: QueueMode,
  config: QueueAlgorithmConfig,
  count = 4
): SelectedPlayer[] {
  const waiting = sessionPlayers
    .filter((player) => player.status === "WAITING")
    .sort(byFifo);

  if (waiting.length === 0) return [];

  if (mode === "PURE_FIFO") {
    return waiting.map((sessionPlayer) => ({
      sessionPlayer,
      priority: calculatePlayerPriority(sessionPlayer, waiting, nowIso, config)
    }));
  }

  const restedPlayers = waiting.filter((player) => player.consecutiveGames === 0);
  const pool = restedPlayers.length >= count ? restedPlayers : waiting;
  return sortFairly(pool, nowIso, config);
}

function selectedGroupKey(selectedPlayers: SelectedPlayer[]): string {
  return selectedPlayers
    .map((selected) => selected.sessionPlayer.playerId)
    .sort()
    .join("|");
}

function buildPlayerGroupOptions(
  rankedPlayers: SelectedPlayer[],
  count: number,
  rankByPlayerId: Map<string, number>
): Array<{ selectedPlayers: SelectedPlayer[]; queueScore: number }> {
  const options: Array<{ selectedPlayers: SelectedPlayer[]; queueScore: number }> = [];

  function visit(startIndex: number, group: SelectedPlayer[]): void {
    if (group.length === count) {
      options.push({
        selectedPlayers: [...group],
        queueScore: group.reduce(
          (sum, selected) =>
            sum + (rankByPlayerId.get(selected.sessionPlayer.playerId) ?? 999),
          0
        )
      });
      return;
    }

    for (
      let index = startIndex;
      index <= rankedPlayers.length - (count - group.length);
      index += 1
    ) {
      group.push(rankedPlayers[index]);
      visit(index + 1, group);
      group.pop();
    }
  }

  visit(0, []);
  return options.sort((a, b) => {
    if (a.queueScore !== b.queueScore) return a.queueScore - b.queueScore;
    return selectedGroupKey(a.selectedPlayers).localeCompare(selectedGroupKey(b.selectedPlayers));
  });
}

export function selectNextPlayerGroups(
  sessionPlayers: SessionPlayer[],
  nowIso: string,
  mode: QueueMode,
  config: QueueAlgorithmConfig,
  count = 4,
  maxGroups = 12
): SelectedPlayer[][] {
  const rankedPlayers = rankWaitingPlayers(sessionPlayers, nowIso, mode, config, count);
  if (rankedPlayers.length < count) return [];

  const rankByPlayerId = new Map(
    rankedPlayers.map((selected, index) => [
      selected.sessionPlayer.playerId,
      index
    ])
  );
  const highPriorityPlayers = rankedPlayers.filter(
    (selected) => selected.priority.priorityGroup === "HIGH"
  );
  const mandatoryPlayers =
    highPriorityPlayers.length > 0 && highPriorityPlayers.length < count
      ? highPriorityPlayers
      : [];
  const mandatoryPlayerIds = new Set(
    mandatoryPlayers.map((selected) => selected.sessionPlayer.playerId)
  );
  const candidatePool =
    highPriorityPlayers.length >= count
      ? highPriorityPlayers
      : rankedPlayers.filter(
          (selected) => !mandatoryPlayerIds.has(selected.sessionPlayer.playerId)
        );
  const playersNeeded = count - mandatoryPlayers.length;
  const defaultGroup = rankedPlayers.slice(0, count);
  const seen = new Set([selectedGroupKey(defaultGroup)]);
  const options = [defaultGroup];
  const candidateCount = Math.min(candidatePool.length, Math.max(playersNeeded, 10));

  for (const option of buildPlayerGroupOptions(
    candidatePool.slice(0, candidateCount),
    playersNeeded,
    rankByPlayerId
  )) {
    if (options.length >= maxGroups) break;
    const selectedPlayers = [...mandatoryPlayers, ...option.selectedPlayers].sort(
      (a, b) =>
        (rankByPlayerId.get(a.sessionPlayer.playerId) ?? 999) -
        (rankByPlayerId.get(b.sessionPlayer.playerId) ?? 999)
    );
    const key = selectedGroupKey(selectedPlayers);
    if (seen.has(key)) continue;
    seen.add(key);
    options.push(selectedPlayers);
  }

  return options;
}

export function selectNextPlayers(
  sessionPlayers: SessionPlayer[],
  nowIso: string,
  mode: QueueMode,
  config: QueueAlgorithmConfig,
  count = 4
): SelectedPlayer[] {
  const rankedPlayers = rankWaitingPlayers(sessionPlayers, nowIso, mode, config, count);
  if (rankedPlayers.length < count) return [];
  return rankedPlayers.slice(0, count);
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
