import React, { createContext, useContext, useEffect, useState, useCallback } from 'react';
import { AppState, AppStateStatus } from 'react-native';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/src/context/AuthContext';

interface RealtimeContextType {
  stockRefreshSignal: number;
  ventesRefreshSignal: number;
  depensesRefreshSignal: number;
  reliquatsRefreshSignal: number;
  lastEventTime: number;
  triggerManualRefresh: () => void;
}

const RealtimeContext = createContext<RealtimeContextType>({
  stockRefreshSignal: 0,
  ventesRefreshSignal: 0,
  depensesRefreshSignal: 0,
  reliquatsRefreshSignal: 0,
  lastEventTime: Date.now(),
  triggerManualRefresh: () => {},
});

export function RealtimeProvider({ children }: { children: React.ReactNode }) {
  const { profile, boutique } = useAuth();
  const boutiqueId = profile?.boutique_id ?? boutique?.id;

  const [stockRefreshSignal, setStockRefreshSignal] = useState(0);
  const [ventesRefreshSignal, setVentesRefreshSignal] = useState(0);
  const [depensesRefreshSignal, setDepensesRefreshSignal] = useState(0);
  const [reliquatsRefreshSignal, setReliquatsRefreshSignal] = useState(0);
  const [lastEventTime, setLastEventTime] = useState(Date.now());

  const triggerManualRefresh = useCallback(() => {
    setStockRefreshSignal(s => s + 1);
    setVentesRefreshSignal(s => s + 1);
    setDepensesRefreshSignal(s => s + 1);
    setReliquatsRefreshSignal(s => s + 1);
    setLastEventTime(Date.now());
  }, []);

  useEffect(() => {
    if (!boutiqueId) return;

    // 1. Abonnement WebSocket Supabase Realtime pour toutes les tables
    const channel = supabase
      .channel(`realtime_boutique_${boutiqueId}_${Date.now()}`)
      // Produits & Stocks
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'produits', filter: `boutique_id=eq.${boutiqueId}` },
        () => {
          setStockRefreshSignal(s => s + 1);
          setLastEventTime(Date.now());
        }
      )
      // Ventes & Chiffre d'Affaires
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'ventes', filter: `boutique_id=eq.${boutiqueId}` },
        () => {
          setVentesRefreshSignal(s => s + 1);
          setStockRefreshSignal(s => s + 1);
          setLastEventTime(Date.now());
        }
      )
      // Dépenses
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'depenses', filter: `boutique_id=eq.${boutiqueId}` },
        () => {
          setDepensesRefreshSignal(s => s + 1);
          setLastEventTime(Date.now());
        }
      )
      // Reliquats & Dettes clients
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'reliquats_clients', filter: `boutique_id=eq.${boutiqueId}` },
        () => {
          setReliquatsRefreshSignal(s => s + 1);
          setVentesRefreshSignal(s => s + 1);
          setLastEventTime(Date.now());
        }
      )
      // Paiements de reliquats
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'paiements_reliquats' },
        () => {
          setReliquatsRefreshSignal(s => s + 1);
          setVentesRefreshSignal(s => s + 1);
          setLastEventTime(Date.now());
        }
      )
      .subscribe((status) => {
        if (status === 'SUBSCRIBED') {
          triggerManualRefresh();
        }
      });

    // 2. Écouteur AppState : Rafraîchir dès que l'application repasse au premier plan
    const subscriptionAppState = AppState.addEventListener('change', (nextAppState: AppStateStatus) => {
      if (nextAppState === 'active') {
        triggerManualRefresh();
      }
    });

    // 3. Fallback réseau périodique (toutes les 60 secondes)
    const intervalFallback = setInterval(() => {
      triggerManualRefresh();
    }, 60000);

    return () => {
      supabase.removeChannel(channel);
      subscriptionAppState.remove();
      clearInterval(intervalFallback);
    };
  }, [boutiqueId, triggerManualRefresh]);

  return (
    <RealtimeContext.Provider
      value={{
        stockRefreshSignal,
        ventesRefreshSignal,
        depensesRefreshSignal,
        reliquatsRefreshSignal,
        lastEventTime,
        triggerManualRefresh,
      }}
    >
      {children}
    </RealtimeContext.Provider>
  );
}

export function useRealtime() {
  return useContext(RealtimeContext);
}
