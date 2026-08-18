import type { QueueAlgorithmConfig } from "../config/queueAlgorithmConfig";
import type { Court, QueueMode, SessionPlayer } from "../models";
import { selectNextPlayers, type SelectedPlayer } from "./selectNextPlayers";

export interface CourtAllocation {
  court: Court;
  selectedPlayers: SelectedPlayer[];
}

export function allocateAvailableCourts(
  courts: Court[],
  sessionPlayers: SessionPlayer[],
  nowIso: string,
  mode: QueueMode,
  config: QueueAlgorithmConfig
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
  const selected = selectNextPlayers(
    sessionPlayers,
    nowIso,
    mode,
    config,
    totalPlayersNeeded
  );

  const allocations: CourtAllocation[] = [];
  for (let index = 0; index < courtsToFill; index += 1) {
    allocations.push({
      court: availableCourts[index],
      selectedPlayers: selected.slice(index * 4, index * 4 + 4)
    });
  }
  return allocations;
}
