import React, { useEffect, useState, useCallback, useMemo } from 'react';
import {
  View, Text, SectionList, TouchableOpacity, StyleSheet,
  SafeAreaView, Platform, ActivityIndicator, RefreshControl, Modal, Alert, TextInput,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { supabase } from '@/lib/supabase';
import { Colors, Spacing, Radius, formatMontant, formatTicketRef } from '@/lib/colors';
import { useAuth } from '@/src/context/AuthContext';
import { useRealtime } from '@/src/context/RealtimeContext';
import type { Vente } from '@/lib/database.types';
import ScannerView from '@/src/components/ScannerView';
import { useBarcodeScanner } from '@/src/hooks/useBarcodeScanner';
import { exportBilanToExcel } from '@/src/lib/excelExport';

interface VenteEnrichie extends Vente {
  vendeur?: { id: string; nom: string | null; role: string } | null;
}

interface Section { title: string; totalJour: number; data: VenteEnrichie[] }

type FiltreMode = 'tous' | 'especes' | 'momo';
type FiltrePeriode = 'tous' | 'aujourd_hui' | 'semaine' | 'mois';

function groupByDate(ventes: VenteEnrichie[]): Section[] {
  const map: Record<string, VenteEnrichie[]> = {};
  ventes.forEach(v => {
    const d = new Date(v.created_at).toLocaleDateString('fr-FR', { day: '2-digit', month: 'long', year: 'numeric' });
    if (!map[d]) map[d] = [];
    map[d].push(v);
  });
  return Object.entries(map).map(([title, data]) => ({
    title,
    totalJour: data.filter(v => !v.annulee).reduce((s, v) => s + v.total, 0),
    data,
  }));
}

function filterByPeriode(ventes: VenteEnrichie[], periode: FiltrePeriode): VenteEnrichie[] {
  if (periode === 'tous') return ventes;
  const now = new Date();
  const debut = periode === 'aujourd_hui'
    ? new Date(now.getFullYear(), now.getMonth(), now.getDate())
    : periode === 'semaine'
      ? new Date(Date.now() - 7 * 86400000)
      : new Date(now.getFullYear(), now.getMonth(), 1);
  return ventes.filter(v => new Date(v.created_at) >= debut);
}

export default function HistoriqueScreen() {
  const insets = useSafeAreaInsets();
  const { profile, boutique } = useAuth();
  const { ventesRefreshSignal } = useRealtime();
  const [ventes, setVentes] = useState<VenteEnrichie[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [scannerModal, setScannerModal] = useState(false);
  const [search, setSearch] = useState('');
  const [filtreMode, setFiltreMode] = useState<FiltreMode>('tous');
  const [filtrePeriode, setFiltrePeriode] = useState<FiltrePeriode>('tous');
  const [filtreCaissier, setFiltreCaissier] = useState<string>('tous');

  const devise = boutique?.devise === 'XOF' ? 'FCFA' : (boutique?.devise ?? 'FCFA');

  const handleScanQR = useCallback(async (code: string) => {
    setScannerModal(false);
    if (code.startsWith('BTQSEC:v1:')) {
      const parts = code.split(':');
      const ticketId = parts[2];
      if (ticketId && profile?.boutique_id) {
        const { data: v } = await supabase.from('ventes').select('boutique_id').eq('id', ticketId).single();
        if (v && v.boutique_id !== profile?.boutique_id && profile?.role !== 'admin') {
          Alert.alert('⛔ Reçu non valide', 'Ce reçu appartient à une autre boutique et ne peut pas être consulté.');
          return;
        }
        router.push(`/ticket/${ticketId}`);
      }
    }
  }, [profile?.boutique_id, profile?.role]);

  useBarcodeScanner(handleScanQR);

  const load = useCallback(async () => {
    if (!profile?.boutique_id) return;
    const { data } = await supabase
      .from('ventes')
      .select('*, vendeur:profils!ventes_vendeur_id_fkey(id, nom, role)')
      .eq('boutique_id', profile.boutique_id)
      .order('created_at', { ascending: false })
      .limit(500);
    setVentes((data as VenteEnrichie[]) ?? []);
  }, [profile?.boutique_id]);

  useEffect(() => {
    load().finally(() => setLoading(false));
  }, [load, ventesRefreshSignal]);
  const onRefresh = async () => { setRefreshing(true); await load(); setRefreshing(false); };

  // Liste unique des caissiers pour le filtre
  const caissiers = useMemo(() => {
    const seen = new Map<string, string>();
    ventes.forEach(v => {
      if (v.vendeur?.id && v.vendeur.nom) seen.set(v.vendeur.id, v.vendeur.nom);
    });
    return Array.from(seen.entries()).map(([id, nom]) => ({ id, nom }));
  }, [ventes]);

  // Filtrage combiné
  const filtered = useMemo(() => {
    let result = filterByPeriode(ventes, filtrePeriode);
    if (filtreMode !== 'tous') result = result.filter(v => v.mode_paiement === filtreMode);
    if (filtreCaissier !== 'tous') result = result.filter(v => v.vendeur?.id === filtreCaissier);
    if (search.trim()) {
      const q = search.toLowerCase();
      result = result.filter(v =>
        formatTicketRef(v.id, v.created_at).toLowerCase().includes(q) ||
        (v.vendeur?.nom ?? '').toLowerCase().includes(q)
      );
    }
    return result;
  }, [ventes, filtreMode, filtrePeriode, filtreCaissier, search]);

  const totalFiltre = filtered.filter(v => !v.annulee).reduce((s, v) => s + v.total, 0);
  const sections = groupByDate(filtered);

  return (
    <SafeAreaView style={styles.container}>
      {/* Header */}
      <View style={[styles.navBar, { paddingTop: Platform.OS === 'ios' ? 8 : (insets.top > 0 ? insets.top + 4 : 12) }]}>
        <TouchableOpacity style={styles.backBtn} onPress={() => router.back()}>
          <Ionicons name="arrow-back" size={20} color={Colors.ink} />
        </TouchableOpacity>
        <Text style={styles.navTitle}>Historique des Ventes</Text>
        <View style={{ flexDirection: 'row', gap: 6 }}>
          <TouchableOpacity
            style={styles.scanBtn}
            onPress={async () => {
              try {
                const totalVal = filtered.filter(v => !v.annulee).reduce((s, v) => s + v.total, 0);
                const countVal = filtered.filter(v => !v.annulee).length;

                // Groupement par jour pour l'export
                const mapJours: Record<string, number> = {};
                filtered.filter(v => !v.annulee).forEach(v => {
                  const j = new Date(v.created_at).toLocaleDateString('fr-FR');
                  mapJours[j] = (mapJours[j] || 0) + v.total;
                });
                const ventesParJour = Object.entries(mapJours).map(([jour, total]) => ({ jour, total }));

                await exportBilanToExcel({
                  boutiqueNom: boutique?.nom ?? 'Ma Boutique',
                  devise: boutique?.devise ?? 'XOF',
                  periodeLabel: filtrePeriode === 'aujourd_hui' ? "Aujourd'hui" : filtrePeriode === 'semaine' ? '7 Derniers Jours' : filtrePeriode === 'mois' ? 'Ce Mois' : 'Toutes les Périodes',
                  chiffreAffaires: totalVal,
                  beneficeNet: Math.round(totalVal * 0.25), // Estimation marge moyenne 25%
                  valeurStockCost: 0,
                  tauxMarge: 25,
                  nombreVentes: countVal,
                  ventesParJour,
                  topCategories: [{ categorie: 'Toutes catégories', total: totalVal }],
                  dateGeneration: new Date(),
                });
              } catch (err: any) {
                Alert.alert('Export Excel', err.message ?? "Impossible d'exporter le fichier Excel");
              }
            }}
          >
            <Ionicons name="document-text-outline" size={16} color={Colors.ink} />
          </TouchableOpacity>

          <TouchableOpacity style={styles.scanBtn} onPress={() => setScannerModal(true)}>
            <Ionicons name="qr-code-outline" size={16} color={Colors.ink} />
          </TouchableOpacity>
        </View>
      </View>

      {/* Recherche */}
      <View style={styles.searchRow}>
        <Ionicons name="search-outline" size={16} color={Colors.muted} style={{ marginLeft: 10 }} />
        <TextInput
          style={styles.searchInput}
          value={search}
          onChangeText={setSearch}
          placeholder="Rechercher une vente ou caissier..."
          placeholderTextColor={Colors.muted}
        />
        {search.length > 0 && (
          <TouchableOpacity onPress={() => setSearch('')} style={{ paddingHorizontal: 10 }}>
            <Ionicons name="close-circle" size={16} color={Colors.muted} />
          </TouchableOpacity>
        )}
      </View>

      {/* Filtres période */}
      <View style={styles.filtrePeriodeRow}>
        {([
          { key: 'tous', label: 'Tout' },
          { key: 'aujourd_hui', label: "Aujourd'hui" },
          { key: 'semaine', label: '7 jours' },
          { key: 'mois', label: 'Ce mois' },
        ] as { key: FiltrePeriode; label: string }[]).map(f => (
          <TouchableOpacity
            key={f.key}
            style={[styles.filtrePill, filtrePeriode === f.key && styles.filtrePillActive]}
            onPress={() => setFiltrePeriode(f.key)}
          >
            <Text style={[styles.filtrePillText, filtrePeriode === f.key && styles.filtrePillTextActive]}>{f.label}</Text>
          </TouchableOpacity>
        ))}
      </View>

      {/* Filtres mode paiement */}
      <View style={styles.filtreModeRow}>
        {([
          { key: 'tous', label: '💳 Tous', icon: null },
          { key: 'especes', label: '💵 Espèces', icon: null },
          { key: 'momo', label: '📱 MoMo', icon: null },
        ] as { key: FiltreMode; label: string; icon: null }[]).map(f => (
          <TouchableOpacity
            key={f.key}
            style={[styles.filtrePill, filtreMode === f.key && styles.filtrePillModeActive]}
            onPress={() => setFiltreMode(f.key)}
          >
            <Text style={[styles.filtrePillText, filtreMode === f.key && styles.filtrePillTextActive]}>{f.label}</Text>
          </TouchableOpacity>
        ))}

        {/* Filtre caissier (si plusieurs) */}
        {caissiers.length > 1 && (
          <TouchableOpacity
            style={[styles.filtrePill, filtreCaissier !== 'tous' && styles.filtrePillActive]}
            onPress={() => {
              const idx = caissiers.findIndex(c => c.id === filtreCaissier);
              const next = idx < caissiers.length - 1 ? caissiers[idx + 1].id : 'tous';
              setFiltreCaissier(next);
            }}
          >
            <Ionicons name="person-outline" size={12} color={filtreCaissier !== 'tous' ? '#0F172A' : Colors.muted} />
            <Text style={[styles.filtrePillText, filtreCaissier !== 'tous' && styles.filtrePillTextActive]}>
              {filtreCaissier === 'tous' ? 'Caissier' : (caissiers.find(c => c.id === filtreCaissier)?.nom ?? '—')}
            </Text>
          </TouchableOpacity>
        )}
      </View>

      {/* Résumé filtre */}
      {filtered.length < ventes.length && (
        <View style={styles.resumeFiltre}>
          <Text style={styles.resumeFiltreText}>{filtered.length} vente(s) · Total : {formatMontant(totalFiltre, devise)}</Text>
        </View>
      )}

      {loading ? (
        <ActivityIndicator size="large" color={Colors.marigold} style={{ marginTop: 60 }} />
      ) : (
        <SectionList
          sections={sections}
          keyExtractor={v => v.id}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={Colors.marigold} />}
          contentContainerStyle={styles.listContent}
          ListEmptyComponent={
            <View style={styles.empty}>
              <Ionicons name="time-outline" size={40} color={Colors.muted} />
              <Text style={styles.emptyText}>Aucune vente trouvée</Text>
            </View>
          }
          renderSectionHeader={({ section }) => (
            <View style={styles.sectionHeader}>
              <Text style={styles.sectionDate}>{section.title}</Text>
              <Text style={styles.sectionTotal}>{formatMontant(section.totalJour, devise)}</Text>
            </View>
          )}
          renderItem={({ item }) => {
            const ticketRef = formatTicketRef(item.id, item.created_at);
            const nomVendeur = item.vendeur?.nom || 'Caissier';
            return (
              <TouchableOpacity style={styles.venteRow} onPress={() => router.push(`/ticket/${item.id}`)}>
                <View style={styles.venteLeft}>
                  <View style={[styles.statutDot, { backgroundColor: item.annulee ? Colors.alert : Colors.marketGreen }]} />
                  <View style={{ flex: 1 }}>
                    <Text style={styles.venteRef}>{ticketRef}</Text>
                    <Text style={styles.venteMeta} numberOfLines={1}>
                      {new Date(item.created_at).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}
                      {' · '}<Text style={{ fontFamily: 'Inter_600SemiBold', color: Colors.ink }}>{nomVendeur}</Text>
                      {' · '}<Text style={{ color: item.mode_paiement === 'credit' ? (item.statut_credit === 'paye' ? '#059669' : '#D97706') : (item.mode_paiement === 'momo' ? '#1D4ED8' : Colors.inkSoft), fontFamily: item.mode_paiement === 'credit' ? 'Inter_700Bold' : 'Inter_400Regular' }}>
                        {item.mode_paiement === 'credit'
                          ? (item.statut_credit === 'paye' ? `Crédit Réglé (${item.mode_remboursement === 'momo' ? 'MoMo' : 'Espèces'})` : `Crédit (${item.client_nom ?? 'Dette'})`)
                          : (item.mode_paiement === 'momo' ? 'MoMo' : 'Espèces')}
                      </Text>
                    </Text>
                    {item.mode_paiement !== 'momo' && item.montant_recu != null && item.montant_recu > 0 && (
                      <Text style={{ fontFamily: 'IBMPlexMono_400Regular', fontSize: 11, color: Colors.muted, marginTop: 1 }} numberOfLines={1}>
                        Reçu : {formatMontant(item.montant_recu, devise)} · Rendu : <Text style={{ color: '#16A34A', fontFamily: 'IBMPlexMono_600SemiBold' }}>{formatMontant(item.monnaie_rendue ?? 0, devise)}</Text>
                      </Text>
                    )}
                  </View>
                </View>
                <View style={styles.venteRight}>
                  <Text style={[styles.venteTotal, item.annulee && styles.venteTotalAnnulee]}>{formatMontant(item.total, devise)}</Text>
                  {item.annulee && <Text style={styles.annuleeBadge}>Annulée</Text>}
                </View>
              </TouchableOpacity>
            );
          }}
        />
      )}

      <Modal visible={scannerModal} animationType="slide" statusBarTranslucent onRequestClose={() => setScannerModal(false)}>
        <ScannerView onScan={handleScanQR} onClose={() => setScannerModal(false)} />
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.paper },
  navBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: Spacing.marginPage, paddingTop: Platform.OS === 'android' ? Spacing.stackMd : 8, paddingBottom: 12, borderBottomWidth: 1, borderBottomColor: Colors.line, backgroundColor: Colors.surfaceContainerLowest },
  backBtn: { width: 36, height: 36, borderRadius: Radius.full, backgroundColor: Colors.surfaceContainerHigh, alignItems: 'center', justifyContent: 'center' },
  navTitle: { fontFamily: 'SpaceGrotesk_700Bold', fontSize: 16, color: Colors.ink },
  scanBtn: { width: 36, height: 36, borderRadius: Radius.full, backgroundColor: Colors.marigold, alignItems: 'center', justifyContent: 'center' },
  searchRow: { flexDirection: 'row', alignItems: 'center', margin: 12, backgroundColor: Colors.surface, borderRadius: Radius.md, borderWidth: 1, borderColor: Colors.line, height: 42 },
  searchInput: { flex: 1, fontFamily: 'Inter_400Regular', fontSize: 14, color: Colors.ink, paddingHorizontal: 8 },
  filtrePeriodeRow: { flexDirection: 'row', gap: 6, paddingHorizontal: 12, marginBottom: 6 },
  filtreModeRow: { flexDirection: 'row', gap: 6, paddingHorizontal: 12, marginBottom: 8, flexWrap: 'wrap' },
  filtrePill: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 10, paddingVertical: 5, borderRadius: Radius.full, backgroundColor: Colors.surfaceContainerLow, borderWidth: 1, borderColor: Colors.line },
  filtrePillActive: { backgroundColor: '#FEF3C7', borderColor: '#F59E0B' },
  filtrePillModeActive: { backgroundColor: '#DBEAFE', borderColor: '#3B82F6' },
  filtrePillText: { fontFamily: 'Inter_600SemiBold', fontSize: 11, color: Colors.inkSoft },
  filtrePillTextActive: { color: '#0F172A' },
  resumeFiltre: { paddingHorizontal: 12, paddingBottom: 6 },
  resumeFiltreText: { fontFamily: 'IBMPlexMono_600SemiBold', fontSize: 11, color: Colors.muted },
  listContent: { paddingBottom: 100 },
  sectionHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', backgroundColor: Colors.paper, paddingHorizontal: Spacing.marginPage, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: Colors.line },
  sectionDate: { fontFamily: 'IBMPlexMono_600SemiBold', fontSize: 12, letterSpacing: 0.5, color: Colors.muted, textTransform: 'uppercase' },
  sectionTotal: { fontFamily: 'IBMPlexMono_700Bold', fontSize: 14, color: Colors.ink },
  venteRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: Spacing.marginPage, paddingVertical: 14, borderBottomWidth: 1, borderBottomColor: Colors.line, backgroundColor: Colors.surfaceContainerLowest },
  venteLeft: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12, paddingRight: 8 },
  statutDot: { width: 8, height: 8, borderRadius: 4 },
  venteRef: { fontFamily: 'IBMPlexMono_700Bold', fontSize: 14, color: Colors.ink },
  venteMeta: { fontFamily: 'Inter_400Regular', fontSize: 12, color: Colors.muted, marginTop: 2 },
  venteRight: { alignItems: 'flex-end' },
  venteTotal: { fontFamily: 'IBMPlexMono_700Bold', fontSize: 15, color: Colors.ink },
  venteTotalAnnulee: { textDecorationLine: 'line-through', color: Colors.muted },
  annuleeBadge: { fontFamily: 'IBMPlexMono_600SemiBold', fontSize: 10, color: Colors.alert },
  empty: { alignItems: 'center', paddingVertical: 60, gap: 12 },
  emptyText: { fontFamily: 'Inter_400Regular', fontSize: 14, color: Colors.muted },
});
