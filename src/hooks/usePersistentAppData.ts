import { useCallback, useEffect, useRef, useState } from "react";
import type { AppData } from "../models";
import {
  createEmptyAppData,
  loadAppData,
  replaceAppData,
  saveAppData
} from "../services/storage/db";
import { nowIso } from "../utils/time";

export function usePersistentAppData() {
  const [data, setDataState] = useState<AppData>(createEmptyAppData);
  const [ready, setReady] = useState(false);
  const saveTimer = useRef<number | undefined>();

  useEffect(() => {
    let mounted = true;
    loadAppData()
      .then((loaded) => {
        if (!mounted) return;
        setDataState(loaded);
        setReady(true);
      })
      .catch(() => {
        if (!mounted) return;
        setReady(true);
      });
    return () => {
      mounted = false;
    };
  }, []);

  useEffect(() => {
    if (!ready) return;
    window.clearTimeout(saveTimer.current);
    saveTimer.current = window.setTimeout(() => {
      saveAppData(data).catch(() => undefined);
    }, 150);
    return () => window.clearTimeout(saveTimer.current);
  }, [data, ready]);

  const setData = useCallback((updater: AppData | ((current: AppData) => AppData)) => {
    setDataState((current) => {
      const next = typeof updater === "function" ? updater(current) : updater;
      return { ...next, updatedAt: nowIso() };
    });
  }, []);

  const importData = useCallback(async (nextData: AppData) => {
    await replaceAppData(nextData);
    setDataState({ ...nextData, updatedAt: nowIso() });
  }, []);

  return { data, setData, ready, importData };
}
