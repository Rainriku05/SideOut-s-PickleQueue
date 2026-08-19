import { appConfig } from "../../config/appConfig";
import type { AppData } from "../../models";
import { nowIso } from "../../utils/time";

const DB_NAME = "picklequeue";
const STORE_NAME = "snapshots";
const DATA_KEY = "app-data";
const LOCAL_STORAGE_KEY = "picklequeue:fallback";

export const defaultSettings = {
  theme: "system",
  minimumRankedGames: 5,
  recordWinners: true,
  minimumRestMinutes: 8,
  partnerVarietyStrength: "normal",
  skillBalancing: true,
  developerMode: true
} as const;

export function createEmptyAppData(): AppData {
  return {
    version: appConfig.dataVersion,
    players: [],
    sessions: [],
    sessionPlayers: [],
    courts: [],
    matches: [],
    tournaments: [],
    settings: { ...defaultSettings },
    updatedAt: nowIso()
  };
}

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function withStore<T>(
  mode: IDBTransactionMode,
  action: (store: IDBObjectStore) => IDBRequest<T>
): Promise<T> {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(STORE_NAME, mode);
    const request = action(transaction.objectStore(STORE_NAME));
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
    transaction.oncomplete = () => db.close();
    transaction.onerror = () => {
      db.close();
      reject(transaction.error);
    };
  });
}

export async function loadAppData(): Promise<AppData> {
  if (!("indexedDB" in window)) {
    const fallback = localStorage.getItem(LOCAL_STORAGE_KEY);
    return fallback ? { ...createEmptyAppData(), ...JSON.parse(fallback) } : createEmptyAppData();
  }

  const stored = await withStore<AppData | undefined>("readonly", (store) =>
    store.get(DATA_KEY)
  );
  return stored ? { ...createEmptyAppData(), ...stored } : createEmptyAppData();
}

export async function saveAppData(data: AppData): Promise<void> {
  const payload = { ...data, updatedAt: nowIso() };
  if (!("indexedDB" in window)) {
    localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(payload));
    return;
  }
  await withStore<IDBValidKey>("readwrite", (store) => store.put(payload, DATA_KEY));
}

export async function replaceAppData(data: AppData): Promise<void> {
  await saveAppData({ ...createEmptyAppData(), ...data, updatedAt: nowIso() });
}

export function validateImportedData(value: unknown): value is AppData {
  if (!value || typeof value !== "object") return false;
  const candidate = value as Partial<AppData>;
  return (
    Array.isArray(candidate.players) &&
    Array.isArray(candidate.sessions) &&
    Array.isArray(candidate.sessionPlayers) &&
    Array.isArray(candidate.courts) &&
    Array.isArray(candidate.matches) &&
    (candidate.tournaments === undefined || Array.isArray(candidate.tournaments)) &&
    typeof candidate.settings === "object"
  );
}
