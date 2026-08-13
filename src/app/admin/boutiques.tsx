import React, { useEffect, useState, useCallback } from 'react';
import {
  View, Text, FlatList, TouchableOpacity, StyleSheet,
  SafeAreaView, Platform, Alert, ActivityIndicator, RefreshControl, Modal, TextInput, KeyboardAvoidingView,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { supabase } from '@/lib/supabase';
import { Colors, Spacing, Radius } from '@/lib/colors';
import type { Boutique, Profil } from '@/lib/database.types';
import { useAuth } from '@/src/context/AuthContext';
import { triggerNotification } from '@/src/lib/notifications';

interface BoutiqueWithOwner extends Boutique {
  proprietaire?: { nom: string | null } | null;
}

export default function AdminBoutiquesScreen() {
  const insets = useSafeAreaInsets();
  const { profile, loading: authLoading } = useAuth();

  const [tab, setTab] = useState<'boutiques' | 'proprietaires'>('boutiques');
  const [boutiques, setBoutiques] = useState<BoutiqueWithOwner[]>([]);
  const [proprietaires, setProprietaires] = useState<Profil[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  // Modal Supervision Boutique (Strictement administratif : Statut & Propriétaire)
  const [selectedBoutique, setSelectedBoutique] = useState<BoutiqueWithOwner | null>(null);

  // Modal Invitation Propriétaire
  const [modalInviteVisible, setModalInviteVisible] = useState(false);
  const [emailInvite, setEmailInvite] = useState('');
  const [maxBoutiquesInvite, setMaxBoutiquesInvite] = useState('1');
  const [loadingInvite, setLoadingInvite] = useState(false);

  // Modal Modifier Quota
  const [modalQuotaVisible, setModalQuotaVisible] = useState(false);
  const [selectedOwner, setSelectedOwner] = useState<Profil | null>(null);
  const [newQuota, setNewQuota] = useState('1');
  const [loadingQuota, setLoadingQuota] = useState(false);

  const isAdmin = profile?.role === 'admin';

  const loadData = useCallback(async () => {
    if (!isAdmin) return;
    try {
      const { data: bData, error: bErr } = await supabase
        .from('boutiques')
        .select('*, proprietaire:profils!proprietaire_id(nom)')
        .order('created_at', { ascending: false });

      if (bErr) {
        console.warn('Chargement boutiques avec relation a echoue, fallback simple:', bErr.message);
        const { data: bSimple } = await supabase.from('boutiques').select('*').order('created_at', { ascending: false });
        setBoutiques((bSimple as BoutiqueWithOwner[]) ?? []);
      } else {
        setBoutiques((bData as BoutiqueWithOwner[]) ?? []);
      }

      const { data: pData } = await supabase
        .from('profils')
        .select('*')
        .in('role', ['proprietaire', 'admin'])
        .order('nom');

      setProprietaires(pData ?? []);
    } catch (err) {
      console.log('Erreur chargement admin', err);
    }
  }, [isAdmin]);

  useEffect(() => {
    if (!authLoading && !isAdmin) {
      router.replace('/(tabs)');
      return;
    }
    if (isAdmin) {
      loadData().finally(() => setLoading(false));
    }
  }, [authLoading, isAdmin, loadData]);

  const onRefresh = async () => { setRefreshing(true); await loadData(); setRefreshing(false); };

  const toggleStatutBoutique = (b: Boutique) => {
    const newStatut = b.statut === 'active' ? 'suspendue' : 'active';
    const action = newStatut === 'suspendue' ? 'Suspendre' : 'Activer';
    Alert.alert(
      `${action} "${b.nom}" ?`,
      newStatut === 'suspendue'
        ? 'Les utilisateurs de cette boutique ne pourront plus se connecter.'
        : 'La boutique sera de nouveau accessible.',
      [
        { text: 'Annuler', style: 'cancel' },
        {
          text: action,
          style: newStatut === 'suspendue' ? 'destructive' : 'default',
          onPress: async () => {
            await supabase.from('boutiques').update({ statut: newStatut }).eq('id', b.id);
            if (newStatut === 'suspendue') {
              triggerNotification({
                title: '🔒 Boutique Suspendue',
                body: `La boutique "${b.nom}" a été suspendue par l'administration.`,
                targetScreen: '/boutique-suspendue',
                boutiqueId: b.id,
              });
            }
            await loadData();
            if (selectedBoutique?.id === b.id) {
              setSelectedBoutique(prev => prev ? { ...prev, statut: newStatut } : null);
            }
          },
        },
      ]
    );
  };

  const handleInviteProprietaire = async () => {
    if (!emailInvite.trim() || !emailInvite.includes('@')) {
      Alert.alert('Requis', 'Adresse email valide requise'); return;
    }
    const quotaNum = parseInt(maxBoutiquesInvite) || 1;
    setLoadingInvite(true);
    try {
      const { error } = await supabase.rpc('admin_inviter_proprietaire', {
        p_email: emailInvite.trim().toLowerCase(),
        p_max_boutiques: quotaNum,
      });
      if (error) throw error;

      setModalInviteVisible(false);
      setEmailInvite('');
      Alert.alert('Invitation créée', `L'adresse ${emailInvite} est autorisée comme propriétaire avec un quota de ${quotaNum} boutique(s).`);
      await loadData();
    } catch (err: any) {
      Alert.alert('Erreur', err.message ?? 'Impossible d\'inviter ce propriétaire');
    } finally {
      setLoadingInvite(false);
    }
  };

  const handleUpdateQuota = async () => {
    if (!selectedOwner) return;
    const quotaNum = parseInt(newQuota);
    if (isNaN(quotaNum) || quotaNum < 1) {
      Alert.alert('Erreur', 'Quota invalide'); return;
    }
    setLoadingQuota(true);
    try {
      const { error } = await supabase.rpc('admin_update_max_boutiques', {
        p_profil_id: selectedOwner.id,
        p_max_boutiques: quotaNum,
      });
      if (error) throw error;

      setModalQuotaVisible(false);
      Alert.alert('Quota mis à jour', `Le quota de ${selectedOwner.nom} est passé à ${quotaNum} boutique(s).`);
      await loadData();
    } catch (err: any) {
      Alert.alert('Erreur', err.message ?? 'Impossible de modifier le quota');
    } finally {
      setLoadingQuota(false);
    }
  };

  const handleToggleStatutProprietaire = (owner: Profil) => {
    const ownerBoutiques = boutiques.filter(b => b.proprietaire_id === owner.id);
    const hasActive = ownerBoutiques.some(b => b.statut === 'active');
    const newStatut = hasActive ? 'suspendue' : 'active';
    const actionLabel = hasActive ? 'Suspendre' : 'Réactiver';

    Alert.alert(
      `${actionLabel} ce propriétaire ?`,
      hasActive
        ? `Toutes les boutiques (${ownerBoutiques.length}) de "${owner.nom ?? 'ce propriétaire'}" seront immédiatement suspendues.`
        : `Toutes les boutiques (${ownerBoutiques.length}) de "${owner.nom ?? 'ce propriétaire'}" seront de nouveau activées.`,
      [
        { text: 'Annuler', style: 'cancel' },
        {
          text: actionLabel,
          style: hasActive ? 'destructive' : 'default',
          onPress: async () => {
            try {
              const { error } = await supabase.rpc('admin_changer_statut_proprietaire', {
                p_proprietaire_id: owner.id,
                p_statut: newStatut,
              });
              if (error) {
                await supabase.from('boutiques').update({ statut: newStatut }).eq('proprietaire_id', owner.id);
              }
              await loadData();
              Alert.alert('Succès', `Les boutiques de ${owner.nom ?? 'ce propriétaire'} ont été passées en ${newStatut}.`);
            } catch (err: any) {
              Alert.alert('Erreur', err.message ?? 'Impossible de modifier le statut');
            }
          },
        },
      ]
    );
  };

  const topPadding = Platform.OS === 'ios' ? 8 : (insets.top > 0 ? insets.top + 4 : 12);

  return (
    <SafeAreaView style={styles.container}>
      {/* Header */}
      <View style={[styles.header, { paddingTop: topPadding }]}>
        <View style={styles.headerLeft}>
          <TouchableOpacity style={styles.backBtn} onPress={() => { if (router.canGoBack()) router.back(); else router.replace('/(tabs)'); }}>
            <Ionicons name="arrow-back" size={20} color={Colors.ink} />
          </TouchableOpacity>
          <View>
            <Text style={styles.title}>Espace Admin</Text>
            <Text style={styles.subtitle}>Supervision administrative & Quotas</Text>
          </View>
        </View>

        <View style={styles.headerRight}>
          {tab === 'boutiques' ? (
            <TouchableOpacity style={styles.addBtn} onPress={() => router.push('/admin/creer-boutique')}>
              <Ionicons name="add" size={22} color={Colors.surfaceContainerLowest} />
            </TouchableOpacity>
          ) : (
            <TouchableOpacity style={styles.addBtn} onPress={() => setModalInviteVisible(true)}>
              <Ionicons name="person-add" size={20} color={Colors.surfaceContainerLowest} />
            </TouchableOpacity>
          )}
        </View>
      </View>

      {/* Raccourci vers ma boutique active */}
      <TouchableOpacity style={styles.returnShopBanner} onPress={() => router.replace('/(tabs)')}>
        <Ionicons name="storefront-outline" size={20} color={Colors.marigold} />
        <Text style={styles.returnShopText}>Revenir à mon espace caisse & stock</Text>
        <Ionicons name="chevron-forward" size={16} color={Colors.marigold} />
      </TouchableOpacity>

      {/* Onglets Admin */}
      <View style={styles.tabBar}>
        <TouchableOpacity style={[styles.tabItem, tab === 'boutiques' && styles.tabItemActive]} onPress={() => setTab('boutiques')}>
          <Ionicons name="storefront-outline" size={16} color={tab === 'boutiques' ? Colors.marigold : Colors.muted} />
          <Text style={[styles.tabText, tab === 'boutiques' && styles.tabTextActive]}>
            Boutiques ({boutiques.length})
          </Text>
        </TouchableOpacity>
        <TouchableOpacity style={[styles.tabItem, tab === 'proprietaires' && styles.tabItemActive]} onPress={() => setTab('proprietaires')}>
          <Ionicons name="people-outline" size={16} color={tab === 'proprietaires' ? Colors.marigold : Colors.muted} />
          <Text style={[styles.tabText, tab === 'proprietaires' && styles.tabTextActive]}>
            Propriétaires ({proprietaires.length})
          </Text>
        </TouchableOpacity>
      </View>

      {loading ? (
        <ActivityIndicator size="large" color={Colors.marigold} style={{ flex: 1 }} />
      ) : tab === 'boutiques' ? (
        <FlatList
          data={boutiques}
          keyExtractor={item => item.id}
          contentContainerStyle={styles.listContent}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
          renderItem={({ item }) => (
            <TouchableOpacity style={styles.boutiqueRow} onPress={() => setSelectedBoutique(item)}>
              <View style={styles.boutiqueLeft}>
                <View style={[styles.statutDot, { backgroundColor: item.statut === 'active' ? Colors.marketGreen : Colors.alert }]} />
                <View style={{ flex: 1 }}>
                  <Text style={styles.boutiqueNom}>{item.nom}</Text>
                  <Text style={styles.boutiqueProprietaire}>
                    👑 Propriétaire : <Text style={{ fontFamily: 'Inter_600SemiBold', color: Colors.ink }}>{item.proprietaire?.nom ?? 'Non assigné'}</Text>
                  </Text>
                  <Text style={styles.boutiqueDate}>
                    Devise : {item.devise} · Créée le {new Date(item.created_at).toLocaleDateString('fr-FR')}
                  </Text>
                </View>
              </View>
              <View style={{ alignItems: 'flex-end', gap: 6 }}>
                <TouchableOpacity
                  style={[
                    styles.toggleBtn,
                    { backgroundColor: item.statut === 'active' ? Colors.errorContainer : Colors.primaryContainer },
                  ]}
                  onPress={() => toggleStatutBoutique(item)}
                >
                  <Text style={[styles.toggleBtnText, { color: item.statut === 'active' ? Colors.alert : Colors.marigold }]}>
                    {item.statut === 'active' ? 'Suspendre' : 'Activer'}
                  </Text>
                </TouchableOpacity>
              </View>
            </TouchableOpacity>
          )}
        />
      ) : (
        <FlatList
          data={proprietaires}
          keyExtractor={item => item.id}
          contentContainerStyle={styles.listContent}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
          renderItem={({ item }) => {
            const countPropBouts = boutiques.filter(b => b.proprietaire_id === item.id).length;
            return (
              <View style={styles.ownerRow}>
                <View style={{ flex: 1 }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                    <Text style={styles.ownerNom}>{item.nom ?? 'Sans nom'}</Text>
                    {item.role === 'admin' && (
                      <View style={styles.adminBadge}>
                        <Text style={styles.adminBadgeText}>ADMIN</Text>
                      </View>
                    )}
                  </View>
                  <Text style={styles.ownerQuotaText}>
                    Quota : <Text style={{ fontFamily: 'IBMPlexMono_700Bold', color: Colors.marigold }}>{countPropBouts} / {item.role === 'admin' ? '∞' : item.max_boutiques}</Text> boutique(s) créée(s)
                  </Text>
                </View>

                {item.role !== 'admin' && (
                  <View style={{ flexDirection: 'row', gap: 6, alignItems: 'center' }}>
                    <TouchableOpacity
                      style={styles.quotaBtn}
                      onPress={() => {
                        setSelectedOwner(item);
                        setNewQuota(String(item.max_boutiques));
                        setModalQuotaVisible(true);
                      }}
                    >
                      <Ionicons name="create-outline" size={16} color={Colors.ink} />
                      <Text style={styles.quotaBtnText}>Quota</Text>
                    </TouchableOpacity>

                    <TouchableOpacity
                      style={[
                        styles.quotaBtn,
                        { backgroundColor: boutiques.some(b => b.proprietaire_id === item.id && b.statut === 'active') ? Colors.errorContainer : Colors.primaryContainer }
                      ]}
                      onPress={() => handleToggleStatutProprietaire(item)}
                    >
                      <Ionicons
                        name={boutiques.some(b => b.proprietaire_id === item.id && b.statut === 'active') ? "lock-closed-outline" : "lock-open-outline"}
                        size={16}
                        color={boutiques.some(b => b.proprietaire_id === item.id && b.statut === 'active') ? Colors.alert : Colors.marigold}
                      />
                    </TouchableOpacity>
                  </View>
                )}
              </View>
            );
          }}
        />
      )}

      {/* Modal Fiche de Gestion Administrative de Boutique */}
      <Modal visible={!!selectedBoutique} transparent animationType="slide" onRequestClose={() => setSelectedBoutique(null)}>
        <View style={styles.modalOverlay}>
          <TouchableOpacity style={{ flex: 1 }} activeOpacity={1} onPress={() => setSelectedBoutique(null)} />
          <View style={styles.modalSheet}>
            <View style={styles.modalHeader}>
              <View style={{ flex: 1, marginRight: 8 }}>
                <Text style={styles.modalTitle}>{selectedBoutique?.nom}</Text>
                <Text style={styles.subtitle}>
                  👑 Propriétaire : {selectedBoutique?.proprietaire?.nom ?? 'Non assigné'}
                </Text>
              </View>
              <TouchableOpacity onPress={() => setSelectedBoutique(null)}>
                <Ionicons name="close" size={24} color={Colors.ink} />
              </TouchableOpacity>
            </View>

            <View style={styles.adminInfoCard}>
              <View style={styles.infoRow}>
                <Text style={styles.infoLabel}>Statut d'accès :</Text>
                <View style={[styles.statutBadge, { backgroundColor: selectedBoutique?.statut === 'active' ? 'rgba(47, 125, 92, 0.15)' : Colors.errorContainer }]}>
                  <Text style={[styles.statutBadgeText, { color: selectedBoutique?.statut === 'active' ? Colors.marketGreen : Colors.alert }]}>
                    {selectedBoutique?.statut === 'active' ? '● En ligne (Active)' : '● Accès suspendu'}
                  </Text>
                </View>
              </View>
              <View style={styles.infoRow}>
                <Text style={styles.infoLabel}>Devise :</Text>
                <Text style={styles.infoValue}>{selectedBoutique?.devise}</Text>
              </View>
              <View style={styles.infoRow}>
                <Text style={styles.infoLabel}>Date d'enregistrement :</Text>
                <Text style={styles.infoValue}>
                  {selectedBoutique ? new Date(selectedBoutique.created_at).toLocaleDateString('fr-FR') : '—'}
                </Text>
              </View>
            </View>

            <TouchableOpacity
              style={[styles.btnModalAdd, { backgroundColor: selectedBoutique?.statut === 'active' ? Colors.errorContainer : Colors.primaryContainer }]}
              onPress={() => selectedBoutique && toggleStatutBoutique(selectedBoutique)}
            >
              <Text style={[styles.btnModalAddText, { color: selectedBoutique?.statut === 'active' ? Colors.alert : Colors.marigold }]}>
                {selectedBoutique?.statut === 'active' ? 'Suspendre cette boutique' : 'Activer cette boutique'}
              </Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      {/* Modal Invitation Propriétaire */}
      <Modal visible={modalInviteVisible} transparent animationType="slide" onRequestClose={() => setModalInviteVisible(false)}>
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={styles.modalOverlay}>
          <TouchableOpacity style={{ flex: 1 }} activeOpacity={1} onPress={() => setModalInviteVisible(false)} />
          <View style={styles.modalSheet}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Inviter un Propriétaire</Text>
              <TouchableOpacity onPress={() => setModalInviteVisible(false)}>
                <Ionicons name="close" size={22} color={Colors.ink} />
              </TouchableOpacity>
            </View>

            <View style={styles.field}>
              <Text style={styles.label}>EMAIL DU PROPRIÉTAIRE *</Text>
              <TextInput
                style={styles.input}
                value={emailInvite}
                onChangeText={setEmailInvite}
                placeholder="proprietaire@boutique.com"
                placeholderTextColor={Colors.muted}
                keyboardType="email-address"
                autoCapitalize="none"
                autoFocus
              />
            </View>

            <View style={styles.field}>
              <Text style={styles.label}>QUOTA MAX DE BOUTIQUES AUTORISÉES</Text>
              <TextInput
                style={styles.input}
                value={maxBoutiquesInvite}
                onChangeText={setMaxBoutiquesInvite}
                placeholder="1"
                placeholderTextColor={Colors.muted}
                keyboardType="numeric"
              />
            </View>

            <TouchableOpacity style={styles.btnModalAdd} onPress={handleInviteProprietaire} disabled={loadingInvite}>
              {loadingInvite ? <ActivityIndicator color={Colors.ink} /> : (
                <>
                  <Ionicons name="send" size={18} color={Colors.ink} />
                  <Text style={styles.btnModalAddText}>Autoriser cet email</Text>
                </>
              )}
            </TouchableOpacity>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* Modal Modifier Quota */}
      <Modal visible={modalQuotaVisible} transparent animationType="slide" onRequestClose={() => setModalQuotaVisible(false)}>
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={styles.modalOverlay}>
          <TouchableOpacity style={{ flex: 1 }} activeOpacity={1} onPress={() => setModalQuotaVisible(false)} />
          <View style={styles.modalSheet}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Quota de {selectedOwner?.nom}</Text>
              <TouchableOpacity onPress={() => setModalQuotaVisible(false)}>
                <Ionicons name="close" size={22} color={Colors.ink} />
              </TouchableOpacity>
            </View>

            <View style={styles.field}>
              <Text style={styles.label}>NOMBRE MAX DE BOUTIQUES (QUOTA)</Text>
              <TextInput
                style={styles.input}
                value={newQuota}
                onChangeText={setNewQuota}
                placeholder="1"
                placeholderTextColor={Colors.muted}
                keyboardType="numeric"
                autoFocus
              />
            </View>

            <TouchableOpacity style={styles.btnModalAdd} onPress={handleUpdateQuota} disabled={loadingQuota}>
              {loadingQuota ? <ActivityIndicator color={Colors.ink} /> : (
                <>
                  <Ionicons name="checkmark-circle" size={18} color={Colors.ink} />
                  <Text style={styles.btnModalAddText}>Mettre à jour le quota</Text>
                </>
              )}
            </TouchableOpacity>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.paper },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: Spacing.marginPage, paddingBottom: 12, borderBottomWidth: 1, borderBottomColor: Colors.line, backgroundColor: Colors.surfaceContainerLowest },
  headerLeft: { flexDirection: 'row', alignItems: 'center', gap: 12, flex: 1 },
  backBtn: { width: 36, height: 36, borderRadius: Radius.full, backgroundColor: Colors.surfaceContainerHigh, alignItems: 'center', justifyContent: 'center' },
  headerRight: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  title: { fontFamily: 'Inter_700Bold', fontSize: 20, color: Colors.ink },
  subtitle: { fontFamily: 'Inter_400Regular', fontSize: 12, color: Colors.muted },
  addBtn: { width: 40, height: 40, borderRadius: Radius.full, backgroundColor: Colors.ink, alignItems: 'center', justifyContent: 'center' },
  returnShopBanner: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: Colors.surfaceContainerLowest, borderBottomWidth: 1, borderBottomColor: Colors.line, paddingHorizontal: Spacing.marginPage, paddingVertical: 12 },
  returnShopText: { flex: 1, fontFamily: 'Inter_600SemiBold', fontSize: 13, color: Colors.ink },
  tabBar: { flexDirection: 'row', paddingHorizontal: Spacing.marginPage, paddingTop: 12, gap: 8 },
  tabItem: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingVertical: 10, borderRadius: Radius.md, borderWidth: 1, borderColor: Colors.line, backgroundColor: Colors.surfaceContainerLowest },
  tabItemActive: { borderColor: Colors.marigold, backgroundColor: Colors.ink },
  tabText: { fontFamily: 'Inter_600SemiBold', fontSize: 13, color: Colors.inkSoft },
  tabTextActive: { color: Colors.marigold },
  listContent: { paddingHorizontal: Spacing.marginPage, paddingVertical: 16, paddingBottom: 100 },
  boutiqueRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 14, borderBottomWidth: 1, borderBottomColor: Colors.line },
  boutiqueLeft: { flexDirection: 'row', alignItems: 'center', gap: 12, flex: 1, marginRight: 8 },
  statutDot: { width: 10, height: 10, borderRadius: 5, marginTop: 4 },
  boutiqueNom: { fontFamily: 'Inter_700Bold', fontSize: 15, color: Colors.ink },
  boutiqueProprietaire: { fontFamily: 'Inter_400Regular', fontSize: 12, color: Colors.inkSoft, marginTop: 2 },
  boutiqueDate: { fontFamily: 'IBMPlexMono_400Regular', fontSize: 11, color: Colors.muted, marginTop: 2 },
  toggleBtn: { borderRadius: Radius.full, paddingHorizontal: 12, paddingVertical: 5 },
  toggleBtnText: { fontFamily: 'IBMPlexMono_700Bold', fontSize: 11 },
  ownerRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 14, borderBottomWidth: 1, borderBottomColor: Colors.line },
  ownerNom: { fontFamily: 'Inter_700Bold', fontSize: 15, color: Colors.ink },
  ownerQuotaText: { fontFamily: 'IBMPlexMono_400Regular', fontSize: 12, color: Colors.muted, marginTop: 2 },
  adminBadge: { backgroundColor: Colors.marigold, borderRadius: Radius.full, paddingHorizontal: 8, paddingVertical: 2 },
  adminBadgeText: { fontFamily: 'IBMPlexMono_700Bold', fontSize: 9, color: Colors.ink },
  quotaBtn: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: Colors.surfaceContainerHigh, borderRadius: Radius.md, paddingHorizontal: 10, paddingVertical: 6, borderWidth: 1, borderColor: Colors.line },
  quotaBtnText: { fontFamily: 'Inter_600SemiBold', fontSize: 12, color: Colors.ink },
  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'flex-end' },
  modalSheet: { backgroundColor: Colors.surfaceContainerLowest, borderTopLeftRadius: Radius.xl, borderTopRightRadius: Radius.xl, padding: Spacing.stackMd, gap: Spacing.stackMd },
  modalHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  modalTitle: { fontFamily: 'SpaceGrotesk_700Bold', fontSize: 18, color: Colors.ink },
  adminInfoCard: { backgroundColor: Colors.surfaceContainerHigh, borderRadius: Radius.md, padding: 14, gap: 10 },
  infoRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  infoLabel: { fontFamily: 'Inter_600SemiBold', fontSize: 13, color: Colors.inkSoft },
  infoValue: { fontFamily: 'IBMPlexMono_600SemiBold', fontSize: 13, color: Colors.ink },
  statutBadge: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: Radius.full },
  statutBadgeText: { fontFamily: 'Inter_700Bold', fontSize: 11 },
  field: { gap: 6 },
  label: { fontFamily: 'IBMPlexMono_600SemiBold', fontSize: 11, letterSpacing: 1, color: Colors.inkSoft, textTransform: 'uppercase' },
  input: { backgroundColor: Colors.surface, borderWidth: 1, borderColor: Colors.line, borderRadius: Radius.md, paddingHorizontal: 12, height: 44, fontFamily: 'IBMPlexMono_400Regular', fontSize: 14, color: Colors.ink },
  btnModalAdd: { backgroundColor: Colors.marigold, borderRadius: Radius.lg, height: 50, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, marginTop: 4 },
  btnModalAddText: { fontFamily: 'SpaceGrotesk_700Bold', fontSize: 14, color: Colors.ink },
});
