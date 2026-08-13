import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  View, Text, StyleSheet, ScrollView, TouchableOpacity,
  ActivityIndicator, SafeAreaView, Platform, Modal, RefreshControl
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { supabase } from '@/lib/supabase';
import { Colors, Spacing, Radius, formatMontant } from '@/lib/colors';
import { useAuth } from '@/src/context/AuthContext';
import { useRealtime } from '@/src/context/RealtimeContext';

export interface CaissierRankItem {
  vendeur_id: string;
  nom: string;
  nbVentes: number;
  total: number;
  panierMoyen: number;
  pctCa: number;
}

type FiltrePeriode = 'aujourd_hui' | 'hier' | '7_jours' | 'mois' | '30_jours' | 'tout';

export default function VendeursRankingScreen() {
  const insets = useSafeAreaInsets();
  const { profile, boutique, userBoutiques } = useAuth();
  const { ventesRefreshSignal } = useRealtime();

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [filtrePeriode, setFiltrePeriode] = useState<FiltrePeriode>('7_jours');
  const [modalFilterVisible, setModalFilterVisible] = useState(false);

  const [vendeursList, setVendeursList] = useState<CaissierRankItem[]>([]);
  const [totalCaGlobal, setTotalCaGlobal] = useState(0);
  const [totalVentesCount, setTotalVentesCount] = useState(0);

  const devise = boutique?.devise === 'XOF' ? 'FCFA' : (boutique?.devise ?? 'FCFA');
  const isProprietaireOrAdmin = profile?.role === 'proprietaire' || profile?.role === 'admin';

  const boutiqueIds = useMemo(() => {
    return isProprietaireOrAdmin ? userBoutiques.map(b => b.id) : (profile?.boutique_id ? [profile.boutique_id] : []);
  }, [isProprietaireOrAdmin, userBoutiques, profile?.boutique_id]);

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

  const loadRanking = useCallback(async () => {
    if (boutiqueIds.length === 0) return;
    const dateDebut = getDateDebutFilter();

    try {
      const { data, error } = await supabase
        .from('ventes')
        .select('id, total, created_at, vendeur_id, vendeur:profils!ventes_vendeur_id_fkey(id, nom)')
        .in('boutique_id', boutiqueIds)
        .eq('annulee', false)
        .gte('created_at', dateDebut)
        .order('created_at', { ascending: false });

      if (error) throw error;

      const map: Record<string, { nom: string; nbVentes: number; total: number }> = {};
      let sumCa = 0;
      let countVentes = 0;

      (data ?? []).forEach((v: any) => {
        const vId = v.vendeur_id || 'inconnu';
        const vNom = v.vendeur?.nom || 'Caissier';
        const amount = Number(v.total || 0);

        if (!map[vId]) {
          map[vId] = { nom: vNom, nbVentes: 0, total: 0 };
        }
        map[vId].nbVentes += 1;
        map[vId].total += amount;

        sumCa += amount;
        countVentes += 1;
      });

      setTotalCaGlobal(sumCa);
      setTotalVentesCount(countVentes);

      const ranking: CaissierRankItem[] = Object.entries(map).map(([vId, val]) => ({
        vendeur_id: vId,
        nom: val.nom,
        nbVentes: val.nbVentes,
        total: val.total,
        panierMoyen: val.nbVentes > 0 ? Math.round(val.total / val.nbVentes) : 0,
        pctCa: sumCa > 0 ? Math.round((val.total / sumCa) * 100) : 0,
      }));

      ranking.sort((a, b) => b.total - a.total);
      setVendeursList(ranking);
    } catch (err) {
      console.error('Erreur chargement classement vendeurs', err);
    }
  }, [boutiqueIds, getDateDebutFilter]);

  useEffect(() => {
    loadRanking().finally(() => setLoading(false));
  }, [loadRanking, ventesRefreshSignal]);

  const onRefresh = async () => {
    setRefreshing(true);
    await loadRanking();
    setRefreshing(false);
  };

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
          <Text style={styles.navTitle} numberOfLines={1}>🏆 Classement Vendeurs</Text>
          <Text style={styles.navSubTitle} numberOfLines={1}>{boutique?.nom ?? 'Boutique'}</Text>
        </View>
        <TouchableOpacity style={styles.closeBtn} onPress={() => setModalFilterVisible(true)}>
          <Ionicons name="calendar-outline" size={20} color={Colors.ink} />
        </TouchableOpacity>
      </View>

      <ScrollView
        contentContainerStyle={{ paddingHorizontal: Spacing.marginPage, paddingBottom: 60, paddingTop: 14, gap: 14 }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} colors={['#0F172A']} />}
      >
        {/* Active Period Banner */}
        <TouchableOpacity style={styles.periodBanner} onPress={() => setModalFilterVisible(true)}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <Ionicons name="calendar" size={16} color="#0F172A" />
            <Text style={styles.periodBannerText}>
              Période : <Text style={{ fontFamily: 'Inter_700Bold' }}>{periodeLabels[filtrePeriode]}</Text>
            </Text>
          </View>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
            <Text style={{ fontFamily: 'Inter_600SemiBold', fontSize: 12, color: '#64748B' }}>Changer</Text>
            <Ionicons name="chevron-down" size={14} color="#64748B" />
          </View>
        </TouchableOpacity>

        {/* Global Stats Summary */}
        <View style={styles.summaryRow}>
          <View style={styles.summaryCard}>
            <Text style={styles.summaryLabel}>CA Total Équipe</Text>
            <Text style={styles.summaryValue}>{formatMontant(totalCaGlobal, devise)}</Text>
          </View>
          <View style={styles.summaryCard}>
            <Text style={styles.summaryLabel}>Total Ventes</Text>
            <Text style={styles.summaryValue}>{totalVentesCount} vente{totalVentesCount > 1 ? 's' : ''}</Text>
          </View>
        </View>

        {/* Loading Indicator */}
        {loading ? (
          <View style={styles.loadingBox}>
            <ActivityIndicator size="large" color="#0F172A" />
            <Text style={{ fontFamily: 'Inter_500Medium', color: '#64748B', marginTop: 10 }}>Calcul des performances vendeurs...</Text>
          </View>
        ) : vendeursList.length === 0 ? (
          <View style={styles.emptyCard}>
            <Ionicons name="trophy-outline" size={48} color="#94A3B8" />
            <Text style={styles.emptyTitle}>Aucune vente enregistrée</Text>
            <Text style={styles.emptySub}>Aucun vendeur n'a réalisé de vente sur la période sélectionnée ({periodeLabels[filtrePeriode]}).</Text>
          </View>
        ) : (
          <View style={{ gap: 12 }}>
            <Text style={styles.sectionHeaderTitle}>Performance Individuelle ({vendeursList.length} vendeur{vendeursList.length > 1 ? 's' : ''})</Text>

            {vendeursList.map((item, index) => {
              const rankBg = index === 0 ? '#FEF3C7' : (index === 1 ? '#F1F5F9' : (index === 2 ? '#FFEDD5' : '#FFFFFF'));
              const rankBorder = index === 0 ? '#FCD34D' : (index === 1 ? '#CBD5E1' : (index === 2 ? '#FDBA74' : '#E2E8F0'));
              const rankColor = index === 0 ? '#B45309' : (index === 1 ? '#475569' : (index === 2 ? '#C2410C' : '#64748B'));
              const medal = index === 0 ? '🥇 1er' : (index === 1 ? '🥈 2ème' : (index === 2 ? '🥉 3ème' : `#${index + 1}`));

              return (
                <View key={item.vendeur_id} style={[styles.rankCard, { borderColor: rankBorder }]}>
                  {/* Top Row: Medal + Name + Total CA */}
                  <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1 }}>
                      <View style={[styles.medalBadge, { backgroundColor: rankBg, borderColor: rankBorder }]}>
                        <Text style={[styles.medalBadgeText, { color: rankColor }]}>{medal}</Text>
                      </View>
                      <View style={{ flex: 1 }}>
                        <Text style={styles.vendeurName}>{item.nom}</Text>
                        <Text style={styles.vendeurSubText}>
                          {item.nbVentes} vente{item.nbVentes > 1 ? 's' : ''} réalisée{item.nbVentes > 1 ? 's' : ''}
                        </Text>
                      </View>
                    </View>
                    <Text style={styles.vendeurTotal}>{formatMontant(item.total, devise)}</Text>
                  </View>

                  {/* Progress Bar for CA Percentage */}
                  <View style={styles.progressTrack}>
                    <View style={[styles.progressFill, { width: `${item.pctCa}%`, backgroundColor: index === 0 ? '#F59E0B' : (index === 1 ? '#64748B' : (index === 2 ? '#EA580C' : '#0F172A')) }]} />
                  </View>

                  {/* Bottom Row: % CA Contribution & Panier Moyen */}
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 8 }}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                      <Ionicons name="pie-chart-outline" size={14} color="#059669" />
                      <Text style={{ fontFamily: 'Inter_600SemiBold', fontSize: 12, color: '#059669' }}>
                        {item.pctCa}% du CA Global
                      </Text>
                    </View>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                      <Text style={{ fontFamily: 'Inter_500Medium', fontSize: 12, color: '#64748B' }}>
                        Panier moyen : <Text style={{ fontFamily: 'Inter_700Bold', color: '#0F172A' }}>{formatMontant(item.panierMoyen, devise)}</Text>
                      </Text>
                    </View>
                  </View>
                </View>
              );
            })}
          </View>
        )}
      </ScrollView>

      {/* Modal Sélecteur de Période */}
      <Modal visible={modalFilterVisible} transparent animationType="slide" onRequestClose={() => setModalFilterVisible(false)}>
        <View style={styles.modalOverlay}>
          <View style={styles.modalSheet}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Filtrer la période du classement</Text>
              <TouchableOpacity onPress={() => setModalFilterVisible(false)}>
                <Ionicons name="close" size={22} color="#0F172A" />
              </TouchableOpacity>
            </View>

            <View style={{ gap: 8, marginVertical: 10 }}>
              {([
                { key: 'aujourd_hui', title: "📅 Aujourd'hui", sub: 'Performances de la journée en cours' },
                { key: 'hier', title: '⏮️ Hier', sub: 'Performances de la journée précédente' },
                { key: '7_jours', title: '📊 7 Derniers Jours', sub: 'Activité récente des 7 derniers jours' },
                { key: 'mois', title: '🗓️ Ce Mois', sub: 'Bilan comptable du mois en cours' },
                { key: '30_jours', title: '📈 30 Derniers Jours', sub: 'Aperçu sur 1 mois glissant' },
                { key: 'tout', title: '🌐 Tout l\'historique', sub: 'Classement cumulé depuis la création' },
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
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F8F7F4' },
  navBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: Spacing.marginPage, paddingBottom: 10, borderBottomWidth: 1, borderBottomColor: '#E2E8F0', backgroundColor: '#F8F7F4' },
  closeBtn: { width: 36, height: 36, borderRadius: 18, backgroundColor: '#FFF', alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: '#E2E8F0' },
  navTitle: { fontFamily: 'SpaceGrotesk_700Bold', fontSize: 17, color: '#0F172A' },
  navSubTitle: { fontFamily: 'Inter_500Medium', fontSize: 12, color: '#64748B' },

  periodBanner: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', backgroundColor: '#FFF', borderWidth: 1, borderColor: '#E2E8F0', borderRadius: Radius.lg, paddingHorizontal: 14, paddingVertical: 12 },
  periodBannerText: { fontFamily: 'Inter_500Medium', fontSize: 13, color: '#0F172A' },

  summaryRow: { flexDirection: 'row', gap: 10 },
  summaryCard: { flex: 1, backgroundColor: '#FFF', borderWidth: 1, borderColor: '#E2E8F0', borderRadius: Radius.lg, padding: 14, gap: 4 },
  summaryLabel: { fontFamily: 'Inter_500Medium', fontSize: 12, color: '#64748B' },
  summaryValue: { fontFamily: 'SpaceGrotesk_700Bold', fontSize: 17, color: '#0F172A' },

  loadingBox: { alignItems: 'center', justifyContent: 'center', paddingVertical: 40 },
  emptyCard: { backgroundColor: '#FFF', borderRadius: Radius.lg, padding: 30, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: '#E2E8F0', gap: 8 },
  emptyTitle: { fontFamily: 'Inter_700Bold', fontSize: 15, color: '#0F172A' },
  emptySub: { fontFamily: 'Inter_400Regular', fontSize: 12, color: '#64748B', textAlign: 'center' },

  sectionHeaderTitle: { fontFamily: 'SpaceGrotesk_700Bold', fontSize: 16, color: '#0F172A' },

  rankCard: { backgroundColor: '#FFF', borderRadius: Radius.lg, padding: 14, borderWidth: 1, shadowColor: '#000', shadowOffset: { width: 0, height: 1 }, shadowOpacity: 0.03, shadowRadius: 3, elevation: 1 },
  medalBadge: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: Radius.full, borderWidth: 1 },
  medalBadgeText: { fontFamily: 'Inter_700Bold', fontSize: 12 },
  vendeurName: { fontFamily: 'Inter_700Bold', fontSize: 15, color: '#0F172A' },
  vendeurSubText: { fontFamily: 'Inter_400Regular', fontSize: 12, color: '#64748B' },
  vendeurTotal: { fontFamily: 'IBMPlexMono_700Bold', fontSize: 16, color: '#0F172A' },

  progressTrack: { height: 6, backgroundColor: '#F1F5F9', borderRadius: 3, overflow: 'hidden' },
  progressFill: { height: '100%', borderRadius: 3 },

  modalOverlay: { flex: 1, backgroundColor: 'rgba(15, 23, 42, 0.6)', justifyContent: 'flex-end' },
  modalSheet: { backgroundColor: '#FFF', borderTopLeftRadius: Radius.xl, borderTopRightRadius: Radius.xl, padding: Spacing.marginPage, paddingBottom: 40 },
  modalHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14, borderBottomWidth: 1, borderBottomColor: '#E2E8F0', paddingBottom: 10 },
  modalTitle: { fontFamily: 'SpaceGrotesk_700Bold', fontSize: 16, color: '#0F172A' },

  filterOptionRow: { flexDirection: 'row', alignItems: 'center', padding: 12, borderRadius: Radius.md, borderWidth: 1, borderColor: '#E2E8F0', backgroundColor: '#F8FAFC' },
  filterOptionActive: { backgroundColor: '#F1F5F9', borderColor: '#0F172A' },
  filterOptionTitle: { fontFamily: 'Inter_600SemiBold', fontSize: 14, color: '#475569' },
  filterOptionSub: { fontFamily: 'Inter_400Regular', fontSize: 12, color: '#64748B', marginTop: 2 },
});
