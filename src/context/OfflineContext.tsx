import React, { createContext, useContext, useState, useEffect, useCallback, ReactNode } from 'react';
import { Platform } from 'react-native';
import { getOfflineSalesQueue, getOfflineExpensesQueue } from '@/src/lib/dbOffline';
import { syncOfflineData, SyncResult } from '@/src/lib/syncEngine';

interface OfflineContextType {
  isOffline: boolean;
  pendingSalesCount: number;
  pendingExpensesCount: number;
  totalPendingCount: number;
  isSyncing: boolean;
  syncNow: () => Promise<SyncResult>;
  refreshPendingCounts: () => Promise<void>;
}

const OfflineContext = createContext<OfflineContextType>({
  isOffline: false,
  pendingSalesCount: 0,
  pendingExpensesCount: 0,
  totalPendingCount: 0,
  isSyncing: false,
  syncNow: async () => ({ salesSynced: 0, expensesSynced: 0, errors: [] }),
  refreshPendingCounts: async () => {},
});

export function OfflineProvider({ children }: { children: ReactNode }) {
  const [isOffline, setIsOffline] = useState(false);
  const [pendingSalesCount, setPendingSalesCount] = useState(0);
  const [pendingExpensesCount, setPendingExpensesCount] = useState(0);
  const [isSyncing, setIsSyncing] = useState(false);

  const refreshPendingCounts = useCallback(async () => {
    try {
      const salesQueue = await getOfflineSalesQueue();
      const expQueue = await getOfflineExpensesQueue();
      setPendingSalesCount(salesQueue.length);
      setPendingExpensesCount(expQueue.length);
    } catch (err) {
      console.warn('Erreur lecture files hors-ligne:', err);
    }
  }, []);

  const syncNow = useCallback(async (): Promise<SyncResult> => {
    if (isSyncing) return { salesSynced: 0, expensesSynced: 0, errors: [] };
    setIsSyncing(true);
    try {
      const result = await syncOfflineData();
      await refreshPendingCounts();
      return result;
    } catch (err: any) {
      console.warn('Erreur synchro manuelle:', err);
      return { salesSynced: 0, expensesSynced: 0, errors: [err.message] };
    } finally {
      setIsSyncing(false);
    }
  }, [isSyncing, refreshPendingCounts]);

  // Écoute de l'état de connexion réseau
  useEffect(() => {
    refreshPendingCounts();

    const checkOnlineStatus = async () => {
      if (Platform.OS === 'web' && typeof navigator !== 'undefined') {
        const offline = !navigator.onLine;
        setIsOffline(offline);
      }
    };

    checkOnlineStatus();

    let intervalId: any = null;
    if (Platform.OS === 'web' && typeof window !== 'undefined') {
      const handleOnline = () => {
        setIsOffline(false);
        syncNow();
      };
      const handleOffline = () => {
        setIsOffline(true);
      };

      window.addEventListener('online', handleOnline);
      window.addEventListener('offline', handleOffline);

      // Vérification périodique du nombre de transactions en attente
      intervalId = setInterval(() => {
        refreshPendingCounts();
        if (navigator.onLine && (pendingSalesCount > 0 || pendingExpensesCount > 0) && !isSyncing) {
          syncNow();
        }
      }, 15000);

      return () => {
        window.removeEventListener('online', handleOnline);
        window.removeEventListener('offline', handleOffline);
        if (intervalId) clearInterval(intervalId);
      };
    } else {
      intervalId = setInterval(() => {
        refreshPendingCounts();
      }, 10000);
      return () => {
        if (intervalId) clearInterval(intervalId);
      };
    }
  }, [refreshPendingCounts, syncNow, pendingSalesCount, pendingExpensesCount, isSyncing]);

  const totalPendingCount = pendingSalesCount + pendingExpensesCount;

  return (
    <OfflineContext.Provider
      value={{
        isOffline,
        pendingSalesCount,
        pendingExpensesCount,
        totalPendingCount,
        isSyncing,
        syncNow,
        refreshPendingCounts,
      }}
    >
      {children}
    </OfflineContext.Provider>
  );
}

export function useOffline() {
  return useContext(OfflineContext);
}
