import type { AppData } from "../models";
import { nowIso } from "../utils/time";

export function stripUndo(data: AppData): Omit<AppData, "lastUndoSnapshot"> {
  const { lastUndoSnapshot: _lastUndoSnapshot, ...rest } = data;
  return rest;
}

export function withUndo(current: AppData, label: string, next: AppData): AppData {
  return {
    ...next,
    lastUndoSnapshot: {
      label,
      createdAt: nowIso(),
      data: stripUndo(current)
    }
  };
}

export function restoreUndo(current: AppData): AppData {
  if (!current.lastUndoSnapshot) return current;
  return {
    ...current.lastUndoSnapshot.data,
    lastUndoSnapshot: undefined,
    updatedAt: nowIso()
  };
}
