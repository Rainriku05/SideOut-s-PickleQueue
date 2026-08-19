import type { QueueAlgorithmConfig } from "../config/queueAlgorithmConfig";
import type { Court, QueueMode, SessionPlayer } from "../models";
import {
  rankWaitingPlayers,
  selectNextPlayers,
  type SelectedPlayer
} from "./selectNextPlayers";

export interface CourtAllocation {
  court: Court;
  selectedPlayers: SelectedPlayer[];
}

export function allocateAvailableCourts(
  courts: Court[],
  sessionPlayers: SessionPlayer[],
  nowIso: string,
  mode: QueueMode,
  config: QueueAlgorithmConfig,
  preferredFirstPlayerIds?: [string, string, string, string]
): CourtAllocation[] {
  const availableCourts = courts
    .filter((court) => !court.activeMatchId)
    .sort((a, b) => {
      const availableDiff =
        new Date(a.availableSince).getTime() - new Date(b.availableSince).getTime();
      if (availableDiff !== 0) return availableDiff;
      return a.courtNumber - b.courtNumber;
    });

  const waitingCount = sessionPlayers.filter((player) => player.status === "WAITING").length;
  const courtsToFill = Math.min(availableCourts.length, Math.floor(waitingCount / 4));
  if (courtsToFill === 0) return [];

  const totalPlayersNeeded = courtsToFill * 4;
  let selected = selectNextPlayers(
    sessionPlayers,
    nowIso,
    mode,
    config,
    totalPlayersNeeded
  );

  if (preferredFirstPlayerIds) {
    const selectedWaiting = rankWaitingPlayers(
      sessionPlayers,
      nowIso,
      mode,
      config,
      4
    );
    const selectedByPlayerId = new Map(
      selectedWaiting.map((player) => [player.sessionPlayer.playerId, player])
    );
    const preferred = preferredFirstPlayerIds
      .map((playerId) => selectedByPlayerId.get(playerId))
      .filter((player): player is SelectedPlayer => Boolean(player));

    if (preferred.length === 4) {
      const preferredIds = new Set(preferredFirstPlayerIds);
      selected = [
        ...preferred,
        ...selectedWaiting
          .filter((player) => !preferredIds.has(player.sessionPlayer.playerId))
          .slice(0, totalPlayersNeeded - preferred.length)
      ];
    }
  }

  const allocations: CourtAllocation[] = [];
  for (let index = 0; index < courtsToFill; index += 1) {
    allocations.push({
      court: availableCourts[index],
      selectedPlayers: selected.slice(index * 4, index * 4 + 4)
    });
  }
  return allocations;
}
