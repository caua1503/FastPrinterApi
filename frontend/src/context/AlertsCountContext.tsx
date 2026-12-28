import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { isPreviewMode } from "../config/env";
import { initialAlertHistory } from "../data/mockData";
import { listAlertHistory } from "../services/history";
import { useAuth } from "./AuthContext";

const ACK_STORAGE_PREFIX = "fastprinter-ack-alerts";

function getAckStorageKey(userId: number | undefined): string {
  return `${ACK_STORAGE_PREFIX}:${userId ?? "anon"}`;
}

function daysAgoIso(days: number): string {
  const date = new Date();
  date.setDate(date.getDate() - days);
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function readAcknowledgedIds(storageKey: string): number[] {
  try {
    const raw = window.localStorage.getItem(storageKey);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((id): id is number => typeof id === "number" && Number.isFinite(id));
  } catch {
    return [];
  }
}

function writeAcknowledgedIds(storageKey: string, ids: number[]): void {
  try {
    window.localStorage.setItem(storageKey, JSON.stringify(ids));
  } catch {
    // Ignore storage failures (e.g. private browsing quota).
  }
}

interface AlertsCountContextValue {
  pendingCount: number;
  acknowledgedIds: Set<number>;
  acknowledgeAlert: (id: number) => void;
  acknowledgeMany: (ids: number[]) => void;
  syncAlertIds: (ids: number[]) => void;
  refreshAlertsCount: () => Promise<void>;
}

const AlertsCountContext = createContext<AlertsCountContextValue | null>(null);

export function AlertsCountProvider({ children }: { children: React.ReactNode }) {
  const { isAuthenticated, user, hasRole } = useAuth();
  const storageKey = getAckStorageKey(user?.id);
  const [alertIds, setAlertIds] = useState<number[]>(() =>
    isPreviewMode ? initialAlertHistory.map((item) => item.id) : []
  );
  const [ackList, setAckList] = useState<number[]>(() => readAcknowledgedIds(storageKey));

  useEffect(() => {
    setAckList(readAcknowledgedIds(storageKey));
  }, [storageKey]);

  const acknowledgedIds = useMemo(() => new Set(ackList), [ackList]);

  const pruneAckList = useCallback(
    (validIds: number[]) => {
      const validSet = new Set(validIds);
      setAckList((prev) => {
        const next = prev.filter((id) => validSet.has(id));
        if (next.length === prev.length) return prev;
        writeAcknowledgedIds(storageKey, next);
        return next;
      });
    },
    [storageKey]
  );

  const syncAlertIds = useCallback(
    (ids: number[]) => {
      setAlertIds(ids);
      pruneAckList(ids);
    },
    [pruneAckList]
  );

  const acknowledgeAlert = useCallback(
    (id: number) => {
      setAckList((prev) => {
        if (prev.includes(id)) return prev;
        const next = [...prev, id];
        writeAcknowledgedIds(storageKey, next);
        return next;
      });
    },
    [storageKey]
  );

  const acknowledgeMany = useCallback(
    (ids: number[]) => {
      setAckList((prev) => {
        const nextSet = new Set(prev);
        let changed = false;
        for (const id of ids) {
          if (!nextSet.has(id)) {
            nextSet.add(id);
            changed = true;
          }
        }
        if (!changed) return prev;
        const next = Array.from(nextSet);
        writeAcknowledgedIds(storageKey, next);
        return next;
      });
    },
    [storageKey]
  );

  const refreshAlertsCount = useCallback(async () => {
    if (!isAuthenticated || user?.first_access || !hasRole("member")) {
      setAlertIds([]);
      return;
    }

    if (isPreviewMode) {
      const ids = initialAlertHistory.map((item) => item.id);
      setAlertIds(ids);
      pruneAckList(ids);
      return;
    }

    try {
      const response = await listAlertHistory({
        time_start: daysAgoIso(30),
        time_end: daysAgoIso(0),
        limit: 100,
        offset: 0,
        order_by: "desc",
      });
      const ids = response.historys.map((item) => item.id);
      setAlertIds(ids);
      pruneAckList(ids);
    } catch {
      // Non-blocking: sidebar badge degrades silently if alerts endpoint fails.
    }
  }, [isAuthenticated, user?.first_access, hasRole, pruneAckList]);

  useEffect(() => {
    void refreshAlertsCount();
  }, [refreshAlertsCount]);

  const pendingCount = useMemo(() => {
    let count = 0;
    for (const id of alertIds) {
      if (!acknowledgedIds.has(id)) count += 1;
    }
    return count;
  }, [alertIds, acknowledgedIds]);

  const value = useMemo<AlertsCountContextValue>(
    () => ({
      pendingCount,
      acknowledgedIds,
      acknowledgeAlert,
      acknowledgeMany,
      syncAlertIds,
      refreshAlertsCount,
    }),
    [pendingCount, acknowledgedIds, acknowledgeAlert, acknowledgeMany, syncAlertIds, refreshAlertsCount]
  );

  return <AlertsCountContext.Provider value={value}>{children}</AlertsCountContext.Provider>;
}

export function useAlertsCount(): AlertsCountContextValue {
  const ctx = useContext(AlertsCountContext);
  if (!ctx) {
    throw new Error("useAlertsCount deve ser usado dentro de AlertsCountProvider");
  }
  return ctx;
}
