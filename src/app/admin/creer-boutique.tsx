import React, { useState, useEffect } from 'react';
import {
  View, Text, TextInput, TouchableOpacity, ScrollView,
  StyleSheet, Alert, ActivityIndicator, SafeAreaView, Platform,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { supabase } from '@/lib/supabase';
import { Colors, Spacing, Radius } from '@/lib/colors';
import type { Profil } from '@/lib/database.types';
import { useAuth } from '@/src/context/AuthContext';

export default function AdminGestionPropriétairesScreen() {
  const insets = useSafeAreaInsets();
  const { profile, loading: authLoading } = useAuth();
  const [activeTab, setActiveTab] = useState<'inviter' | 'quotas'>('inviter');

  const isAdmin = profile?.role === 'admin';

  useEffect(() => {
    if (!authLoading && !isAdmin) {
      router.replace('/(tabs)');
    }
  }, [authLoading, isAdmin]);

  // Tab Inviter (Email seulement + Quota)
  const [emailProprietaire, setEmailProprietaire] = useState('');
  const [maxBoutiques, setMaxBoutiques] = useState(1);
  const [loadingInvite, setLoadingInvite] = useState(false);
  const [doneInvite, setDoneInvite] = useState<{ email: string; max: number } | null>(null);

  // Tab Quotas
  const [profils, setProfils] = useState<Profil[]>([]);
  const [loadingProfils, setLoadingProfils] = useState(false);

  useEffect(() => {
    if (activeTab === 'quotas') {
      loadProfils();
    }
  }, [activeTab]);

  const loadProfils = async () => {
    setLoadingProfils(true);
    const { data } = await supabase
      .from('profils')
      .select('*')
      .eq('role', 'proprietaire')
      .order('created_at', { ascending: false });
    setProfils(data ?? []);
    setLoadingProfils(false);
  };

  const handleInviter = async () => {
    if (!emailProprietaire.trim() || !emailProprietaire.includes('@')) {
      Alert.alert('Requis', 'Adresse email valide requise'); return;
    }

    setLoadingInvite(true);
    try {
      const emailClean = emailProprietaire.trim().toLowerCase();

      // Créer l'invitation en base (AUCUN mot de passe nécessaire !)
      const { error } = await supabase.rpc('admin_inviter_proprietaire', {
        p_email: emailClean,
        p_max_boutiques: maxBoutiques,
      });
      if (error) throw error;

      setDoneInvite({ email: emailClean, max: maxBoutiques });
    } catch (err: any) {
      Alert.alert('Erreur', err.message ?? 'Impossible d\'inviter ce propriétaire');
    } finally {
      setLoadingInvite(false);
    }
  };

  const updateQuota = async (profilId: string, newMax: number) => {
    const { error } = await supabase.rpc('admin_update_max_boutiques', {
      p_profil_id: profilId,
      p_max_boutiques: newMax,
    });
    if (error) {
      Alert.alert('Erreur', error.message);
    } else {
      setProfils(prev => prev.map(p => p.id === profilId ? { ...p, max_boutiques: newMax } : p));
    }
  };

  return (
    <SafeAreaView style={styles.container}>
      <View style={[styles.navBar, { paddingTop: Platform.OS === 'ios' ? 8 : (insets.top > 0 ? insets.top + 4 : 12) }]}>
        <TouchableOpacity style={styles.backBtn} onPress={() => router.back()}>
          <Ionicons name="arrow-back" size={20} color={Colors.ink} />
        </TouchableOpacity>
        <Text style={styles.navTitle}>Gestion des Propriétaires</Text>
        <View style={{ width: 36 }} />
      </View>

      {/* Selector Tabs */}
      <View style={styles.tabsHeader}>
        <TouchableOpacity
          style={[styles.tabBtn, activeTab === 'inviter' && styles.tabBtnActive]}
          onPress={() => { setActiveTab('inviter'); setDoneInvite(null); }}
        >
          <Ionicons name="person-add-outline" size={16} color={activeTab === 'inviter' ? Colors.marigold : Colors.muted} />
          <Text style={[styles.tabText, activeTab === 'inviter' && styles.tabTextActive]}>Inviter un propriétaire</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.tabBtn, activeTab === 'quotas' && styles.tabBtnActive]}
          onPress={() => setActiveTab('quotas')}
        >
          <Ionicons name="options-outline" size={16} color={activeTab === 'quotas' ? Colors.marigold : Colors.muted} />
          <Text style={[styles.tabText, activeTab === 'quotas' && styles.tabTextActive]}>Quotas & Limites</Text>
        </TouchableOpacity>
      </View>

      <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
        {activeTab === 'inviter' ? (
          doneInvite ? (
            <View style={styles.doneCard}>
              <View style={styles.doneIconBox}>
                <Ionicons name="checkmark-circle" size={48} color={Colors.marketGreen} />
              </View>
              <Text style={styles.doneTitle}>Invitation créée !</Text>
              <Text style={styles.doneSub}>Le propriétaire peut maintenant ouvrir l'application :</Text>

              <View style={styles.infoBox}>
                <Text style={styles.infoBoxLabel}>EMAIL AUTORISÉ</Text>
                <Text style={styles.infoBoxValue}>{doneInvite.email}</Text>
                <Text style={styles.infoBoxLabel}>QUOTA DE BOUTIQUES AUTORISÉES</Text>
                <Text style={styles.infoBoxValue}>{doneInvite.max} boutique(s)</Text>
              </View>

              <Text style={styles.instructionNote}>
                L'utilisateur saisit simplement son email sur l'écran d'accueil de l'application. L'application détectera sa première connexion et lui demandera de définir son mot de passe et sa boutique.
              </Text>

              <TouchableOpacity
                style={styles.btnPrimary}
                onPress={() => {
                  setDoneInvite(null);
                  setEmailProprietaire('');
                  setMaxBoutiques(1);
                }}
              >
                <Text style={styles.btnPrimaryText}>Inviter un autre propriétaire</Text>
              </TouchableOpacity>
            </View>
          ) : (
            <View style={styles.card}>
              <View style={styles.field}>
                <Text style={styles.label}>EMAIL DU PROPRIÉTAIRE *</Text>
                <TextInput
                  style={styles.input}
                  value={emailProprietaire}
                  onChangeText={setEmailProprietaire}
                  placeholder="proprietaire@boutique.com"
                  placeholderTextColor={Colors.muted}
                  autoCapitalize="none"
                  keyboardType="email-address"
                />
              </View>

              <View style={styles.field}>
                <Text style={styles.label}>NOMBRE DE BOUTIQUES / SURCURSALES AUTORISÉES</Text>
                <Text style={styles.subLabel}>Détermine combien de boutiques ce propriétaire pourra créer et gérer.</Text>
                <View style={styles.quotaPills}>
                  {[1, 2, 3, 5, 10, 20].map(val => (
                    <TouchableOpacity
                      key={val}
                      style={[styles.quotaPill, maxBoutiques === val && styles.quotaPillActive]}
                      onPress={() => setMaxBoutiques(val)}
                    >
                      <Text style={[styles.quotaPillText, maxBoutiques === val && styles.quotaPillTextActive]}>
                        {val} {val === 1 ? 'boutique' : 'boutiques'}
                      </Text>
                    </TouchableOpacity>
                  ))}
                </View>
              </View>

              <TouchableOpacity
                style={[styles.btnPrimary, loadingInvite && styles.btnDisabled]}
                onPress={handleInviter}
                disabled={loadingInvite}
              >
                {loadingInvite ? (
                  <ActivityIndicator color={Colors.ink} />
                ) : (
                  <>
                    <Ionicons name="send-outline" size={20} color={Colors.ink} />
                    <Text style={styles.btnPrimaryText}>Autoriser cet email</Text>
                  </>
                )}
              </TouchableOpacity>
            </View>
          )
        ) : (
          /* Tab Quotas */
          <View style={styles.quotasSection}>
            <Text style={styles.sectionTitle}>Gestion des limites de boutiques</Text>
            <Text style={styles.sectionSub}>Augmentez ou réduisez en 1 clic le quota de boutiques des propriétaires.</Text>

            {loadingProfils ? (
              <ActivityIndicator size="large" color={Colors.marigold} style={{ marginTop: 20 }} />
            ) : profils.length === 0 ? (
              <Text style={styles.emptyText}>Aucun propriétaire inscrit pour le moment</Text>
            ) : (
              profils.map(p => (
                <View key={p.id} style={styles.profilQuotaCard}>
                  <View style={styles.profilInfo}>
                    <Text style={styles.profilName}>{p.nom || 'Sans nom'}</Text>
                    <Text style={styles.profilDate}>Inscrit le {new Date(p.created_at).toLocaleDateString('fr-FR')}</Text>
                  </View>

                  <View style={styles.quotaControlRow}>
                    <Text style={styles.quotaControlLabel}>Quota actuel : <Text style={styles.quotaValue}>{p.max_boutiques} max</Text></Text>
                    <View style={styles.quotaStepper}>
                      <TouchableOpacity
                        style={styles.stepperBtn}
                        onPress={() => updateQuota(p.id, Math.max(1, p.max_boutiques - 1))}
                      >
                        <Ionicons name="remove" size={16} color={Colors.ink} />
                      </TouchableOpacity>
                      <Text style={styles.stepperVal}>{p.max_boutiques}</Text>
                      <TouchableOpacity
                        style={styles.stepperBtn}
                        onPress={() => updateQuota(p.id, p.max_boutiques + 1)}
                      >
                        <Ionicons name="add" size={16} color={Colors.ink} />
                      </TouchableOpacity>
                    </View>
                  </View>
                </View>
              ))
            )}
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.paper },
  navBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: Spacing.marginPage, paddingTop: Platform.OS === 'android' ? Spacing.stackMd : 8, paddingBottom: 12, borderBottomWidth: 1, borderBottomColor: Colors.line, backgroundColor: Colors.surfaceContainerLowest },
  backBtn: { width: 36, height: 36, borderRadius: Radius.full, backgroundColor: Colors.surfaceContainerHigh, alignItems: 'center', justifyContent: 'center' },
  navTitle: { fontFamily: 'SpaceGrotesk_700Bold', fontSize: 17, color: Colors.ink },
  tabsHeader: { flexDirection: 'row', backgroundColor: Colors.surfaceContainerLowest, borderBottomWidth: 1, borderBottomColor: Colors.line },
  tabBtn: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingVertical: 12, borderBottomWidth: 2, borderBottomColor: 'transparent' },
  tabBtnActive: { borderBottomColor: Colors.marigold },
  tabText: { fontFamily: 'Inter_600SemiBold', fontSize: 13, color: Colors.muted },
  tabTextActive: { color: Colors.ink },
  scroll: { padding: Spacing.marginPage, gap: 16, paddingBottom: 100 },
  card: { backgroundColor: Colors.surfaceContainerLowest, borderWidth: 1, borderColor: Colors.line, borderRadius: Radius.lg, padding: Spacing.stackMd, gap: Spacing.stackMd },
  field: { gap: 6 },
  label: { fontFamily: 'IBMPlexMono_600SemiBold', fontSize: 11, letterSpacing: 1, color: Colors.inkSoft, textTransform: 'uppercase' },
  subLabel: { fontFamily: 'Inter_400Regular', fontSize: 12, color: Colors.muted },
  input: { backgroundColor: Colors.surface, borderWidth: 1, borderColor: Colors.line, borderRadius: Radius.md, paddingHorizontal: 12, height: 44, fontFamily: 'IBMPlexMono_400Regular', fontSize: 14, color: Colors.ink },
  quotaPills: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 4 },
  quotaPill: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: Radius.full, borderWidth: 1, borderColor: Colors.line, backgroundColor: Colors.surface },
  quotaPillActive: { backgroundColor: Colors.ink, borderColor: Colors.ink },
  quotaPillText: { fontFamily: 'IBMPlexMono_600SemiBold', fontSize: 12, color: Colors.inkSoft },
  quotaPillTextActive: { color: Colors.marigold },
  btnPrimary: { backgroundColor: Colors.marigold, borderRadius: Radius.lg, height: 52, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10, shadowColor: Colors.marigold, shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.4, shadowRadius: 8, elevation: 6 },
  btnDisabled: { opacity: 0.6 },
  btnPrimaryText: { fontFamily: 'SpaceGrotesk_700Bold', fontSize: 15, color: Colors.ink },
  doneCard: { backgroundColor: Colors.surfaceContainerLowest, borderWidth: 1, borderColor: Colors.line, borderRadius: Radius.lg, padding: Spacing.stackLg, gap: 14, alignItems: 'center' },
  doneIconBox: { width: 72, height: 72, borderRadius: 36, backgroundColor: 'rgba(47,125,92,0.1)', alignItems: 'center', justifyContent: 'center' },
  doneTitle: { fontFamily: 'SpaceGrotesk_700Bold', fontSize: 22, color: Colors.ink },
  doneSub: { fontFamily: 'Inter_400Regular', fontSize: 14, color: Colors.muted, textAlign: 'center' },
  infoBox: { width: '100%', backgroundColor: Colors.surfaceContainerHigh, borderRadius: Radius.md, padding: 14, gap: 4 },
  infoBoxLabel: { fontFamily: 'IBMPlexMono_600SemiBold', fontSize: 10, color: Colors.muted, marginTop: 4 },
  infoBoxValue: { fontFamily: 'IBMPlexMono_700Bold', fontSize: 14, color: Colors.ink },
  instructionNote: { fontFamily: 'Inter_400Regular', fontSize: 12, color: Colors.inkSoft, textAlign: 'center', lineHeight: 18 },
  quotasSection: { gap: 12 },
  sectionTitle: { fontFamily: 'SpaceGrotesk_700Bold', fontSize: 16, color: Colors.ink },
  sectionSub: { fontFamily: 'Inter_400Regular', fontSize: 13, color: Colors.muted },
  emptyText: { fontFamily: 'Inter_400Regular', fontSize: 14, color: Colors.muted, textAlign: 'center', marginTop: 20 },
  profilQuotaCard: { backgroundColor: Colors.surfaceContainerLowest, borderWidth: 1, borderColor: Colors.line, borderRadius: Radius.lg, padding: 16, gap: 10 },
  profilInfo: { gap: 2 },
  profilName: { fontFamily: 'SpaceGrotesk_700Bold', fontSize: 16, color: Colors.ink },
  profilDate: { fontFamily: 'IBMPlexMono_400Regular', fontSize: 11, color: Colors.muted },
  quotaControlRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', borderTopWidth: 1, borderTopColor: Colors.line, paddingTop: 10 },
  quotaControlLabel: { fontFamily: 'Inter_400Regular', fontSize: 13, color: Colors.inkSoft },
  quotaValue: { fontFamily: 'IBMPlexMono_700Bold', color: Colors.marigold },
  quotaStepper: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: Colors.surfaceContainerHigh, borderRadius: Radius.full, paddingHorizontal: 8, paddingVertical: 4 },
  stepperBtn: { width: 28, height: 28, borderRadius: 14, backgroundColor: Colors.paper, alignItems: 'center', justifyContent: 'center' },
  stepperVal: { fontFamily: 'IBMPlexMono_700Bold', fontSize: 15, color: Colors.ink, minWidth: 20, textAlign: 'center' },
});
