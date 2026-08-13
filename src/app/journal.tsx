import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  View, Text, SectionList, TouchableOpacity, StyleSheet,
  SafeAreaView, Platform, ActivityIndicator, RefreshControl, TextInput, Modal, Image,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { supabase } from '@/lib/supabase';
import { Colors, Spacing, Radius, formatMontant } from '@/lib/colors';
import { openPreuveDocument } from '@/src/lib/preuveHelper';
import { useAuth } from '@/src/context/AuthContext';
import { useRealtime } from '@/src/context/RealtimeContext';

export interface JournalItemFull {
  id: string;
  rawId?: string;
  dateIso: string;
  dateLibelle: string; // ex: "Mardi 11 Août 2026"
  heure: string;       // ex: "14:32"
  utilisateur: string;
  action: string;
  detail: string;
  montant?: string;
  preuve_url?: string | null;
  typeTag: 'vente' | 'depense' | 'dette' | 'monnaie' | 'stock';
  icon: string;
  badgeColor: string;
  created_at: string;
}

type FiltreType = 'tous' | 'vente' | 'depense' | 'reliquat' | 'stock';
type FiltrePeriode = 'aujourd_hui' | 'hier' | '7_jours' | 'mois' | '30_jours' | 'tout';

interface SectionJournal {
  title: string;
  count: number;
  data: JournalItemFull[];
}

export default function JournalScreen() {
  const insets = useSafeAreaInsets();
  const { profile, boutique, userBoutiques } = useAuth();
  const { ventesRefreshSignal, depensesRefreshSignal, reliquatsRefreshSignal, stockRefreshSignal } = useRealtime();

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [search, setSearch] = useState('');
  const [filtreType, setFiltreType] = useState<FiltreType>('tous');
  const [filtrePeriode, setFiltrePeriode] = useState<FiltrePeriode>('7_jours');
  const [modalFilterVisible, setModalFilterVisible] = useState(false);
  const [selectedItem, setSelectedItem] = useState<JournalItemFull | null>(null);

  const [allItems, setAllItems] = useState<JournalItemFull[]>([]);

  const devise = boutique?.devise === 'XOF' ? 'FCFA' : (boutique?.devise ?? 'FCFA');
  const isProprietaireOrAdmin = profile?.role === 'proprietaire' || profile?.role === 'admin';

  const boutiqueIds = useMemo(() => {
    return isProprietaireOrAdmin ? userBoutiques.map(b => b.id) : (profile?.boutique_id ? [profile.boutique_id] : []);
  }, [isProprietaireOrAdmin, userBoutiques, profile?.boutique_id]);

  // Calcul des dates selon filtrePeriode
  const getDateDebutFilter = useCallback(() => {
    const now = new Date();
    if (filtrePeriode === 'aujourd_hui') {
      return new Date(now.getFullYear(), now.getMonth(), now.getDate()).toISOString();
    }
    if (filtrePeriode === 'hier') {
      return new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1).toISOString();
    }
    if (filtrePeriode === '7_jours') {
      return new Date(Date.now() - 7 * 86400000).toISOString();
    }
    if (filtrePeriode === 'mois') {
      return new Date(now.getFullYear(), now.getMonth(), 1).toISOString();
    }
    if (filtrePeriode === '30_jours') {
      return new Date(Date.now() - 30 * 86400000).toISOString();
    }
    return new Date(2020, 0, 1).toISOString(); // Tout
  }, [filtrePeriode]);

  const loadJournal = useCallback(async () => {
    if (boutiqueIds.length === 0) return;
    const dateDebut = getDateDebutFilter();

    try {
      const [ventesRes, depensesRes, paiementsRes, mouvementsRes] = await Promise.all([
        // Ventes
        supabase.from('ventes')
          .select('id, total, mode_paiement, created_at, vendeur:profils!ventes_vendeur_id_fkey(nom)')
          .in('boutique_id', boutiqueIds)
          .eq('annulee', false)
          .gte('created_at', dateDebut)
          .order('created_at', { ascending: false })
          .limit(200),

        // Dépenses
        supabase.from('depenses')
          .select('id, montant, description, categorie, created_at, auteur:profils!depenses_enregistre_par_fkey(nom)')
          .in('boutique_id', boutiqueIds)
          .gte('created_at', dateDebut)
          .order('created_at', { ascending: false })
          .limit(200),

        // Règlements reliquats
        supabase.from('paiements_reliquats')
          .select('id, montant, created_at, note, auteur:profils!paiements_reliquats_effectue_par_fkey(nom), reliquat:reliquats_clients!inner(client_nom, type)')
          .gte('created_at', dateDebut)
          .order('created_at', { ascending: false })
          .limit(200),

        // Mouvements stock
        supabase.from('mouvements_stock')
          .select('id, quantite, type, motif, created_at, auteur:profils!mouvements_stock_effectue_par_fkey(nom), produit:produits(nom)')
          .in('boutique_id', boutiqueIds)
          .gte('created_at', dateDebut)
          .order('created_at', { ascending: false })
          .limit(200),
      ]);

      const list: JournalItemFull[] = [];

      // Ventes
      (ventesRes.data ?? []).forEach((v: any) => {
        const d = new Date(v.created_at);
        const dateLibelle = d.toLocaleDateString('fr-FR', { weekday: 'long', day: '2-digit', month: 'long', year: 'numeric' });
        const heure = d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });

        list.push({
          id: `v-${v.id}`,
          rawId: v.id,
          dateIso: d.toISOString().split('T')[0],
          dateLibelle: dateLibelle.charAt(0).toUpperCase() + dateLibelle.slice(1),
          heure,
          utilisateur: v.vendeur?.nom ?? 'Caissier',
          action: 'Vente effectuée',
          detail: `Mode : ${v.mode_paiement === 'credit' ? 'À crédit' : (v.mode_paiement === 'momo' ? 'Mobile Money' : 'Espèces')}`,
          montant: formatMontant(v.total, devise),
          typeTag: 'vente',
          icon: 'cart-outline',
          badgeColor: '#10B981',
          created_at: v.created_at,
        });
      });

      // Dépenses
      (depensesRes.data ?? []).forEach((d: any) => {
        const dateObj = new Date(d.created_at);
        const dateLibelle = dateObj.toLocaleDateString('fr-FR', { weekday: 'long', day: '2-digit', month: 'long', year: 'numeric' });
        const heure = dateObj.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });

        list.push({
          id: `d-${d.id}`,
          rawId: d.id,
          dateIso: dateObj.toISOString().split('T')[0],
          dateLibelle: dateLibelle.charAt(0).toUpperCase() + dateLibelle.slice(1),
          heure,
          utilisateur: d.auteur?.nom ?? 'Utilisateur',
          action: `Dépense (${d.categorie})`,
          detail: d.description || 'Dépense de fonctionnement',
          montant: `-${formatMontant(d.montant, devise)}`,
          preuve_url: d.preuve_url,
          typeTag: 'depense',
          icon: 'arrow-up-circle-outline',
          badgeColor: '#EF4444',
          created_at: d.created_at,
        });
      });

      // Règlements
      (paiementsRes.data ?? []).forEach((p: any) => {
        const dateObj = new Date(p.created_at);
        const dateLibelle = dateObj.toLocaleDateString('fr-FR', { weekday: 'long', day: '2-digit', month: 'long', year: 'numeric' });
        const heure = dateObj.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
        const isDette = p.reliquat?.type === 'dette_client';
        const client = p.reliquat?.client_nom ?? 'Client';

        list.push({
          id: `p-${p.id}`,
          rawId: p.id,
          dateIso: dateObj.toISOString().split('T')[0],
          dateLibelle: dateLibelle.charAt(0).toUpperCase() + dateLibelle.slice(1),
          heure,
          utilisateur: p.auteur?.nom ?? 'Utilisateur',
          action: isDette ? 'Règlement Dette Client' : 'Monnaie Rendue au Client',
          detail: isDette ? `Acompte reçu de ${client}` : `Monnaie restituée à ${client}`,
          montant: isDette ? `+${formatMontant(p.montant, devise)}` : `-${formatMontant(p.montant, devise)}`,
          typeTag: isDette ? 'dette' : 'monnaie',
          icon: isDette ? 'card-outline' : 'repeat-outline',
          badgeColor: isDette ? '#059669' : '#D97706',
          created_at: p.created_at,
        });
      });

      // Mouvements stock
      (mouvementsRes.data ?? []).forEach((m: any) => {
        const dateObj = new Date(m.created_at);
        const dateLibelle = dateObj.toLocaleDateString('fr-FR', { weekday: 'long', day: '2-digit', month: 'long', year: 'numeric' });
        const heure = dateObj.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
        const pNom = m.produit?.nom ?? 'Produit';
        const qtyStr = m.quantite > 0 ? `+${m.quantite}` : `${m.quantite}`;

        let action = m.type === 'entree' ? 'Réapprovisionnement' : 'Ajustement stock';
        let detail = `${pNom} (${qtyStr})`;
        let icon = 'cube-outline';
        let badgeColor = '#3B82F6';

        if (m.type === 'vente' || (m.motif && (m.motif.startsWith('Vente #') || m.motif.toLowerCase().includes('vente')))) {
          action = 'Sortie stock (Vente)';
          detail = `${pNom} (${qtyStr}) · Vente en caisse`;
          icon = 'arrow-down-circle-outline';
          badgeColor = '#64748B';
        } else if (m.motif) {
          detail += ` · ${m.motif}`;
        }

        list.push({
          id: `m-${m.id}`,
          rawId: m.id,
          dateIso: dateObj.toISOString().split('T')[0],
          dateLibelle: dateLibelle.charAt(0).toUpperCase() + dateLibelle.slice(1),
          heure,
          utilisateur: m.auteur?.nom ?? 'Utilisateur',
          action,
          detail,
          typeTag: 'stock',
          icon,
          badgeColor,
          created_at: m.created_at,
        });
      });

      list.sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
      setAllItems(list);
    } catch (err) {
      console.log('Erreur chargement journal complet', err);
    }
  }, [boutiqueIds, getDateDebutFilter, devise]);

  useEffect(() => {
    loadJournal().finally(() => setLoading(false));
  }, [loadJournal, ventesRefreshSignal, depensesRefreshSignal, reliquatsRefreshSignal, stockRefreshSignal]);

  const onRefresh = async () => {
    setRefreshing(true);
    await loadJournal();
    setRefreshing(false);
  };

  // Filtrage selon filtreType et search text
  const itemsFiltres = useMemo(() => {
    return allItems.filter(item => {
      // Type filter
      if (filtreType === 'vente' && item.typeTag !== 'vente') return false;
      if (filtreType === 'depense' && item.typeTag !== 'depense') return false;
      if (filtreType === 'reliquat' && item.typeTag !== 'dette' && item.typeTag !== 'monnaie') return false;
      if (filtreType === 'stock' && item.typeTag !== 'stock') return false;

      // Text search
      if (search.trim()) {
        const q = search.toLowerCase();
        const matchUtilisateur = item.utilisateur.toLowerCase().includes(q);
        const matchAction = item.action.toLowerCase().includes(q);
        const matchDetail = item.detail.toLowerCase().includes(q);
        const matchMontant = item.montant?.toLowerCase().includes(q) ?? false;
        if (!matchUtilisateur && !matchAction && !matchDetail && !matchMontant) return false;
      }

      return true;
    });
  }, [allItems, filtreType, search]);

  // Groupement par Jour
  const sectionsGrouped = useMemo<SectionJournal[]>(() => {
    const map: Record<string, JournalItemFull[]> = {};
    itemsFiltres.forEach(item => {
      if (!map[item.dateLibelle]) {
        map[item.dateLibelle] = [];
      }
      map[item.dateLibelle].push(item);
    });

    return Object.keys(map).map(dateLib => ({
      title: dateLib,
      count: map[dateLib].length,
      data: map[dateLib],
    }));
  }, [itemsFiltres]);

  const periodeLabels: Record<FiltrePeriode, string> = {
    aujourd_hui: "Aujourd'hui",
    hier: 'Hier',
    '7_jours': '7 Derniers Jours',
    mois: 'Ce Mois',
    '30_jours': '30 Derniers Jours',
    tout: 'Tout l\'historique',
  };

  return (
    <SafeAreaView style={styles.container}>
      {/* Header */}
      <View style={[styles.navBar, { paddingTop: Platform.OS === 'ios' ? 8 : (insets.top > 0 ? insets.top + 4 : 12) }]}>
        <TouchableOpacity style={styles.closeBtn} onPress={() => router.back()}>
          <Ionicons name="arrow-back" size={22} color={Colors.ink} />
        </TouchableOpacity>
        <View style={{ flex: 1, alignItems: 'center' }}>
          <Text style={styles.navTitle} numberOfLines={1}>Journal d'Activité</Text>
          <Text style={styles.navSubTitle} numberOfLines={1}>{boutique?.nom ?? 'Boutique'}</Text>
        </View>
        <TouchableOpacity style={styles.closeBtn} onPress={() => setModalFilterVisible(true)}>
          <Ionicons name="options-outline" size={20} color={Colors.ink} />
        </TouchableOpacity>
      </View>

      {/* Search & Filtres rapides */}
      <View style={styles.filterSection}>
        {/* Search Bar */}
        <View style={styles.searchBarContainer}>
          <Ionicons name="search-outline" size={18} color="#64748B" />
          <TextInput
            style={styles.searchInput}
            placeholder="Rechercher caissier, produit, action..."
            placeholderTextColor="#94A3B8"
            value={search}
            onChangeText={setSearch}
          />
          {search.length > 0 && (
            <TouchableOpacity onPress={() => setSearch('')}>
              <Ionicons name="close-circle" size={18} color="#94A3B8" />
            </TouchableOpacity>
          )}
        </View>

        {/* Pilules de types d'événements */}
        <View style={styles.typePillsRow}>
          {[
            { key: 'tous', label: 'Tous' },
            { key: 'vente', label: '🛒 Ventes' },
            { key: 'depense', label: '💸 Dépenses' },
            { key: 'reliquat', label: '💳 Règlements' },
            { key: 'stock', label: '📦 Stock' },
          ].map(t => (
            <TouchableOpacity
              key={t.key}
              style={[styles.typePill, filtreType === t.key && styles.typePillActive]}
              onPress={() => setFiltreType(t.key as FiltreType)}
            >
              <Text style={[styles.typePillText, filtreType === t.key && styles.typePillTextActive]}>
                {t.label}
              </Text>
            </TouchableOpacity>
          ))}
        </View>

        {/* Active Period Banner */}
        <TouchableOpacity style={styles.periodBanner} onPress={() => setModalFilterVisible(true)}>
          <Ionicons name="calendar-outline" size={15} color="#0F172A" />
          <Text style={styles.periodBannerText}>
            Période : <Text style={{ fontFamily: 'Inter_700Bold' }}>{periodeLabels[filtrePeriode]}</Text> ({itemsFiltres.length} évènements)
          </Text>
          <Ionicons name="chevron-down" size={14} color="#64748B" />
        </TouchableOpacity>
      </View>

      {/* Main Content */}
      {loading ? (
        <View style={styles.loadingBox}>
          <ActivityIndicator size="large" color="#0F172A" />
          <Text style={{ fontFamily: 'Inter_500Medium', color: '#64748B', marginTop: 10 }}>Chargement du journal...</Text>
        </View>
      ) : (
        <SectionList
          sections={sectionsGrouped}
          keyExtractor={item => item.id}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} colors={['#0F172A']} />}
          contentContainerStyle={{ paddingHorizontal: Spacing.marginPage, paddingBottom: 60 }}
          stickySectionHeadersEnabled={false}
          initialNumToRender={15}
          maxToRenderPerBatch={15}
          windowSize={10}
          removeClippedSubviews={Platform.OS !== 'web'}
          renderSectionHeader={({ section: { title, count } }) => (
            <View style={styles.sectionHeader}>
              <Text style={styles.sectionHeaderTitle}>{title}</Text>
              <View style={styles.sectionHeaderBadge}>
                <Text style={styles.sectionHeaderBadgeText}>{count} action{count > 1 ? 's' : ''}</Text>
              </View>
            </View>
          )}
          renderItem={({ item }) => (
            <TouchableOpacity
              style={styles.journalCardItem}
              onPress={() => {
                if (item.typeTag === 'vente' && item.rawId) {
                  router.push(`/ticket/${item.rawId}`);
                } else {
                  setSelectedItem(item);
                }
              }}
              activeOpacity={0.7}
            >
              <View style={[styles.journalIconBg, { backgroundColor: `${item.badgeColor}15` }]}>
                <Ionicons name={item.icon as any} size={18} color={item.badgeColor} />
              </View>
              <View style={{ flex: 1, gap: 2 }}>
                {/* Ligne 1 : Action + Montant */}
                <View style={{ flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: 8 }}>
                  <Text style={[styles.journalActionTitle, { flex: 1 }]}>{item.action}</Text>
                  {item.montant && (
                    <Text style={[styles.journalMontantVal, { color: item.badgeColor }]}>
                      {item.montant}
                    </Text>
                  )}
                </View>

                {/* Ligne 2 : Auteur + Heure */}
                <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 1 }}>
                  <Text style={styles.journalUserText}>
                    Par : <Text style={{ fontFamily: 'Inter_600SemiBold', color: '#0F172A' }}>{item.utilisateur}</Text>
                  </Text>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                    <Text style={styles.journalHeure}>{item.heure}</Text>
                    <Ionicons name="chevron-forward" size={14} color="#CBD5E1" />
                  </View>
                </View>

                {/* Ligne 3 : Détail */}
                <Text style={styles.journalDetailText}>{item.detail}</Text>
              </View>
            </TouchableOpacity>
          )}
          ListEmptyComponent={
            <View style={styles.emptyContainer}>
              <Ionicons name="newspaper-outline" size={48} color="#94A3B8" />
              <Text style={styles.emptyTitle}>Aucune activité enregistrée</Text>
              <Text style={styles.emptySub}>Aucun évènement ne correspond à vos filtres actuels.</Text>
            </View>
          }
        />
      )}

      {/* Modal Sélecteur de Période */}
      <Modal visible={modalFilterVisible} transparent animationType="slide">
        <View style={styles.modalOverlay}>
          <View style={styles.modalSheet}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Filtrer par période</Text>
              <TouchableOpacity onPress={() => setModalFilterVisible(false)}>
                <Ionicons name="close" size={22} color="#0F172A" />
              </TouchableOpacity>
            </View>

            <View style={{ gap: 8, marginVertical: 10 }}>
              {([
                { key: 'aujourd_hui', title: "📅 Aujourd'hui", sub: 'Évènements de la journée en cours' },
                { key: 'hier', title: '⏮️ Hier', sub: 'Évènements de la journée précédente' },
                { key: '7_jours', title: '📊 7 Derniers Jours', sub: 'Activité récente des 7 derniers jours' },
                { key: 'mois', title: '🗓️ Ce Mois', sub: 'Activité comptable du mois en cours' },
                { key: '30_jours', title: '📈 30 Derniers Jours', sub: 'Aperçu sur 1 mois glissant' },
                { key: 'tout', title: '🌐 Tout l\'historique', sub: 'Consulter tous les enregistrements' },
              ] as { key: FiltrePeriode; title: string; sub: string }[]).map(opt => (
                <TouchableOpacity
                  key={opt.key}
                  style={[styles.filterOptionRow, filtrePeriode === opt.key && styles.filterOptionActive]}
                  onPress={() => {
                    setFiltrePeriode(opt.key);
                    setModalFilterVisible(false);
                  }}
                >
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.filterOptionTitle, filtrePeriode === opt.key && { color: '#0F172A', fontFamily: 'Inter_700Bold' }]}>
                      {opt.title}
                    </Text>
                    <Text style={styles.filterOptionSub}>{opt.sub}</Text>
                  </View>
                  {filtrePeriode === opt.key && <Ionicons name="checkmark-circle" size={20} color="#0F172A" />}
                </TouchableOpacity>
              ))}
            </View>
          </View>
        </View>
      </Modal>

      {/* Modal Détails d'une action */}
      <Modal visible={!!selectedItem} transparent animationType="fade" onRequestClose={() => setSelectedItem(null)}>
        <View style={styles.modalOverlay}>
          <View style={styles.modalSheet}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Détails de l'Activité</Text>
              <TouchableOpacity onPress={() => setSelectedItem(null)}>
                <Ionicons name="close" size={22} color="#0F172A" />
              </TouchableOpacity>
            </View>

            {selectedItem && (
              <View style={{ gap: 12, marginVertical: 10 }}>
                <View style={{ backgroundColor: '#F8FAFC', borderRadius: Radius.lg, padding: 14, gap: 8, borderWidth: 1, borderColor: '#E2E8F0' }}>
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                    <Text style={{ fontFamily: 'Inter_500Medium', fontSize: 12, color: '#64748B' }}>Date & Heure</Text>
                    <Text style={{ fontFamily: 'Inter_700Bold', fontSize: 12, color: '#0F172A' }}>{selectedItem.dateLibelle} à {selectedItem.heure}</Text>
                  </View>
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                    <Text style={{ fontFamily: 'Inter_500Medium', fontSize: 12, color: '#64748B' }}>Opérateur / Auteur</Text>
                    <Text style={{ fontFamily: 'Inter_700Bold', fontSize: 12, color: '#0F172A' }}>{selectedItem.utilisateur}</Text>
                  </View>
                  {selectedItem.montant && (
                    <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                      <Text style={{ fontFamily: 'Inter_500Medium', fontSize: 12, color: '#64748B' }}>Montant</Text>
                      <Text style={{ fontFamily: 'SpaceGrotesk_700Bold', fontSize: 14, color: selectedItem.badgeColor }}>{selectedItem.montant}</Text>
                    </View>
                  )}
                  <View style={{ borderTopWidth: 1, borderTopColor: '#E2E8F0', paddingTop: 8, marginTop: 4 }}>
                    <Text style={{ fontFamily: 'Inter_500Medium', fontSize: 11, color: '#64748B' }}>Détails de l'action :</Text>
                    <Text style={{ fontFamily: 'Inter_600SemiBold', fontSize: 13, color: '#0F172A', marginTop: 2 }}>{selectedItem.detail}</Text>
                  </View>

                  {/* Preuve / Reçu si présent */}
                  {selectedItem.preuve_url && (
                    <View style={{ borderTopWidth: 1, borderTopColor: '#E2E8F0', paddingTop: 8, marginTop: 4 }}>
                      <Text style={{ fontFamily: 'Inter_500Medium', fontSize: 11, color: '#64748B', marginBottom: 6 }}>Justificatif / Reçu joint :</Text>
                      {selectedItem.preuve_url.startsWith('data:image') || selectedItem.preuve_url.includes('.jpg') || selectedItem.preuve_url.includes('.png') || selectedItem.preuve_url.includes('.jpeg') ? (
                        <TouchableOpacity onPress={() => openPreuveDocument(selectedItem.preuve_url!, 'Preuve_Justificatif.jpg')}>
                          <Image
                            source={{ uri: selectedItem.preuve_url }}
                            style={{ width: '100%', height: 200, borderRadius: Radius.md, backgroundColor: '#000' }}
                            resizeMode="contain"
                          />
                        </TouchableOpacity>
                      ) : (
                        <TouchableOpacity
                          style={{ padding: 14, alignItems: 'center', backgroundColor: '#F1F5F9', borderRadius: Radius.md, gap: 6, borderWidth: 1, borderColor: '#CBD5E1' }}
                          onPress={() => openPreuveDocument(selectedItem.preuve_url!, 'Document_Justificatif.pdf')}
                        >
                          <Ionicons name="document-text-outline" size={32} color="#2563EB" />
                          <Text style={{ fontFamily: 'Inter_700Bold', fontSize: 12, color: '#0F172A' }}>Document PDF / Fichier Joint</Text>
                          <Text style={{ fontFamily: 'Inter_600SemiBold', fontSize: 11, color: '#2563EB' }}>📄 Cliquer pour ouvrir / lire le PDF</Text>
                        </TouchableOpacity>
                      )}
                    </View>
                  )}
                </View>

                {/* Bouton de redirection */}
                <TouchableOpacity
                  style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, backgroundColor: '#0F172A', borderRadius: Radius.lg, paddingVertical: 12 }}
                  onPress={() => {
                    const item = selectedItem;
                    setSelectedItem(null);
                    if (item.typeTag === 'vente' && item.rawId) {
                      router.push(`/ticket/${item.rawId}`);
                    } else if (item.typeTag === 'depense') {
                      router.push('/depenses');
                    } else if (item.typeTag === 'dette' || item.typeTag === 'monnaie') {
                      router.push('/reliquats');
                    } else if (item.typeTag === 'stock') {
                      router.push('/(tabs)/stock');
                    }
                  }}
                >
                  <Ionicons name="open-outline" size={16} color="#FFF" />
                  <Text style={{ fontFamily: 'Inter_700Bold', fontSize: 13, color: '#FFF' }}>
                    {selectedItem.typeTag === 'vente' ? 'Consulter le reçu du ticket' : (selectedItem.typeTag === 'depense' ? 'Ouvrir les Dépenses' : (selectedItem.typeTag === 'stock' ? 'Ouvrir la Gestion Stock' : 'Ouvrir les Reliquats'))}
                  </Text>
                </TouchableOpacity>
              </View>
            )}
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F8F7F4' },
  navBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: Spacing.marginPage, paddingBottom: 10, borderBottomWidth: 1, borderBottomColor: '#E2E8F0', backgroundColor: '#F8F7F4' },
  closeBtn: { width: 36, height: 36, borderRadius: 18, backgroundColor: '#FFF', alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: '#E2E8F0' },
  navTitle: { fontFamily: 'SpaceGrotesk_700Bold', fontSize: 17, color: '#0F172A' },
  navSubTitle: { fontFamily: 'IBMPlexMono_600SemiBold', fontSize: 11, color: '#64748B' },

  filterSection: { paddingHorizontal: Spacing.marginPage, paddingTop: 10, gap: 10 },
  searchBarContainer: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: '#FFF', borderRadius: Radius.lg, paddingHorizontal: 12, height: 42, borderWidth: 1, borderColor: '#E2E8F0' },
  searchInput: { flex: 1, fontFamily: 'Inter_400Regular', fontSize: 13, color: '#0F172A' },

  typePillsRow: { flexDirection: 'row', gap: 6, flexWrap: 'wrap' },
  typePill: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: Radius.full, backgroundColor: '#FFF', borderWidth: 1, borderColor: '#E2E8F0' },
  typePillActive: { backgroundColor: '#0F172A', borderColor: '#0F172A' },
  typePillText: { fontFamily: 'Inter_600SemiBold', fontSize: 11, color: '#64748B' },
  typePillTextActive: { color: '#FFF' },

  periodBanner: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: '#FFF', borderRadius: Radius.md, paddingHorizontal: 12, paddingVertical: 8, borderWidth: 1, borderColor: '#E2E8F0' },
  periodBannerText: { flex: 1, fontFamily: 'Inter_400Regular', fontSize: 12, color: '#475569' },

  loadingBox: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 20 },

  sectionHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 18, marginBottom: 8 },
  sectionHeaderTitle: { fontFamily: 'Inter_700Bold', fontSize: 14, color: '#0F172A' },
  sectionHeaderBadge: { backgroundColor: '#E2E8F0', paddingHorizontal: 8, paddingVertical: 2, borderRadius: Radius.full },
  sectionHeaderBadgeText: { fontFamily: 'IBMPlexMono_600SemiBold', fontSize: 10, color: '#475569' },

  journalCardItem: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, backgroundColor: '#FFF', borderRadius: Radius.lg, padding: 12, marginBottom: 8, borderWidth: 1, borderColor: '#E2E8F0', shadowColor: '#0F172A', shadowOffset: { width: 0, height: 1 }, shadowOpacity: 0.03, shadowRadius: 3, elevation: 1 },
  journalIconBg: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center', marginTop: 2 },
  journalActionTitle: { fontFamily: 'Inter_700Bold', fontSize: 13, color: '#0F172A' },
  journalHeure: { fontFamily: 'IBMPlexMono_400Regular', fontSize: 11, color: '#94A3B8' },
  journalUserText: { fontFamily: 'Inter_400Regular', fontSize: 11, color: '#64748B', marginTop: 2 },
  journalDetailText: { fontFamily: 'Inter_400Regular', fontSize: 11, color: '#475569', marginTop: 2 },
  journalMontantVal: { fontFamily: 'IBMPlexMono_700Bold', fontSize: 12, marginTop: 2 },

  emptyContainer: { alignItems: 'center', justifyContent: 'center', paddingVertical: 50, gap: 8 },
  emptyTitle: { fontFamily: 'Inter_700Bold', fontSize: 16, color: '#0F172A' },
  emptySub: { fontFamily: 'Inter_400Regular', fontSize: 12, color: '#64748B', textAlign: 'center' },

  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'flex-end' },
  modalSheet: { backgroundColor: '#FFF', borderTopLeftRadius: Radius.xl, borderTopRightRadius: Radius.xl, padding: Spacing.marginPage, gap: 12 },
  modalHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  modalTitle: { fontFamily: 'SpaceGrotesk_700Bold', fontSize: 17, color: '#0F172A' },

  filterOptionRow: { flexDirection: 'row', alignItems: 'center', padding: 12, borderRadius: Radius.md, borderWidth: 1, borderColor: '#E2E8F0', backgroundColor: '#F8FAFC' },
  filterOptionActive: { borderColor: '#0F172A', backgroundColor: '#F1F5F9' },
  filterOptionTitle: { fontFamily: 'Inter_600SemiBold', fontSize: 13, color: '#475569' },
  filterOptionSub: { fontFamily: 'Inter_400Regular', fontSize: 11, color: '#64748B', marginTop: 2 },
});
