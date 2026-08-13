import React, { useState, useEffect, useCallback } from 'react';
import {
  View, Text, StyleSheet, ScrollView, TouchableOpacity,
  TextInput, Alert, ActivityIndicator, SafeAreaView, Platform,
  Modal, Image
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import * as DocumentPicker from 'expo-document-picker';
import { supabase } from '@/lib/supabase';
import { Colors, Spacing, Radius, formatMontant } from '@/lib/colors';
import { useAuth } from '@/src/context/AuthContext';
import { useRealtime } from '@/src/context/RealtimeContext';
import { openPreuveDocument } from '@/src/lib/preuveHelper';
import type { Depense } from '@/lib/database.types';
import { useOffline } from '@/src/context/OfflineContext';
import { enqueueOfflineExpense } from '@/src/lib/dbOffline';
import { triggerNotification, getPushSettings } from '@/src/lib/notifications';

const CATEGORIES_DEPENSE = [
  { id: 'Transport / Livraison', label: '🚚 Transport & Livraison', icon: 'bus-outline' },
  { id: 'Factures / Loyer', label: '⚡ Factures & Loyer', icon: 'document-text-outline' },
  { id: 'Salaire / Avance', label: '💼 Salaire & Avance', icon: 'person-outline' },
  { id: 'Fournitures', label: '🛠️ Fournitures & Matériel', icon: 'construct-outline' },
  { id: 'Autre', label: '📌 Autre dépense', icon: 'ellipsis-horizontal-circle-outline' },
];

export default function DepensesScreen() {
  const insets = useSafeAreaInsets();
  const { profile, boutique } = useAuth();
  const { depensesRefreshSignal } = useRealtime();
  const { isOffline, refreshPendingCounts } = useOffline();

  const [depenses, setDepenses] = useState<Depense[]>([]);
  const [loading, setLoading] = useState(true);
  const [modalVisible, setModalVisible] = useState(false);
  const [saving, setSaving] = useState(false);

  // Solde disponible par caisse
  const [soldeEspeces, setSoldeEspeces] = useState(0);
  const [soldeMomo, setSoldeMomo] = useState(0);

  // Form state
  const [montant, setMontant] = useState('');
  const [categorie, setCategorie] = useState('Transport / Livraison');
  const [description, setDescription] = useState('');
  const [modePaiement, setModePaiement] = useState<'especes' | 'momo'>('especes');
  const [preuveUri, setPreuveUri] = useState<string | null>(null);
  const [preuveName, setPreuveName] = useState<string | null>(null);
  const [preuveType, setPreuveType] = useState<'image' | 'pdf' | null>(null);
  const [selectedPreuveModal, setSelectedPreuveModal] = useState<Depense | null>(null);

  // Filter states
  const [filterCat, setFilterCat] = useState<string>('tous');
  const [filterPeriode, setFilterPeriode] = useState<'jour' | 'semaine' | 'mois' | 'tous'>('mois');
  const [filterMode, setFilterMode] = useState<'tous' | 'especes' | 'momo'>('tous');
  const [searchQuery, setSearchQuery] = useState('');

  const devise = boutique?.devise === 'XOF' ? 'FCFA' : (boutique?.devise ?? 'FCFA');

  const fetchBalances = useCallback(async () => {
    if (!profile?.boutique_id) return;
    try {
      const [ventesRes, depensesRes, paiementsRes] = await Promise.all([
        supabase.from('ventes').select('total, mode_paiement').eq('boutique_id', profile.boutique_id).eq('annulee', false),
        supabase.from('depenses').select('montant, mode_paiement').eq('boutique_id', profile.boutique_id),
        supabase.from('paiements_reliquats').select('montant, mode_paiement, reliquat:reliquats_clients!inner(boutique_id, type)').eq('reliquat.boutique_id', profile.boutique_id),
      ]);

      const vData = ventesRes.data ?? [];
      const dData = depensesRes.data ?? [];
      const pData = (paiementsRes.data ?? []).filter((pr: any) => pr.reliquat?.type === 'dette_client');

      const caEsp = vData.filter(v => v.mode_paiement === 'especes').reduce((s, v) => s + v.total, 0);
      const caMomo = vData.filter(v => v.mode_paiement === 'momo').reduce((s, v) => s + v.total, 0);

      const acomptesEsp = pData.filter((p: any) => p.mode_paiement !== 'momo').reduce((s, p) => s + (p.montant || 0), 0);
      const acomptesMomo = pData.filter((p: any) => p.mode_paiement === 'momo').reduce((s, p) => s + (p.montant || 0), 0);

      const depEsp = dData.filter(d => d.mode_paiement !== 'momo').reduce((s, d) => s + d.montant, 0);
      const depMomo = dData.filter(d => d.mode_paiement === 'momo').reduce((s, d) => s + d.montant, 0);

      setSoldeEspeces((caEsp + acomptesEsp) - depEsp);
      setSoldeMomo((caMomo + acomptesMomo) - depMomo);
    } catch (e) {
      console.error('Erreur chargement soldes:', e);
    }
  }, [profile?.boutique_id]);

  const fetchDepenses = useCallback(async () => {
    if (!profile?.boutique_id) return;
    setLoading(true);
    try {
      fetchBalances();
      const { data, error } = await supabase
        .from('depenses')
        .select('*')
        .eq('boutique_id', profile.boutique_id)
        .order('created_at', { ascending: false });

      if (!error && data) {
        setDepenses(data as Depense[]);
      }
    } catch (e) {
      console.error('Erreur chargement dépenses:', e);
    } finally {
      setLoading(false);
    }
  }, [profile?.boutique_id, fetchBalances]);

  useEffect(() => {
    fetchDepenses();
  }, [fetchDepenses, depensesRefreshSignal]);

  const handleSupprimerDepense = (id: string, cat: string, mont: number) => {
    if (profile?.role !== 'proprietaire' && profile?.role !== 'gerant' && profile?.role !== 'admin') {
      Alert.alert('⛔ Permission refusée', 'Seul un gérant ou propriétaire peut supprimer une dépense.');
      return;
    }

    Alert.alert(
      'Supprimer cette dépense ?',
      `Voulez-vous supprimer la dépense "${cat}" de ${formatMontant(mont, devise)} ?`,
      [
        { text: 'Annuler', style: 'cancel' },
        {
          text: 'Supprimer',
          style: 'destructive',
          onPress: async () => {
            await supabase.from('depenses').delete().eq('id', id);
            fetchDepenses();
          },
        },
      ]
    );
  };

  const handlePickPreuve = () => {
    Alert.alert(
      'Joindre un reçu / preuve',
      'Choisissez comment ajouter le justificatif :',
      [
        {
          text: '📷 Prendre une photo',
          onPress: async () => {
            try {
              const perm = await ImagePicker.requestCameraPermissionsAsync();
              if (!perm.granted) {
                Alert.alert('Permission requise', 'L\'accès à l\'appareil photo est nécessaire.');
                return;
              }
              const res = await ImagePicker.launchCameraAsync({
                quality: 0.3,
                allowsEditing: true,
                base64: true,
              });
              if (!res.canceled && res.assets[0]) {
                const asset = res.assets[0];
                const b64 = asset.base64 ? `data:image/jpeg;base64,${asset.base64}` : asset.uri;
                setPreuveUri(b64);
                setPreuveName('Photo_Recu.jpg');
                setPreuveType('image');
              }
            } catch (err) {
              console.error('Erreur caméra:', err);
            }
          },
        },
        {
          text: '🖼️ Choisir une image',
          onPress: async () => {
            try {
              const res = await ImagePicker.launchImageLibraryAsync({
                mediaTypes: ['images'],
                quality: 0.3,
                allowsEditing: true,
                base64: true,
              });
              if (!res.canceled && res.assets[0]) {
                const asset = res.assets[0];
                const b64 = asset.base64 ? `data:${asset.mimeType || 'image/jpeg'};base64,${asset.base64}` : asset.uri;
                setPreuveUri(b64);
                setPreuveName(asset.fileName || 'Image_Recu.jpg');
                setPreuveType('image');
              }
            } catch (err) {
              console.error('Erreur galerie:', err);
            }
          },
        },
        {
          text: '📄 Choisir un document / PDF',
          onPress: async () => {
            try {
              const res = await DocumentPicker.getDocumentAsync({
                type: ['application/pdf', 'image/*'],
                copyToCacheDirectory: true,
              });
              if (!res.canceled && res.assets[0]) {
                const asset = res.assets[0];
                setPreuveUri(asset.uri);
                setPreuveName(asset.name || 'Document_Preuve.pdf');
                setPreuveType(asset.mimeType?.includes('pdf') || asset.name.endsWith('.pdf') ? 'pdf' : 'image');
              }
            } catch (err) {
              console.error('Erreur document picker:', err);
            }
          },
        },
        { text: 'Annuler', style: 'cancel' },
      ]
    );
  };

  const handleAjouterDepense = async () => {
    const montantNum = parseFloat(montant);
    if (isNaN(montantNum) || montantNum <= 0) {
      Alert.alert('Montant invalide', 'Veuillez saisir un montant valide supérieur à 0.');
      return;
    }

    if (!description.trim()) {
      Alert.alert('Motif requis', 'Veuillez préciser le motif / détail exact de la dépense (ex: Facture CIE Juillet, Taxi livraison client Koffi, etc.).');
      return;
    }

    if (!profile?.boutique_id) return;

    // Vérification de la disponibilité du solde de caisse
    const soldeDispo = modePaiement === 'especes' ? soldeEspeces : soldeMomo;
    const labelCaisse = modePaiement === 'especes' ? 'caisse Espèces' : 'caisse Mobile Money';

    if (montantNum > soldeDispo) {
      Alert.alert(
        '⛔ Fonds insuffisants',
        `Le solde disponible sur la ${labelCaisse} est de ${formatMontant(soldeDispo, devise)}.\n\nImpossible d'enregistrer une dépense de ${formatMontant(montantNum, devise)}.`
      );
      return;
    }

    setSaving(true);
    try {
      if (isOffline) {
        await enqueueOfflineExpense({
          id: `off_exp_${Date.now()}`,
          boutique_id: profile.boutique_id,
          enregistre_par: profile.id,
          montant: montantNum,
          mode_paiement: modePaiement,
          categorie,
          description: description.trim(),
          created_at: new Date().toISOString(),
        });
        await refreshPendingCounts();
        Alert.alert('📡 Dépense enregistrée (Hors-Ligne)', 'La dépense a été sauvegardée localement et sera synchronisée dès le retour d\'internet.');
        setMontant('');
        setDescription('');
        setCategorie('Transport / Livraison');
        setPreuveUri(null);
        setPreuveName(null);
        setPreuveType(null);
        setModalVisible(false);
        return;
      }

      const { error } = await supabase.from('depenses').insert({
        boutique_id: profile.boutique_id,
        montant: montantNum,
        categorie,
        description: description.trim(),
        mode_paiement: modePaiement,
        preuve_url: preuveUri,
        enregistre_par: profile.id,
      });

      if (error) throw error;

      // Déclenchement notification push si dépense >= seuil personnalisé par le propriétaire
      const pushSettings = await getPushSettings(profile.boutique_id);
      if (montantNum >= pushSettings.seuilDepense) {
        triggerNotification({
          title: '💸 Dépense Importante Enregistrée',
          body: `Une dépense de ${formatMontant(montantNum, devise)} a été enregistrée pour "${description.trim()}".`,
          targetScreen: '/depenses',
          boutiqueId: profile.boutique_id,
        });
      }

      Alert.alert('✅ Dépense enregistrée', `${formatMontant(montantNum, devise)} ont été enregistrés et déduits de la caisse.`);
      setMontant('');
      setDescription('');
      setCategorie('Transport / Livraison');
      setPreuveUri(null);
      setPreuveName(null);
      setPreuveType(null);
      setModalVisible(false);
      fetchDepenses();
    } catch (e: any) {
      if (e?.message?.includes('Network') || e?.message?.includes('fetch')) {
        await enqueueOfflineExpense({
          id: `off_exp_${Date.now()}`,
          boutique_id: profile.boutique_id,
          enregistre_par: profile.id,
          montant: montantNum,
          mode_paiement: modePaiement,
          categorie,
          description: description.trim(),
          created_at: new Date().toISOString(),
        });
        await refreshPendingCounts();
        Alert.alert('📡 Dépense enregistrée (Hors-Ligne)', 'La dépense a été sauvegardée localement et sera synchronisée à la reconnexion.');
        setMontant('');
        setDescription('');
        setModalVisible(false);
      } else {
        Alert.alert('Erreur', e.message || 'Impossible d\'enregistrer la dépense.');
      }
    } finally {
      setSaving(false);
    }
  };

  // Logique de filtrage des dépenses
  const depensesFiltrees = depenses.filter((item) => {
    if (filterCat !== 'tous' && item.categorie !== filterCat) return false;
    if (filterMode !== 'tous' && item.mode_paiement !== filterMode) return false;

    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase().trim();
      const matchDesc = item.description?.toLowerCase().includes(q);
      const matchCat = item.categorie.toLowerCase().includes(q);
      if (!matchDesc && !matchCat) return false;
    }

    if (filterPeriode !== 'tous') {
      const itemDate = new Date(item.created_at);
      const now = new Date();

      if (filterPeriode === 'jour') {
        const isToday = itemDate.getDate() === now.getDate() &&
          itemDate.getMonth() === now.getMonth() &&
          itemDate.getFullYear() === now.getFullYear();
        if (!isToday) return false;
      } else if (filterPeriode === 'semaine') {
        const diffTime = Math.abs(now.getTime() - itemDate.getTime());
        const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
        if (diffDays > 7) return false;
      } else if (filterPeriode === 'mois') {
        const isThisMonth = itemDate.getMonth() === now.getMonth() &&
          itemDate.getFullYear() === now.getFullYear();
        if (!isThisMonth) return false;
      }
    }

    return true;
  });

  const totalDepensesFiltrees = depensesFiltrees.reduce((acc, d) => acc + d.montant, 0);

  return (
    <SafeAreaView style={styles.container}>
      {/* Header NavBar */}
      <View style={[styles.navBar, { paddingTop: Platform.OS === 'ios' ? 8 : (insets.top > 0 ? insets.top + 4 : 12) }]}>
        <TouchableOpacity style={styles.backBtn} onPress={() => router.back()}>
          <Ionicons name="arrow-back" size={20} color={Colors.ink} />
        </TouchableOpacity>
        <Text style={styles.navTitle}>Dépenses & Sorties de caisse</Text>
        <TouchableOpacity style={styles.addBtnHeader} onPress={() => setModalVisible(true)}>
          <Ionicons name="add" size={22} color="#FFF" />
        </TouchableOpacity>
      </View>

      <ScrollView contentContainerStyle={styles.scrollContent} keyboardShouldPersistTaps="handled">
        {/* Total Summary Banner */}
        <View style={styles.summaryCard}>
          <View style={styles.summaryIconBox}>
            <Ionicons name="arrow-up-circle-outline" size={28} color="#DC2626" />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.summaryLabel}>
              Total des sorties ({filterPeriode === 'jour' ? 'Aujourd\'hui' : filterPeriode === 'semaine' ? '7 jours' : filterPeriode === 'mois' ? 'Ce mois' : 'Global'})
            </Text>
            <Text style={styles.summaryValue}>{formatMontant(totalDepensesFiltrees, devise)}</Text>
            <Text style={styles.summarySub}>{depensesFiltrees.length} dépense{depensesFiltrees.length > 1 ? 's' : ''} trouvée{depensesFiltrees.length > 1 ? 's' : ''}</Text>
          </View>
        </View>

        {/* Formulaire Modal / Inline */}
        {modalVisible && (
          <View style={styles.formCard}>
            <View style={styles.formCardHeader}>
              <Text style={styles.formTitle}>Enregistrer une dépense</Text>
              <TouchableOpacity onPress={() => setModalVisible(false)}>
                <Ionicons name="close" size={22} color={Colors.muted} />
              </TouchableOpacity>
            </View>

            {/* Montant */}
            <Text style={styles.label}>Montant de la dépense ({devise}) *</Text>
            <TextInput
              style={styles.inputBig}
              placeholder="ex: 15 000"
              placeholderTextColor={Colors.muted}
              value={montant}
              onChangeText={setMontant}
              keyboardType="numeric"
              autoFocus
            />

            {/* Quick Amount Presets */}
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 2, marginBottom: 4 }}>
              {[1000, 2000, 5000, 10000, 25000, 50000].map(amt => (
                <TouchableOpacity
                  key={amt}
                  style={{ backgroundColor: Colors.surfaceContainerLow, borderWidth: 1, borderColor: Colors.line, borderRadius: Radius.full, paddingHorizontal: 10, paddingVertical: 4 }}
                  onPress={() => setMontant(String(amt))}
                >
                  <Text style={{ fontFamily: 'IBMPlexMono_600SemiBold', fontSize: 11, color: Colors.inkSoft }}>
                    +{amt >= 1000 ? `${amt / 1000}k` : amt}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>

            {/* Catégories */}
            <Text style={styles.label}>Catégorie *</Text>
            <View style={styles.categoriesRow}>
              {CATEGORIES_DEPENSE.map((cat) => (
                <TouchableOpacity
                  key={cat.id}
                  style={[styles.catPill, categorie === cat.id && styles.catPillActive]}
                  onPress={() => setCategorie(cat.id)}
                >
                  <Text style={[styles.catPillText, categorie === cat.id && styles.catPillTextActive]}>
                    {cat.label}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>

            {/* Mode de paiement */}
            <Text style={styles.label}>Origine des fonds *</Text>
            <View style={styles.paymentModeRow}>
              <TouchableOpacity
                style={[styles.modeBtn, modePaiement === 'especes' && styles.modeBtnActive]}
                onPress={() => setModePaiement('especes')}
              >
                <Ionicons name="cash-outline" size={18} color={modePaiement === 'especes' ? '#FFF' : Colors.ink} />
                <Text style={[styles.modeBtnText, modePaiement === 'especes' && styles.modeBtnTextActive]}>Caisse Espèces</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={[styles.modeBtn, modePaiement === 'momo' && styles.modeBtnActive]}
                onPress={() => setModePaiement('momo')}
              >
                <Ionicons name="phone-portrait-outline" size={18} color={modePaiement === 'momo' ? '#FFF' : Colors.ink} />
                <Text style={[styles.modeBtnText, modePaiement === 'momo' && styles.modeBtnTextActive]}>Mobile Money</Text>
              </TouchableOpacity>
            </View>

            {/* Description / Motif Explicite */}
            <Text style={styles.label}>Motif / Détail explicite de la dépense *</Text>
            <TextInput
              style={styles.input}
              placeholder="ex: Facture CIE Juillet, Taxi livraison client Koffi, Sacs emballage..."
              placeholderTextColor={Colors.muted}
              value={description}
              onChangeText={setDescription}
            />

            {/* Preuve / Reçu / Facture (Optionnel) */}
            <Text style={styles.label}>Preuve / Reçu ou Facture (Optionnel)</Text>
            {preuveUri ? (
              <View style={styles.preuveSelectedRow}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flex: 1 }}>
                  <Ionicons name={preuveType === 'pdf' ? 'document-text-outline' : 'image-outline'} size={20} color="#2563EB" />
                  <Text style={styles.preuveSelectedText} numberOfLines={1}>
                    {preuveName || 'Preuve sélectionnée'}
                  </Text>
                </View>
                <TouchableOpacity onPress={() => { setPreuveUri(null); setPreuveName(null); setPreuveType(null); }}>
                  <Ionicons name="close-circle" size={20} color="#EF4444" />
                </TouchableOpacity>
              </View>
            ) : (
              <TouchableOpacity style={styles.uploadBtn} onPress={handlePickPreuve}>
                <Ionicons name="attach-outline" size={18} color={Colors.ink} />
                <Text style={styles.uploadBtnText}>Joindre une photo, un reçu ou un PDF</Text>
              </TouchableOpacity>
            )}

            <TouchableOpacity style={styles.saveBtn} onPress={handleAjouterDepense} disabled={saving}>
              {saving ? (
                <ActivityIndicator color="#FFF" />
              ) : (
                <>
                  <Ionicons name="checkmark-circle-outline" size={20} color="#FFF" style={{ marginRight: 6 }} />
                  <Text style={styles.saveBtnText}>Valider la dépense ({formatMontant(parseFloat(montant) || 0, devise)})</Text>
                </>
              )}
            </TouchableOpacity>
          </View>
        )}

        {/* --- BARRE DE FILTRES REPENSED & ELEGANTE --- */}
        <View style={styles.filterSection}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
            <Text style={{ fontFamily: 'SpaceGrotesk_700Bold', fontSize: 14, color: Colors.ink }}>
              🔍 Recherche & Filtres
            </Text>
            {(filterCat !== 'tous' || filterPeriode !== 'mois' || filterMode !== 'tous' || !!searchQuery) && (
              <TouchableOpacity
                onPress={() => {
                  setFilterCat('tous');
                  setFilterPeriode('mois');
                  setFilterMode('tous');
                  setSearchQuery('');
                }}
                style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}
              >
                <Ionicons name="refresh-outline" size={13} color={Colors.marigold} />
                <Text style={{ fontFamily: 'Inter_600SemiBold', fontSize: 12, color: Colors.marigold }}>Réinitialiser</Text>
              </TouchableOpacity>
            )}
          </View>

          {/* Recherche Textuelle par Motif */}
          <View style={styles.searchBarRow}>
            <Ionicons name="search-outline" size={18} color={Colors.muted} />
            <TextInput
              style={styles.searchBarInput}
              placeholder="Rechercher par motif (ex: CIE, Taxi, Sacs...)"
              placeholderTextColor={Colors.muted}
              value={searchQuery}
              onChangeText={setSearchQuery}
            />
            {!!searchQuery && (
              <TouchableOpacity onPress={() => setSearchQuery('')}>
                <Ionicons name="close-circle" size={18} color={Colors.muted} />
              </TouchableOpacity>
            )}
          </View>

          {/* Segment Période - Native Segmented Control Style */}
          <View style={styles.segmentedControl}>
            {[
              { id: 'mois', label: 'Ce mois' },
              { id: 'semaine', label: '7 jours' },
              { id: 'jour', label: 'Aujourd\'hui' },
              { id: 'tous', label: 'Toutes' },
            ].map((p) => {
              const active = filterPeriode === p.id;
              return (
                <TouchableOpacity
                  key={p.id}
                  style={[styles.segmentBtn, active && styles.segmentBtnActive]}
                  onPress={() => setFilterPeriode(p.id as any)}
                >
                  <Text style={[styles.segmentBtnText, active && styles.segmentBtnTextActive]}>{p.label}</Text>
                </TouchableOpacity>
              );
            })}
          </View>

          {/* Filtres par Catégorie avec Icônes Vectorielles Nettes */}
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6, marginVertical: 8 }}>
            <TouchableOpacity style={[styles.cleanPill, filterCat === 'tous' && styles.cleanPillActive]} onPress={() => setFilterCat('tous')}>
              <Text style={[styles.cleanPillText, filterCat === 'tous' && styles.cleanPillTextActive]}>Toutes catégories</Text>
            </TouchableOpacity>

            <TouchableOpacity style={[styles.cleanPill, filterCat === 'Réapprovisionnement' && styles.cleanPillActive]} onPress={() => setFilterCat('Réapprovisionnement')}>
              <Ionicons name="cube-outline" size={14} color={filterCat === 'Réapprovisionnement' ? Colors.marigold : Colors.inkSoft} style={{ marginRight: 4 }} />
              <Text style={[styles.cleanPillText, filterCat === 'Réapprovisionnement' && styles.cleanPillTextActive]}>Stock</Text>
            </TouchableOpacity>

            {CATEGORIES_DEPENSE.map((cat) => {
              const active = filterCat === cat.id;
              return (
                <TouchableOpacity
                  key={cat.id}
                  style={[styles.cleanPill, active && styles.cleanPillActive]}
                  onPress={() => setFilterCat(cat.id)}
                >
                  <Ionicons name={cat.icon as any} size={14} color={active ? Colors.marigold : Colors.inkSoft} style={{ marginRight: 4 }} />
                  <Text style={[styles.cleanPillText, active && styles.cleanPillTextActive]}>
                    {cat.id.split('/')[0].trim()}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </ScrollView>

          {/* Filtre Mode de Paiement - Compact Segment */}
          <View style={styles.paymentModeSegment}>
            {[
              { id: 'tous', label: 'Tous modes' },
              { id: 'especes', label: '💵 Espèces' },
              { id: 'momo', label: '📱 Mobile Money' },
            ].map((m) => {
              const active = filterMode === m.id;
              return (
                <TouchableOpacity
                  key={m.id}
                  style={[styles.subSegmentBtn, active && styles.subSegmentBtnActive]}
                  onPress={() => setFilterMode(m.id as any)}
                >
                  <Text style={[styles.subSegmentBtnText, active && styles.subSegmentBtnTextActive]}>{m.label}</Text>
                </TouchableOpacity>
              );
            })}
          </View>
        </View>

        {/* Historique des Dépenses Filtrées */}
        <View style={styles.sectionHeader}>
          <Text style={styles.sectionTitle}>Résultats ({depensesFiltrees.length})</Text>
          <Text style={styles.sectionCount}>{formatMontant(totalDepensesFiltrees, devise)}</Text>
        </View>

        {loading ? (
          <ActivityIndicator size="large" color={Colors.marigold} style={{ marginVertical: 30 }} />
        ) : depensesFiltrees.length === 0 ? (
          <View style={styles.emptyCard}>
            <Ionicons name="funnel-outline" size={40} color={Colors.muted} />
            <Text style={styles.emptyTitle}>Aucune dépense ne correspond aux filtres</Text>
            <Text style={styles.emptySub}>Essayez de modifier vos critères de recherche ou de filtre.</Text>
          </View>
        ) : (
          depensesFiltrees.map((item) => {
            const dateStr = new Date(item.created_at).toLocaleDateString('fr-FR', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });
            return (
              <View key={item.id} style={styles.depenseCard}>
                <View style={styles.depenseTop}>
                  <View style={{ flex: 1, paddingRight: 8 }}>
                    <Text style={{ fontFamily: 'Inter_700Bold', fontSize: 15, color: Colors.ink }}>
                      {item.description || item.categorie}
                    </Text>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 4 }}>
                      <View style={styles.catBadge}>
                        <Text style={styles.catBadgeText}>{item.categorie}</Text>
                      </View>
                      {item.preuve_url && (
                        <TouchableOpacity
                          style={styles.preuveBadge}
                          onPress={() => setSelectedPreuveModal(item)}
                        >
                          <Ionicons name="attach-outline" size={14} color="#2563EB" />
                          <Text style={styles.preuveBadgeText}>Voir preuve / reçu</Text>
                        </TouchableOpacity>
                      )}
                    </View>
                  </View>
                  <Text style={styles.depenseMontant}>-{formatMontant(item.montant, devise)}</Text>
                </View>

                <View style={styles.depenseFooter}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                    <Ionicons name={item.mode_paiement === 'especes' ? 'cash-outline' : 'phone-portrait-outline'} size={14} color={Colors.muted} />
                    <Text style={styles.depenseMeta}>{item.mode_paiement === 'especes' ? 'Caisse espèces' : 'Mobile Money'} · {dateStr}</Text>
                  </View>

                  {(profile?.role === 'proprietaire' || profile?.role === 'gerant' || profile?.role === 'admin') && (
                    <TouchableOpacity onPress={() => handleSupprimerDepense(item.id, item.categorie, item.montant)}>
                      <Ionicons name="trash-outline" size={16} color={Colors.alert} />
                    </TouchableOpacity>
                  )}
                </View>
              </View>
            );
          })
        )}
      </ScrollView>

      {/* Modal Aperçu de la Preuve / Reçu */}
      <Modal visible={!!selectedPreuveModal} transparent animationType="fade" onRequestClose={() => setSelectedPreuveModal(null)}>
        <View style={styles.modalOverlay}>
          <View style={styles.modalSheet}>
            <View style={styles.modalHeader}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <Ionicons name="document-text-outline" size={20} color={Colors.ink} />
                <Text style={styles.modalTitle}>Justificatif de Dépense</Text>
              </View>
              <TouchableOpacity onPress={() => setSelectedPreuveModal(null)}>
                <Ionicons name="close" size={22} color={Colors.ink} />
              </TouchableOpacity>
            </View>

            {selectedPreuveModal && (
              <View style={{ gap: 12, marginVertical: 10 }}>
                <View style={{ backgroundColor: '#F8FAFC', borderRadius: Radius.md, padding: 12, borderWidth: 1, borderColor: Colors.line, gap: 4 }}>
                  <Text style={{ fontFamily: 'Inter_700Bold', fontSize: 14, color: Colors.ink }}>
                    {selectedPreuveModal.categorie} — {formatMontant(selectedPreuveModal.montant, devise)}
                  </Text>
                  <Text style={{ fontFamily: 'Inter_500Medium', fontSize: 12, color: Colors.muted }}>
                    Motif : {selectedPreuveModal.description || 'Dépense enregistrée'}
                  </Text>
                </View>

                {selectedPreuveModal.preuve_url?.startsWith('data:image') || selectedPreuveModal.preuve_url?.includes('.jpg') || selectedPreuveModal.preuve_url?.includes('.png') || selectedPreuveModal.preuve_url?.includes('.jpeg') ? (
                  <TouchableOpacity onPress={() => openPreuveDocument(selectedPreuveModal.preuve_url!, 'Preuve_Justificatif.jpg')}>
                    <Image
                      source={{ uri: selectedPreuveModal.preuve_url }}
                      style={{ width: '100%', height: 320, borderRadius: Radius.md, backgroundColor: '#000' }}
                      resizeMode="contain"
                    />
                  </TouchableOpacity>
                ) : (
                  <TouchableOpacity
                    style={{ padding: 24, alignItems: 'center', justifyContent: 'center', backgroundColor: '#F1F5F9', borderRadius: Radius.md, gap: 10, borderWidth: 1, borderColor: '#CBD5E1' }}
                    onPress={() => openPreuveDocument(selectedPreuveModal.preuve_url!, 'Facture_Preuve.pdf')}
                  >
                    <Ionicons name="document-text-outline" size={48} color="#2563EB" />
                    <Text style={{ fontFamily: 'Inter_700Bold', fontSize: 15, color: Colors.ink, textAlign: 'center' }}>
                      Document PDF / Fichier Joint
                    </Text>
                    <Text style={{ fontFamily: 'Inter_400Regular', fontSize: 12, color: Colors.muted, textAlign: 'center' }}>
                      Cliquer ci-dessous pour ouvrir et consulter la preuve PDF complète.
                    </Text>
                    <View style={{ backgroundColor: '#2563EB', paddingHorizontal: 16, paddingVertical: 10, borderRadius: Radius.md, marginTop: 6, flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                      <Ionicons name="open-outline" size={16} color="#FFF" />
                      <Text style={{ fontFamily: 'Inter_700Bold', fontSize: 13, color: '#FFF' }}>
                        📄 Ouvrir le document PDF
                      </Text>
                    </View>
                  </TouchableOpacity>
                )}
              </View>
            )}
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.paper },
  navBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: Spacing.marginPage, paddingBottom: 12, borderBottomWidth: 1, borderBottomColor: Colors.line, backgroundColor: Colors.surfaceContainerLowest },
  backBtn: { width: 36, height: 36, borderRadius: Radius.full, backgroundColor: Colors.surfaceContainerHigh, alignItems: 'center', justifyContent: 'center' },
  navTitle: { fontFamily: 'SpaceGrotesk_700Bold', fontSize: 17, color: Colors.ink },
  addBtnHeader: { width: 36, height: 36, borderRadius: Radius.full, backgroundColor: Colors.marigold, alignItems: 'center', justifyContent: 'center' },
  scrollContent: { padding: Spacing.marginPage, gap: 14, paddingBottom: 80 },

  summaryCard: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: '#FEE2E2', borderWidth: 1, borderColor: '#FCA5A5', borderRadius: Radius.lg, padding: 16 },
  summaryIconBox: { width: 44, height: 44, borderRadius: 22, backgroundColor: '#FEF2F2', alignItems: 'center', justifyContent: 'center' },
  summaryLabel: { fontFamily: 'Inter_500Medium', fontSize: 12, color: '#991B1B' },
  summaryValue: { fontFamily: 'IBMPlexMono_700Bold', fontSize: 20, color: '#DC2626', marginTop: 2 },
  summarySub: { fontFamily: 'Inter_400Regular', fontSize: 11, color: Colors.muted },
  nouvelleDepenseBtn: { backgroundColor: Colors.marigold, paddingHorizontal: 12, paddingVertical: 8, borderRadius: Radius.full },
  nouvelleDepenseBtnText: { fontFamily: 'Inter_700Bold', fontSize: 12, color: '#FFF' },

  filterSection: { backgroundColor: Colors.surface, borderWidth: 1, borderColor: Colors.line, borderRadius: Radius.lg, padding: 14 },
  searchBarRow: { flexDirection: 'row', alignItems: 'center', backgroundColor: Colors.surfaceContainerLow, borderWidth: 1, borderColor: Colors.line, borderRadius: Radius.md, paddingHorizontal: 10, height: 42, gap: 8, marginBottom: 10 },
  searchBarInput: { flex: 1, fontFamily: 'Inter_500Medium', fontSize: 13, color: Colors.ink },

  segmentedControl: { flexDirection: 'row', backgroundColor: Colors.surfaceContainerLow, borderRadius: Radius.md, padding: 3, marginBottom: 6 },
  segmentBtn: { flex: 1, paddingVertical: 6, alignItems: 'center', justifyContent: 'center', borderRadius: Radius.sm },
  segmentBtnActive: { backgroundColor: Colors.surface, shadowColor: '#000', shadowOffset: { width: 0, height: 1 }, shadowOpacity: 0.08, shadowRadius: 2, elevation: 1 },
  segmentBtnText: { fontFamily: 'Inter_500Medium', fontSize: 11, color: Colors.muted },
  segmentBtnTextActive: { fontFamily: 'Inter_700Bold', color: Colors.ink },

  cleanPill: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 12, paddingVertical: 6, borderRadius: Radius.full, backgroundColor: Colors.surfaceContainerLow, borderWidth: 1, borderColor: Colors.line },
  cleanPillActive: { backgroundColor: Colors.ink, borderColor: Colors.ink },
  cleanPillText: { fontFamily: 'Inter_600SemiBold', fontSize: 11, color: Colors.inkSoft },
  cleanPillTextActive: { color: '#FFF', fontFamily: 'Inter_700Bold' },

  paymentModeSegment: { flexDirection: 'row', gap: 6, backgroundColor: Colors.surfaceContainerLow, borderRadius: Radius.md, padding: 3 },
  subSegmentBtn: { flex: 1, paddingVertical: 6, alignItems: 'center', justifyContent: 'center', borderRadius: Radius.sm },
  subSegmentBtnActive: { backgroundColor: Colors.ink },
  subSegmentBtnText: { fontFamily: 'Inter_600SemiBold', fontSize: 11, color: Colors.inkSoft },
  subSegmentBtnTextActive: { color: '#FFF', fontFamily: 'Inter_700Bold' },

  formCard: { backgroundColor: Colors.surface, borderWidth: 1, borderColor: Colors.line, borderRadius: Radius.lg, padding: 16, gap: 10, shadowColor: '#000', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.05, shadowRadius: 4, elevation: 2 },
  formCardHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  formTitle: { fontFamily: 'SpaceGrotesk_700Bold', fontSize: 16, color: Colors.ink },

  label: { fontFamily: 'Inter_600SemiBold', fontSize: 12, color: Colors.inkSoft, marginTop: 4 },
  inputBig: { fontFamily: 'IBMPlexMono_700Bold', fontSize: 22, color: Colors.ink, backgroundColor: Colors.surfaceContainerLow, borderWidth: 1, borderColor: Colors.line, borderRadius: Radius.md, paddingHorizontal: 12, height: 50 },
  input: { fontFamily: 'Inter_500Medium', fontSize: 14, color: Colors.ink, backgroundColor: Colors.surfaceContainerLow, borderWidth: 1, borderColor: Colors.line, borderRadius: Radius.md, paddingHorizontal: 12, height: 44 },

  categoriesRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  catPill: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: Radius.full, backgroundColor: Colors.surfaceContainerHigh, borderWidth: 1, borderColor: Colors.line },
  catPillActive: { backgroundColor: Colors.ink, borderColor: Colors.ink },
  catPillText: { fontFamily: 'Inter_500Medium', fontSize: 12, color: Colors.inkSoft },
  catPillTextActive: { color: '#FFF', fontFamily: 'Inter_700Bold' },

  paymentModeRow: { flexDirection: 'row', gap: 10 },
  modeBtn: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, height: 42, borderRadius: Radius.md, borderWidth: 1, borderColor: Colors.line, backgroundColor: Colors.surfaceContainerLow },
  modeBtnActive: { backgroundColor: Colors.ink, borderColor: Colors.ink },
  modeBtnText: { fontFamily: 'Inter_600SemiBold', fontSize: 12, color: Colors.ink },
  modeBtnTextActive: { color: '#FFF' },

  saveBtn: { backgroundColor: Colors.marigold, height: 46, borderRadius: Radius.md, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', marginTop: 8 },
  saveBtnText: { fontFamily: 'Inter_700Bold', fontSize: 14, color: '#FFF' },

  sectionHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 6 },
  sectionTitle: { fontFamily: 'SpaceGrotesk_700Bold', fontSize: 15, color: Colors.ink },
  sectionCount: { fontFamily: 'IBMPlexMono_600SemiBold', fontSize: 13, color: Colors.muted },

  emptyCard: { alignItems: 'center', justifyContent: 'center', padding: 30, backgroundColor: Colors.surface, borderRadius: Radius.lg, borderWidth: 1, borderColor: Colors.line, gap: 8 },
  emptyTitle: { fontFamily: 'Inter_700Bold', fontSize: 15, color: Colors.ink },
  emptySub: { fontFamily: 'Inter_400Regular', fontSize: 13, color: Colors.muted, textAlign: 'center' },

  depenseCard: { backgroundColor: Colors.surface, borderWidth: 1, borderColor: Colors.line, borderRadius: Radius.lg, padding: 14, gap: 8, shadowColor: '#000', shadowOffset: { width: 0, height: 1 }, shadowOpacity: 0.03, shadowRadius: 3, elevation: 1 },
  depenseTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' },
  catBadge: { backgroundColor: Colors.surfaceContainerHigh, paddingHorizontal: 8, paddingVertical: 2, borderRadius: Radius.sm },
  catBadgeText: { fontFamily: 'Inter_600SemiBold', fontSize: 11, color: Colors.inkSoft },
  depenseMontant: { fontFamily: 'IBMPlexMono_700Bold', fontSize: 16, color: '#DC2626' },

  depenseFooter: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingTop: 6, borderTopWidth: 1, borderTopColor: Colors.surfaceContainerLow },
  depenseMeta: { fontFamily: 'Inter_400Regular', fontSize: 11, color: Colors.muted },

  uploadBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, height: 42, borderRadius: Radius.md, borderWidth: 1, borderColor: '#CBD5E1', borderStyle: 'dashed', backgroundColor: Colors.surfaceContainerLow },
  uploadBtnText: { fontFamily: 'Inter_600SemiBold', fontSize: 12, color: Colors.inkSoft },
  preuveSelectedRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', backgroundColor: '#EFF6FF', borderWidth: 1, borderColor: '#93C5FD', borderRadius: Radius.md, paddingHorizontal: 12, height: 42 },
  preuveSelectedText: { fontFamily: 'Inter_600SemiBold', fontSize: 12, color: '#1E40AF' },

  preuveBadge: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: '#EFF6FF', borderWidth: 1, borderColor: '#BFDBFE', paddingHorizontal: 8, paddingVertical: 2, borderRadius: Radius.sm },
  preuveBadgeText: { fontFamily: 'Inter_600SemiBold', fontSize: 11, color: '#2563EB' },

  modalOverlay: { flex: 1, backgroundColor: 'rgba(15, 23, 42, 0.6)', justifyContent: 'flex-end' },
  modalSheet: { backgroundColor: '#FFF', borderTopLeftRadius: Radius.xl, borderTopRightRadius: Radius.xl, padding: Spacing.marginPage, paddingBottom: 40 },
  modalHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10, borderBottomWidth: 1, borderBottomColor: '#E2E8F0', paddingBottom: 10 },
  modalTitle: { fontFamily: 'SpaceGrotesk_700Bold', fontSize: 16, color: '#0F172A' },
});
