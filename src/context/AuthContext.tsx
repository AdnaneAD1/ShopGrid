import React, { createContext, useContext, useEffect, useState, useCallback } from 'react';
import { Session } from '@supabase/supabase-js';
import { supabase } from '@/lib/supabase';
import type { Profil, Boutique } from '@/lib/database.types';

interface AuthContextType {
  session: Session | null;
  profile: Profil | null;
  boutique: Boutique | null;
  userBoutiques: Boutique[];
  loading: boolean;
  signOut: () => Promise<void>;
  refreshProfile: () => Promise<void>;
  setActiveBoutique: (boutiqueId: string) => Promise<void>;
  refreshBoutiques: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType>({
  session: null,
  profile: null,
  boutique: null,
  userBoutiques: [],
  loading: true,
  signOut: async () => {},
  refreshProfile: async () => {},
  setActiveBoutique: async () => {},
  refreshBoutiques: async () => {},
});

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<Profil | null>(null);
  const [boutique, setBoutique] = useState<Boutique | null>(null);
  const [userBoutiques, setUserBoutiques] = useState<Boutique[]>([]);
  const [loading, setLoading] = useState(true);

  const loadProfileAndBoutiques = useCallback(async (userId: string) => {
    // 1. Charger le profil utilisateur
    const { data: prof } = await supabase
      .from('profils')
      .select('*')
      .eq('id', userId)
      .single();

    if (!prof) return;

    // 2. Charger EXCLUSIVEMENT les boutiques propres à CET utilisateur
    const { data: ownedBouts } = await supabase
      .from('boutiques')
      .select('*')
      .eq('proprietaire_id', userId)
      .order('nom');

    let boutiquesList: Boutique[] = ownedBouts ?? [];

    // Si rattaché à une boutique_id spécifique pas encore dans la liste (ex: employé / gérant)
    if (prof.boutique_id && !boutiquesList.some(b => b.id === prof.boutique_id)) {
      const { data: singleBout } = await supabase
        .from('boutiques')
        .select('*')
        .eq('id', prof.boutique_id)
        .single();
      if (singleBout) boutiquesList.push(singleBout);
    }

    setUserBoutiques(boutiquesList);

    // 3. Définir la boutique active de l'utilisateur
    if (boutiquesList.length > 0) {
      const activeId = prof.boutique_id ?? boutiquesList[0].id;
      const activeBout = boutiquesList.find(b => b.id === activeId) ?? boutiquesList[0];
      setBoutique(activeBout);
      setProfile({ ...prof, boutique_id: activeBout.id });
      if (prof.boutique_id !== activeBout.id) {
        await supabase.from('profils').update({ boutique_id: activeBout.id }).eq('id', userId);
      }
    } else {
      setBoutique(null);
      setProfile(prof);
    }
  }, []);

  const refreshProfile = useCallback(async () => {
    if (session?.user) await loadProfileAndBoutiques(session.user.id);
  }, [session, loadProfileAndBoutiques]);

  const refreshBoutiques = useCallback(async () => {
    if (session?.user) await loadProfileAndBoutiques(session.user.id);
  }, [session, loadProfileAndBoutiques]);

  const setActiveBoutique = useCallback(async (boutiqueId: string) => {
    if (!session?.user) return;
    const target = userBoutiques.find(b => b.id === boutiqueId);
    if (!target) return;

    setBoutique(target);
    setProfile(prev => prev ? { ...prev, boutique_id: boutiqueId } : null);

    // Persister dans la DB
    await supabase.from('profils').update({ boutique_id: boutiqueId }).eq('id', session.user.id);
  }, [session, userBoutiques]);

  useEffect(() => {
    supabase.auth.getSession().then(({ data: { session: s } }) => {
      setSession(s);
      if (s?.user) loadProfileAndBoutiques(s.user.id).finally(() => setLoading(false));
      else setLoading(false);
    });

    const { data: { subscription } } = supabase.auth.onAuthStateChange(
      (_event, s) => {
        setSession(s);
        if (s?.user) {
          loadProfileAndBoutiques(s.user.id);
        } else {
          setProfile(null);
          setBoutique(null);
          setUserBoutiques([]);
        }
      }
    );
    return () => subscription.unsubscribe();
  }, [loadProfileAndBoutiques]);

  const signOut = useCallback(async () => {
    await supabase.auth.signOut();
    setSession(null);
    setProfile(null);
    setBoutique(null);
    setUserBoutiques([]);
  }, []);

  return (
    <AuthContext.Provider
      value={{
        session,
        profile,
        boutique,
        userBoutiques,
        loading,
        signOut,
        refreshProfile,
        setActiveBoutique,
        refreshBoutiques,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}
