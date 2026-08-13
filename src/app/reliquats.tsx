import React, { useState, useEffect, useCallback } from 'react';
import {
  View, Text, StyleSheet, ScrollView, TouchableOpacity,
  TextInput, Alert, ActivityIndicator, SafeAreaView, Platform, Modal, KeyboardAvoidingView
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { supabase } from '@/lib/supabase';
import { Colors, Spacing, Radius, formatMontant } from '@/lib/colors';
import { useAuth } from '@/src/context/AuthContext';
import { useRealtime } from '@/src/context/RealtimeContext';
import type { ReliquatClient, PaiementReliquat } from '@/lib/database.types';

export default function ReliquatsScreen() {
  const insets = useSafeAreaInsets();
  const { profile, boutique } = useAuth();
  const { reliquatsRefreshSignal } = useRealtime();

  const [reliquats, setReliquats] = useState<ReliquatClient[]>([]);
  const [loading, setLoading] = useState(true);

  // Filtres
  const [filterType, setFilterType] = useState<'dette_client' | 'monnaie_due' | 'tous'>('dette_client');
  const [filterStatut, setFilterStatut] = useState<'tous' | 'en_attente' | 'partiel' | 'regle'>('tous');

  // Modal Versement / Remboursement / Encaissement
  const [selectedReliquat, setSelectedReliquat] = useState<ReliquatClient | null>(null);
  const [historiquePaiements, setHistoriquePaiements] = useState<PaiementReliquat[]>([]);
  const [montantPaiement, setMontantPaiement] = useState('');
  const [modePaiementRemb, setModePaiementRemb] = useState<'especes' | 'momo'>('especes');
  const [notePaiement, setNotePaiement] = useState('');
  const [savingPaiement, setSavingPaiement] = useState(false);

  // Modal Création Manuelle
  const [modalNewVisible, setModalNewVisible] = useState(false);
  const [newType, setNewType] = useState<'dette_client' | 'monnaie_due'>('dette_client');
  const [newNom, setNewNom] = useState('');
  const [newTel, setNewTel] = useState('');
  const [newMontant, setNewMontant] = useState('');

  const devise = boutique?.devise === 'XOF' ? 'FCFA' : (boutique?.devise ?? 'FCFA');

  const fetchReliquats = useCallback(async () => {
    if (!profile?.boutique_id) return;
    setLoading(true);
    try {
      const { data, error } = await supabase
        .from('reliquats_clients')
        .select('*')
        .eq('boutique_id', profile.boutique_id)
        .order('created_at', { ascending: false });

      if (!error && data) {
        setReliquats(data as ReliquatClient[]);
      }
    } catch (e) {
      console.error('Erreur chargement reliquats:', e);
    } finally {
      setLoading(false);
    }
  }, [profile?.boutique_id]);

  useEffect(() => {
    fetchReliquats();
  }, [fetchReliquats, reliquatsRefreshSignal]);

  const openPaiementModal = async (rel: ReliquatClient) => {
    setSelectedReliquat(rel);
    setMontantPaiement('');
    setNotePaiement('');
    setModePaiementRemb('especes');

    const { data } = await supabase
      .from('paiements_reliquats')
      .select('*')
      .eq('reliquat_id', rel.id)
      .order('created_at', { ascending: false });

    setHistoriquePaiements((data as PaiementReliquat[]) || []);
  };

  const handleValiderRemboursement = async () => {
    if (!selectedReliquat || !profile?.id) return;

    const valNum = parseFloat(montantPaiement);
    if (isNaN(valNum) || valNum <= 0) {
      Alert.alert('Montant invalide', 'Veuillez saisir un montant valide.');
      return;
    }

    if (valNum > selectedReliquat.montant_restant) {
      Alert.alert('Montant trop élevé', `Le restant est de ${formatMontant(selectedReliquat.montant_restant, devise)}.`);
      return;
    }

    setSavingPaiement(true);
    try {
      const nouveauRestant = selectedReliquat.montant_restant - valNum;
      const nouveauStatut = nouveauRestant <= 0 ? 'regle' : 'partiel';
      const isDette = selectedReliquat.type === 'dette_client';

      // 1. Enregistrer le paiement dans l'historique
      const { error: errPaiement } = await supabase.from('paiements_reliquats').insert({
        reliquat_id: selectedReliquat.id,
        montant: valNum,
        mode_paiement: modePaiementRemb,
        note: notePaiement.trim() || null,
        effectue_par: profile.id,
      });

      if (errPaiement) throw errPaiement;

      // 2. Mettre à jour la fiche
      const { error: errRel } = await supabase.from('reliquats_clients').update({
        montant_restant: nouveauRestant,
        statut: nouveauStatut,
        updated_at: new Date().toISOString(),
      }).eq('id', selectedReliquat.id);

      if (errRel) throw errRel;

      // 3. Le remboursement d'un reliquat n'est pas une dépense de la boutique (géré indépendamment)

      // 4. Si rattaché à une vente à crédit, mettre à jour le statut crédit de la vente
      if (selectedReliquat.vente_id && isDette) {
        await supabase.from('ventes').update({
          statut_credit: nouveauStatut === 'regle' ? 'paye' : 'partiel',
          mode_remboursement: modePaiementRemb,
          date_remboursement: new Date().toISOString(),
        }).eq('id', selectedReliquat.vente_id);
      }

      Alert.alert(
        isDette
          ? (nouveauStatut === 'regle' ? 'Dette client intégralement encaissée !' : 'Acompte enregistré !')
          : (nouveauStatut === 'regle' ? 'Monnaie intégralement remise au client !' : 'Remboursement partiel enregistré !'),
        `Restant pour ${selectedReliquat.client_nom} : ${formatMontant(nouveauRestant, devise)}`
      );

      setSelectedReliquat(null);
      fetchReliquats();
    } catch (e: any) {
      Alert.alert('Erreur', e.message || 'Impossible d\'enregistrer le paiement.');
    } finally {
      setSavingPaiement(false);
    }
  };

  const handleSupprimerReliquat = (id: string, clientNom: string) => {
    if (profile?.role !== 'proprietaire' && profile?.role !== 'gerant' && profile?.role !== 'admin') {
      Alert.alert('⛔ Permission refusée', 'Seul un gérant ou propriétaire peut supprimer une fiche.');
      return;
    }

    Alert.alert(
      'Supprimer cet enregistrement ?',
      `Voulez-vous supprimer la fiche de ${clientNom} ?`,
      [
        { text: 'Annuler', style: 'cancel' },
        {
          text: 'Supprimer',
          style: 'destructive',
          onPress: async () => {
            await supabase.from('reliquats_clients').delete().eq('id', id);
            fetchReliquats();
          },
        },
      ]
    );
  };

  const handleCreerReliquatManuel = async () => {
    if (profile?.role !== 'proprietaire' && profile?.role !== 'gerant' && profile?.role !== 'admin') {
      Alert.alert('Permission refusée', 'Seul le gérant ou propriétaire peut créer un enregistrement manuel.');
      return;
    }

    const montNum = parseFloat(newMontant);
    if (!newNom.trim() || isNaN(montNum) || montNum <= 0 || !profile?.boutique_id) {
      Alert.alert('Champs incomplets', 'Veuillez saisir le nom du client et un montant valide.');
      return;
    }

    try {
      const { error } = await supabase.from('reliquats_clients').insert({
        boutique_id: profile.boutique_id,
        client_nom: newNom.trim(),
        client_telephone: newTel.trim() || null,
        type: newType,
        montant_initial: montNum,
        montant_restant: montNum,
        statut: 'en_attente',
        enregistre_par: profile.id,
      });

      if (error) throw error;

      Alert.alert('Succès', `${newType === 'dette_client' ? 'Dette client' : 'Monnaie due'} de ${formatMontant(montNum, devise)} créée pour ${newNom}.`);
      setNewNom('');
      setNewTel('');
      setNewMontant('');
      setModalNewVisible(false);
      fetchReliquats();
    } catch (e: any) {
      Alert.alert('Erreur', e.message || 'Création échouée.');
    }
  };

  const reliquatsFiltres = reliquats.filter((item) => {
    if (filterType !== 'tous' && item.type !== filterType) return false;
    if (filterStatut === 'en_attente') return item.statut === 'en_attente';
    if (filterStatut === 'partiel') return item.statut === 'partiel';
    if (filterStatut === 'regle') return item.statut === 'regle';
    return true;
  });

  const totalDettesClientsAEncaisser = reliquats
    .filter(r => r.type === 'dette_client' && r.statut !== 'regle')
    .reduce((acc, r) => acc + r.montant_restant, 0);

  const totalMonnaiesDuesARendre = reliquats
    .filter(r => r.type === 'monnaie_due' && r.statut !== 'regle')
    .reduce((acc, r) => acc + r.montant_restant, 0);

  return (
    <SafeAreaView style={styles.container}>
      {/* Header NavBar */}
      <View style={[styles.navBar, { paddingTop: Platform.OS === 'ios' ? 8 : (insets.top > 0 ? insets.top + 4 : 12) }]}>
        <TouchableOpacity style={styles.backBtn} onPress={() => router.back()}>
          <Ionicons name="arrow-back" size={20} color={Colors.ink} />
        </TouchableOpacity>
        <Text style={[styles.navTitle, { flex: 1, marginHorizontal: 8 }]} numberOfLines={1}>Reliquats & Dettes Clients</Text>
        {(profile?.role === 'proprietaire' || profile?.role === 'gerant' || profile?.role === 'admin') && (
          <TouchableOpacity style={styles.addBtnHeader} onPress={() => setModalNewVisible(true)}>
            <Ionicons name="add" size={22} color="#FFF" />
          </TouchableOpacity>
        )}
      </View>

      <ScrollView contentContainerStyle={styles.scrollContent}>
        {/* Top Primary Segmented Control */}
        <View style={styles.segmentedContainer}>
          <TouchableOpacity
            style={[styles.segmentedTab, filterType === 'dette_client' && styles.segmentedTabActiveDette]}
            onPress={() => setFilterType('dette_client')}
          >
            <Ionicons name="card-outline" size={16} color={filterType === 'dette_client' ? '#7C3AED' : Colors.inkSoft} />
            <Text style={[styles.segmentedTabText, filterType === 'dette_client' && styles.segmentedTabTextActiveDette]}>
              Dettes Clients
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.segmentedTab, filterType === 'monnaie_due' && styles.segmentedTabActiveMonnaie]}
            onPress={() => setFilterType('monnaie_due')}
          >
            <Ionicons name="hourglass-outline" size={16} color={filterType === 'monnaie_due' ? '#D97706' : Colors.inkSoft} />
            <Text style={[styles.segmentedTabText, filterType === 'monnaie_due' && styles.segmentedTabTextActiveMonnaie]}>
              Monnaies Dues
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.segmentedTab, filterType === 'tous' && styles.segmentedTabActiveTous]}
            onPress={() => setFilterType('tous')}
          >
            <Text style={[styles.segmentedTabText, filterType === 'tous' && styles.segmentedTabTextActiveTous]}>
              Tous
            </Text>
          </TouchableOpacity>
        </View>

        {/* Hero KPI Summary Card (Adaptive) */}
        {filterType === 'dette_client' ? (
          <View style={[styles.heroKpiCard, { backgroundColor: '#F3E8FF', borderColor: '#D8B4FE' }]}>
            <View style={[styles.heroIconBox, { backgroundColor: '#E9D5FF' }]}>
              <Ionicons name="card-outline" size={24} color="#7C3AED" />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={[styles.heroLabel, { color: '#6B21A8' }]}>Total des Dettes Clients à Encaisser</Text>
              <Text style={[styles.heroValue, { color: '#6B21A8' }]}>{formatMontant(totalDettesClientsAEncaisser, devise)}</Text>
              <Text style={styles.heroSub}>Créances à récupérer auprès des clients</Text>
            </View>
          </View>
        ) : filterType === 'monnaie_due' ? (
          <View style={[styles.heroKpiCard, { backgroundColor: '#FFFBEB', borderColor: '#FCD34D' }]}>
            <View style={[styles.heroIconBox, { backgroundColor: '#FEF3C7' }]}>
              <Ionicons name="hourglass-outline" size={24} color="#D97706" />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={[styles.heroLabel, { color: '#92400E' }]}>Total des Monnaies Dues aux Clients</Text>
              <Text style={[styles.heroValue, { color: '#D97706' }]}>{formatMontant(totalMonnaiesDuesARendre, devise)}</Text>
              <Text style={styles.heroSub}>Avoirs monnaies à rendre aux clients</Text>
            </View>
          </View>
        ) : (
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <View style={[styles.miniKpiCard, { backgroundColor: '#F3E8FF', borderColor: '#D8B4FE' }]}>
              <Text style={{ fontFamily: 'Inter_700Bold', fontSize: 11, color: '#6B21A8' }}>💳 Dettes Clients</Text>
              <Text style={{ fontFamily: 'IBMPlexMono_700Bold', fontSize: 16, color: '#6B21A8', marginTop: 2 }}>
                {formatMontant(totalDettesClientsAEncaisser, devise)}
              </Text>
            </View>
            <View style={[styles.miniKpiCard, { backgroundColor: '#FFFBEB', borderColor: '#FCD34D' }]}>
              <Text style={{ fontFamily: 'Inter_700Bold', fontSize: 11, color: '#92400E' }}>⏳ Monnaies Dues</Text>
              <Text style={{ fontFamily: 'IBMPlexMono_700Bold', fontSize: 16, color: '#D97706', marginTop: 2 }}>
                {formatMontant(totalMonnaiesDuesARendre, devise)}
              </Text>
            </View>
          </View>
        )}

        {/* Secondary Status Filter Pills */}
        <View style={styles.filterRow}>
          <TouchableOpacity style={[styles.filterPill, filterStatut === 'tous' && styles.filterPillActive]} onPress={() => setFilterStatut('tous')}>
            <Text style={[styles.filterPillText, filterStatut === 'tous' && styles.filterPillTextActive]}>Tous ({reliquatsFiltres.length})</Text>
          </TouchableOpacity>

          <TouchableOpacity style={[styles.filterPill, filterStatut === 'en_attente' && styles.filterPillActive]} onPress={() => setFilterStatut('en_attente')}>
            <Text style={[styles.filterPillText, filterStatut === 'en_attente' && styles.filterStatutTextActive]}>En attente</Text>
          </TouchableOpacity>

          <TouchableOpacity style={[styles.filterPill, filterStatut === 'partiel' && styles.filterPillActive]} onPress={() => setFilterStatut('partiel')}>
            <Text style={[styles.filterPillText, filterStatut === 'partiel' && styles.filterStatutTextActive]}>Partiels</Text>
          </TouchableOpacity>

          <TouchableOpacity style={[styles.filterPill, filterStatut === 'regle' && styles.filterPillActive]} onPress={() => setFilterStatut('regle')}>
            <Text style={[styles.filterPillText, filterStatut === 'regle' && styles.filterStatutTextActive]}>Réglés</Text>
          </TouchableOpacity>
        </View>

        {/* List of Reliquats / Dettes */}
        {loading ? (
          <ActivityIndicator size="large" color={Colors.marigold} style={{ marginVertical: 30 }} />
        ) : reliquatsFiltres.length === 0 ? (
          <View style={styles.emptyCard}>
            <Ionicons name="documents-outline" size={40} color={Colors.muted} />
            <Text style={styles.emptyTitle}>
              {filterType === 'dette_client' ? 'Aucune dette client enregistrée' : (filterType === 'monnaie_due' ? 'Aucune monnaie due enregistrée' : 'Aucun enregistrement')}
            </Text>
            <Text style={styles.emptySub}>
              {filterType === 'dette_client' 
                ? 'Les achats à crédit effectués par vos clients apparaîtront ici.'
                : 'Les monnaies restant à rendre aux clients apparaîtront ici.'}
            </Text>
          </View>
        ) : (
          reliquatsFiltres.map((item) => {
            const isRegle = item.statut === 'regle';
            const isPartiel = item.statut === 'partiel';
            const isDette = item.type === 'dette_client';
            const dateStr = new Date(item.created_at).toLocaleDateString('fr-FR', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });

            return (
              <TouchableOpacity
                key={item.id}
                style={[styles.relCard, isRegle && { opacity: 0.85 }]}
                onPress={() => openPaiementModal(item)}
              >
                <View style={styles.relCardHeader}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.clientNom}>{item.client_nom}</Text>
                    {item.client_telephone && (
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 2 }}>
                        <Ionicons name="call-outline" size={12} color={Colors.inkSoft} />
                        <Text style={styles.clientTel}>{item.client_telephone}</Text>
                      </View>
                    )}
                  </View>

                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                    <View style={[
                      styles.typeTag,
                      isDette
                        ? { backgroundColor: '#F3E8FF', borderColor: '#E9D5FF' }
                        : { backgroundColor: '#FEF3C7', borderColor: '#FDE68A' }
                    ]}>
                      <Ionicons name={isDette ? "card-outline" : "hourglass-outline"} size={12} color={isDette ? '#7C3AED' : '#D97706'} />
                      <Text style={[
                        styles.typeTagText,
                        { color: isDette ? '#7C3AED' : '#D97706', fontFamily: 'Inter_700Bold' }
                      ]}>
                        {isDette ? 'Dette Client' : 'Monnaie Due'}
                      </Text>
                    </View>
                    {(profile?.role === 'proprietaire' || profile?.role === 'gerant' || profile?.role === 'admin') && (
                      <TouchableOpacity onPress={() => handleSupprimerReliquat(item.id, item.client_nom)}>
                        <Ionicons name="trash-outline" size={18} color={Colors.alert} />
                      </TouchableOpacity>
                    )}
                  </View>
                </View>

                {/* Amounts Breakdown */}
                <View style={styles.amountBreakdownRow}>
                  <View>
                    <Text style={styles.amountLabel}>{isDette ? 'Montant achat à crédit' : 'Monnaie initiale due'}</Text>
                    <Text style={styles.amountValInit}>{formatMontant(item.montant_initial, devise)}</Text>
                  </View>

                  <View style={{ alignItems: 'flex-end' }}>
                    <Text style={styles.amountLabel}>{isDette ? 'Dette restante' : 'Restant à rembourser'}</Text>
                    <Text style={[styles.amountValRestant, isRegle ? { color: '#16A34A' } : (isDette ? { color: '#7C3AED' } : { color: '#DC2626' })]}>
                      {formatMontant(item.montant_restant, devise)}
                    </Text>
                  </View>
                </View>

                {/* Status bar */}
                <View style={styles.relCardFooter}>
                  <View style={{ flex: 1, paddingRight: 6 }}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                      <View style={[styles.statusDot, isRegle ? { backgroundColor: '#16A34A' } : isPartiel ? { backgroundColor: '#F59E0B' } : { backgroundColor: '#DC2626' }]} />
                      <Text style={styles.statusText} numberOfLines={1}>
                        {isRegle 
                          ? (isDette ? 'Dette entièrement réglée' : 'Monnaie totalement remise') 
                          : isPartiel 
                            ? (isDette ? 'Règlement partiel' : 'Remboursement partiel') 
                            : (isDette ? 'En attente de paiement' : 'En attente de monnaie')}
                      </Text>
                    </View>
                    <Text style={{ fontFamily: 'IBMPlexMono_400Regular', fontSize: 10, color: Colors.muted, marginTop: 2, paddingLeft: 14 }}>
                      {dateStr}
                    </Text>
                  </View>

                  {!isRegle && (
                    <TouchableOpacity
                      style={[
                        styles.btnRembourserCard,
                        isDette ? { backgroundColor: '#7C3AED' } : { backgroundColor: Colors.marigold }
                      ]}
                      onPress={() => openPaiementModal(item)}
                    >
                      <Text style={styles.btnRembourserCardText}>
                        {isDette ? 'Encaisser ➔' : 'Rendre ➔'}
                      </Text>
                    </TouchableOpacity>
                  )}
                </View>
              </TouchableOpacity>
            );
          })
        )}
      </ScrollView>

      {/* Modal Remboursement / Encaissement */}
      {selectedReliquat && (
        <Modal visible transparent animationType="slide" onRequestClose={() => setSelectedReliquat(null)}>
          <KeyboardAvoidingView
            style={styles.modalOverlay}
            behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          >
            <View style={styles.modalContent}>
              <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
                <View style={styles.modalHeader}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.modalTitle}>
                      {selectedReliquat.type === 'dette_client' ? 'Encaisser le Règlement' : 'Remboursement de Monnaie'}
                    </Text>
                    <Text style={styles.modalSub}>{selectedReliquat.client_nom} {selectedReliquat.client_telephone ? `(${selectedReliquat.client_telephone})` : ''}</Text>
                  </View>
                  <TouchableOpacity onPress={() => setSelectedReliquat(null)}>
                    <Ionicons name="close" size={24} color={Colors.ink} />
                  </TouchableOpacity>
                </View>

                {/* Status summary card */}
                <View style={styles.modalSummaryBox}>
                  <View style={styles.modalSummaryRow}>
                    <Text style={styles.summaryBoxText}>
                      {selectedReliquat.type === 'dette_client' ? 'Montant Achat à Crédit :' : 'Monnaie Due Initiale :'}
                    </Text>
                    <Text style={styles.summaryBoxVal}>{formatMontant(selectedReliquat.montant_initial, devise)}</Text>
                  </View>

                  <View style={styles.modalSummaryRow}>
                    <Text style={styles.summaryBoxText}>
                      {selectedReliquat.type === 'dette_client' ? 'Déjà Encaissé :' : 'Déjà Remboursé :'}
                    </Text>
                    <Text style={{ fontFamily: 'IBMPlexMono_600SemiBold', color: '#16A34A' }}>
                      {formatMontant(selectedReliquat.montant_initial - selectedReliquat.montant_restant, devise)}
                    </Text>
                  </View>

                  <View style={[styles.modalSummaryRow, { marginTop: 4, paddingTop: 6, borderTopWidth: 1, borderTopColor: Colors.line }]}>
                    <Text style={{ fontFamily: 'Inter_700Bold', fontSize: 13, color: Colors.ink }}>
                      {selectedReliquat.type === 'dette_client' ? 'Dette Restante :' : 'Restant Dû :'}
                    </Text>
                    <Text style={{ fontFamily: 'IBMPlexMono_700Bold', fontSize: 18, color: selectedReliquat.type === 'dette_client' ? '#7C3AED' : '#DC2626' }}>
                      {formatMontant(selectedReliquat.montant_restant, devise)}
                    </Text>
                  </View>
                </View>

                {/* Form Saisie Versement */}
                {selectedReliquat.montant_restant > 0 && (
                  <View style={{ gap: 10, marginVertical: 10 }}>
                    <Text style={styles.label}>Moyen de paiement reçu *</Text>
                    <View style={{ flexDirection: 'row', gap: 8 }}>
                      <TouchableOpacity
                        style={[
                          styles.modePill,
                          modePaiementRemb === 'especes' && { backgroundColor: '#0F172A', borderColor: '#0F172A' }
                        ]}
                        onPress={() => setModePaiementRemb('especes')}
                      >
                        <Ionicons name="cash-outline" size={16} color={modePaiementRemb === 'especes' ? '#F59E0B' : Colors.muted} />
                        <Text style={[styles.modePillText, modePaiementRemb === 'especes' && { color: '#FFF', fontFamily: 'Inter_700Bold' }]}>Espèces</Text>
                      </TouchableOpacity>

                      <TouchableOpacity
                        style={[
                          styles.modePill,
                          modePaiementRemb === 'momo' && { backgroundColor: '#0F172A', borderColor: '#0F172A' }
                        ]}
                        onPress={() => setModePaiementRemb('momo')}
                      >
                        <Ionicons name="phone-portrait-outline" size={16} color={modePaiementRemb === 'momo' ? '#38BDF8' : Colors.muted} />
                        <Text style={[styles.modePillText, modePaiementRemb === 'momo' && { color: '#FFF', fontFamily: 'Inter_700Bold' }]}>MoMo</Text>
                      </TouchableOpacity>
                    </View>

                    <Text style={styles.label}>
                      {selectedReliquat.type === 'dette_client' ? `Montant versé par le client (${devise}) *` : `Montant rendu au client (${devise}) *`}
                    </Text>
                    <View style={{ flexDirection: 'row', gap: 8 }}>
                      <TextInput
                        style={[styles.input, { flex: 1, fontFamily: 'IBMPlexMono_700Bold', fontSize: 18 }]}
                        placeholder={`max ${formatMontant(selectedReliquat.montant_restant, devise)}`}
                        value={montantPaiement}
                        onChangeText={(text) => {
                          const cleaned = text.replace(/[^0-9.]/g, '');
                          if (!cleaned) {
                            setMontantPaiement('');
                            return;
                          }
                          const val = parseFloat(cleaned);
                          if (!isNaN(val) && val > selectedReliquat.montant_restant) {
                            setMontantPaiement(String(selectedReliquat.montant_restant));
                          } else {
                            setMontantPaiement(cleaned);
                          }
                        }}
                        keyboardType="numeric"
                      />
                      <TouchableOpacity
                        style={styles.btnToutRégler}
                        onPress={() => setMontantPaiement(String(selectedReliquat.montant_restant))}
                      >
                        <Text style={styles.btnToutRéglerText}>
                          {selectedReliquat.type === 'dette_client' ? 'Tout solder' : 'Tout rembourser'}
                        </Text>
                      </TouchableOpacity>
                    </View>

                    <Text style={styles.label}>Note / Commentaire (Optionnel)</Text>
                    <TextInput
                      style={styles.input}
                      placeholder="ex: Règlement par Mobile Money"
                      value={notePaiement}
                      onChangeText={setNotePaiement}
                    />

                    <TouchableOpacity style={styles.modalSubmitBtn} onPress={handleValiderRemboursement} disabled={savingPaiement}>
                      {savingPaiement ? (
                        <ActivityIndicator color="#FFF" />
                      ) : (
                        <Text style={styles.modalSubmitBtnText}>
                          {selectedReliquat.type === 'dette_client'
                            ? `Valider l'encaissement de ${formatMontant(parseFloat(montantPaiement) || 0, devise)}`
                            : `Valider le remboursement de ${formatMontant(parseFloat(montantPaiement) || 0, devise)}`}
                        </Text>
                      )}
                    </TouchableOpacity>
                  </View>
                )}

                {/* Historique des Versements */}
                <Text style={{ fontFamily: 'SpaceGrotesk_700Bold', fontSize: 14, color: Colors.ink, marginTop: 10, marginBottom: 6 }}>
                  Historique des paiements ({historiquePaiements.length})
                </Text>

                {historiquePaiements.length === 0 ? (
                  <Text style={{ fontFamily: 'Inter_400Regular', fontSize: 12, color: Colors.muted, fontStyle: 'italic' }}>
                    Aucun paiement n'a encore été enregistré.
                  </Text>
                ) : (
                  <View style={{ maxHeight: 180 }}>
                    {historiquePaiements.map((p) => (
                      <View key={p.id} style={styles.histRow}>
                        <View>
                          <Text style={styles.histMontant}>
                            {p.mode_paiement === 'momo' ? '📱 ' : '💵 '}
                            {formatMontant(p.montant, devise)}
                          </Text>
                          {p.note && <Text style={styles.histNote}>{p.note}</Text>}
                        </View>
                        <Text style={styles.histDate}>
                          {new Date(p.created_at).toLocaleDateString('fr-FR', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })}
                        </Text>
                      </View>
                    ))}
                  </View>
                )}
              </ScrollView>
            </View>
          </KeyboardAvoidingView>
        </Modal>
      )}

      {/* Modal Création Manuelle Reliquat ou Dette */}
      {modalNewVisible && (
        <Modal visible transparent animationType="slide" onRequestClose={() => setModalNewVisible(false)}>
          <KeyboardAvoidingView
            style={styles.modalOverlay}
            behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          >
            <View style={styles.modalContent}>
              <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
                <View style={styles.modalHeader}>
                  <Text style={styles.modalTitle}>Créer une Fiche Client</Text>
                  <TouchableOpacity onPress={() => setModalNewVisible(false)}>
                    <Ionicons name="close" size={24} color={Colors.ink} />
                  </TouchableOpacity>
                </View>

                <View style={{ gap: 12, marginTop: 4 }}>
                  <Text style={styles.label}>Type de fiche *</Text>
                  <View style={{ flexDirection: 'row', gap: 8 }}>
                    <TouchableOpacity
                      style={[
                        styles.modePill,
                        newType === 'dette_client' && { backgroundColor: '#7C3AED', borderColor: '#7C3AED' }
                      ]}
                      onPress={() => setNewType('dette_client')}
                    >
                      <Ionicons name="card-outline" size={16} color={newType === 'dette_client' ? '#FFF' : Colors.muted} />
                      <Text style={[styles.modePillText, newType === 'dette_client' && { color: '#FFF', fontFamily: 'Inter_700Bold' }]}>Dette Client</Text>
                    </TouchableOpacity>

                    <TouchableOpacity
                      style={[
                        styles.modePill,
                        newType === 'monnaie_due' && { backgroundColor: '#D97706', borderColor: '#D97706' }
                      ]}
                      onPress={() => setNewType('monnaie_due')}
                    >
                      <Ionicons name="hourglass-outline" size={16} color={newType === 'monnaie_due' ? '#FFF' : Colors.muted} />
                      <Text style={[styles.modePillText, newType === 'monnaie_due' && { color: '#FFF', fontFamily: 'Inter_700Bold' }]}>Monnaie Due</Text>
                    </TouchableOpacity>
                  </View>

                  <Text style={styles.label}>Nom du client *</Text>
                  <TextInput style={styles.input} placeholder="ex: Kouamé Jean" value={newNom} onChangeText={setNewNom} />

                  <Text style={styles.label}>Téléphone du client (Optionnel)</Text>
                  <TextInput style={styles.input} placeholder="ex: 0708091011" value={newTel} onChangeText={setNewTel} keyboardType="phone-pad" />

                  <Text style={styles.label}>Montant initial ({devise}) *</Text>
                  <TextInput style={styles.input} placeholder="ex: 15 000" value={newMontant} onChangeText={setNewMontant} keyboardType="numeric" />

                  <TouchableOpacity style={styles.modalSubmitBtn} onPress={handleCreerReliquatManuel}>
                    <Text style={styles.modalSubmitBtnText}>
                      {newType === 'dette_client' ? 'Enregistrer la dette client' : 'Enregistrer la monnaie due'}
                    </Text>
                  </TouchableOpacity>
                </View>
              </ScrollView>
            </View>
          </KeyboardAvoidingView>
        </Modal>
      )}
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

  segmentedContainer: { flexDirection: 'row', backgroundColor: Colors.surfaceContainerHigh, borderRadius: Radius.lg, padding: 4, gap: 4 },
  segmentedTab: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, height: 40, borderRadius: Radius.md },
  segmentedTabActiveDette: { backgroundColor: '#F3E8FF', borderWidth: 1, borderColor: '#D8B4FE' },
  segmentedTabActiveMonnaie: { backgroundColor: '#FFFBEB', borderWidth: 1, borderColor: '#FCD34D' },
  segmentedTabActiveTous: { backgroundColor: '#0F172A' },
  segmentedTabText: { fontFamily: 'Inter_600SemiBold', fontSize: 12, color: Colors.inkSoft },
  segmentedTabTextActiveDette: { fontFamily: 'Inter_700Bold', color: '#6B21A8' },
  segmentedTabTextActiveMonnaie: { fontFamily: 'Inter_700Bold', color: '#92400E' },
  segmentedTabTextActiveTous: { fontFamily: 'Inter_700Bold', color: '#FFFFFF' },

  heroKpiCard: { flexDirection: 'row', alignItems: 'center', gap: 12, borderWidth: 1.5, borderRadius: Radius.lg, padding: 16 },
  heroIconBox: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  heroLabel: { fontFamily: 'Inter_700Bold', fontSize: 12 },
  heroValue: { fontFamily: 'IBMPlexMono_700Bold', fontSize: 20, marginTop: 2 },
  heroSub: { fontFamily: 'Inter_400Regular', fontSize: 11, color: Colors.muted, marginTop: 1 },

  miniKpiCard: { flex: 1, borderWidth: 1.5, borderRadius: Radius.lg, padding: 12 },

  filterRow: { flexDirection: 'row', gap: 6, flexWrap: 'wrap' },
  filterPill: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: Radius.full, backgroundColor: Colors.surfaceContainerHigh, borderWidth: 1, borderColor: Colors.line, flexDirection: 'row', alignItems: 'center', gap: 6 },
  filterPillActive: { backgroundColor: '#0F172A', borderColor: '#0F172A' },
  filterPillText: { fontFamily: 'Inter_600SemiBold', fontSize: 12, color: Colors.inkSoft },
  filterPillTextActive: { color: '#FFF' },
  filterStatutTextActive: { color: '#FFF' },

  btnRembourserCard: { paddingHorizontal: 14, paddingVertical: 7, borderRadius: Radius.full, alignItems: 'center', justifyContent: 'center' },
  btnRembourserCardText: { fontFamily: 'Inter_700Bold', fontSize: 12, color: '#FFFFFF' },

  modePill: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, height: 46, borderRadius: Radius.md, backgroundColor: Colors.surfaceContainerLow, borderWidth: 1.5, borderColor: Colors.line },
  modePillText: { fontFamily: 'Inter_600SemiBold', fontSize: 13, color: Colors.inkSoft },

  emptyCard: { alignItems: 'center', justifyContent: 'center', padding: 30, backgroundColor: Colors.surface, borderRadius: Radius.lg, borderWidth: 1, borderColor: Colors.line, gap: 8 },
  emptyTitle: { fontFamily: 'Inter_700Bold', fontSize: 15, color: Colors.ink },
  emptySub: { fontFamily: 'Inter_400Regular', fontSize: 13, color: Colors.muted, textAlign: 'center' },

  relCard: { backgroundColor: Colors.surface, borderWidth: 1, borderColor: Colors.line, borderRadius: Radius.lg, padding: 14, gap: 10, shadowColor: '#0F172A', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.03, shadowRadius: 4, elevation: 1 },
  relCardHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' },
  clientNom: { fontFamily: 'Inter_700Bold', fontSize: 15, color: Colors.ink },
  clientTel: { fontFamily: 'IBMPlexMono_500Medium', fontSize: 12, color: Colors.muted },
  typeTag: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 8, paddingVertical: 3, borderRadius: Radius.sm, borderWidth: 1 },
  typeTagText: { fontFamily: 'Inter_700Bold', fontSize: 10 },

  amountBreakdownRow: { flexDirection: 'row', justifyContent: 'space-between', backgroundColor: Colors.surfaceContainerLow, padding: 10, borderRadius: Radius.md },
  amountLabel: { fontFamily: 'Inter_500Medium', fontSize: 11, color: Colors.muted },
  amountValInit: { fontFamily: 'IBMPlexMono_600SemiBold', fontSize: 13, color: Colors.inkSoft },
  amountValRestant: { fontFamily: 'IBMPlexMono_700Bold', fontSize: 15, color: '#DC2626' },

  relCardFooter: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingTop: 6, borderTopWidth: 1, borderTopColor: Colors.surfaceContainerLow },
  statusDot: { width: 8, height: 8, borderRadius: 4 },
  statusText: { fontFamily: 'Inter_500Medium', fontSize: 11, color: Colors.muted },

  modalOverlay: { flex: 1, backgroundColor: 'rgba(15, 23, 42, 0.6)', justifyContent: 'flex-end' },
  modalContent: { backgroundColor: Colors.surface, borderTopLeftRadius: Radius.xl, borderTopRightRadius: Radius.xl, padding: 20, gap: 10, maxHeight: '85%' },
  modalHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 },
  modalTitle: { fontFamily: 'SpaceGrotesk_700Bold', fontSize: 17, color: Colors.ink },
  modalSub: { fontFamily: 'Inter_500Medium', fontSize: 13, color: Colors.muted },
  modalSummaryBox: { backgroundColor: Colors.surfaceContainerLow, borderWidth: 1, borderColor: Colors.line, borderRadius: Radius.md, padding: 12, gap: 4 },
  modalSummaryRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  summaryBoxText: { fontFamily: 'Inter_500Medium', fontSize: 12, color: Colors.muted },
  summaryBoxVal: { fontFamily: 'IBMPlexMono_600SemiBold', fontSize: 13, color: Colors.ink },

  label: { fontFamily: 'Inter_600SemiBold', fontSize: 12, color: Colors.inkSoft, marginTop: 4 },
  input: { fontFamily: 'Inter_500Medium', fontSize: 14, color: Colors.ink, backgroundColor: Colors.surfaceContainerLow, borderWidth: 1, borderColor: Colors.line, borderRadius: Radius.md, paddingHorizontal: 12, height: 44 },
  btnToutRégler: { backgroundColor: '#0F172A', paddingHorizontal: 12, justifyContent: 'center', borderRadius: Radius.md },
  btnToutRéglerText: { fontFamily: 'Inter_700Bold', fontSize: 11, color: '#FFF' },

  modalSubmitBtn: { backgroundColor: Colors.marigold, height: 46, borderRadius: Radius.md, alignItems: 'center', justifyContent: 'center', marginTop: 10 },
  modalSubmitBtnText: { fontFamily: 'Inter_700Bold', fontSize: 14, color: Colors.ink },

  histRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: Colors.line },
  histMontant: { fontFamily: 'IBMPlexMono_700Bold', fontSize: 13, color: Colors.ink },
  histNote: { fontFamily: 'Inter_400Regular', fontSize: 11, color: Colors.muted },
  histDate: { fontFamily: 'IBMPlexMono_400Regular', fontSize: 11, color: Colors.muted },
});
