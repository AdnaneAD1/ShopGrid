import React, { useEffect, useState, useCallback } from 'react';
import {
  View, Text, TextInput, TouchableOpacity, FlatList, ScrollView,
  StyleSheet, SafeAreaView, Platform, ActivityIndicator, RefreshControl, Alert,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { supabase } from '@/lib/supabase';
import { Colors, Spacing, Radius, formatMontant } from '@/lib/colors';
import { formatQuantiteAvecUnite, formatStockCombine, formatNomProduit } from '@/lib/config';
import { useAuth } from '@/src/context/AuthContext';
import { useRealtime } from '@/src/context/RealtimeContext';
import type { Produit } from '@/lib/database.types';

type StatutStock = 'tous' | 'ok' | 'faible' | 'rupture' | 'archives';

function getStatutStock(p: Produit): 'ok' | 'faible' | 'rupture' {
  if (p.stock <= 0) return 'rupture';
  if (p.stock <= p.seuil_alerte) return 'faible';
  return 'ok';
}

export default function StockScreen() {
  const insets = useSafeAreaInsets();
  const { profile, boutique } = useAuth();
  const { stockRefreshSignal } = useRealtime();
  const [produits, setProduits] = useState<Produit[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [search, setSearch] = useState('');
  const [filtre, setFiltre] = useState<StatutStock>('tous');
  const [selectedCat, setSelectedCat] = useState<string>('tous');

  const devise = boutique?.devise === 'XOF' ? 'FCFA' : (boutique?.devise ?? 'FCFA');
  const canManageStock = profile?.role === 'admin' || profile?.role === 'proprietaire' || profile?.role === 'gerant';

  const loadProduits = useCallback(async () => {
    if (!profile?.boutique_id) return;
    let query = supabase.from('produits').select('*').eq('boutique_id', profile.boutique_id);
    if (filtre === 'archives') {
      query = query.eq('actif', false);
    } else {
      query = query.or('actif.eq.true,actif.is.null');
    }
    const { data } = await query.order('nom');
    setProduits(data ?? []);
  }, [profile?.boutique_id, filtre]);

  useEffect(() => {
    loadProduits().finally(() => setLoading(false));
  }, [loadProduits, stockRefreshSignal]);

  const handleRestaurer = async (p: Produit) => {
    Alert.alert(
      '↺ Restaurer ce produit',
      `Souhaitez-vous réactiver "${p.nom}" et le rajouter à votre catalogue actif ?`,
      [
        { text: 'Annuler', style: 'cancel' },
        {
          text: 'Restaurer',
          onPress: async () => {
            const { error } = await supabase.from('produits').update({ actif: true }).eq('id', p.id);
            if (error) {
              Alert.alert('Erreur', error.message);
            } else {
              Alert.alert('Succès', `Le produit "${p.nom}" a été restauré dans votre catalogue actif.`);
              await loadProduits();
            }
          }
        }
      ]
    );
  };

  const onRefresh = async () => {
    setRefreshing(true);
    await loadProduits();
    setRefreshing(false);
  };

  const categories = Array.from(new Set(produits.map(p => p.categorie).filter(Boolean))) as string[];

  const filtered = produits.filter(p => {
    const matchSearch = !search || p.nom.toLowerCase().includes(search.toLowerCase()) || (p.code_barre ?? '').includes(search) || (p.code_interne ?? '').includes(search);
    const matchFiltre = filtre === 'tous' || getStatutStock(p) === filtre;
    const matchCat = selectedCat === 'tous' || p.categorie === selectedCat;
    return matchSearch && matchFiltre && matchCat;
  });

  const StatutBadge = ({ statut }: { statut: ReturnType<typeof getStatutStock> }) => {
    const configs = {
      ok: { bg: 'rgba(47,125,92,0.12)', text: Colors.marketGreen, label: 'En stock' },
      faible: { bg: 'rgba(232,163,61,0.15)', text: '#A66E00', label: 'Stock faible' },
      rupture: { bg: Colors.errorContainer, text: Colors.alert, label: 'Rupture' },
    };
    const c = configs[statut];
    return (
      <View style={{ backgroundColor: c.bg, borderRadius: Radius.full, paddingHorizontal: 10, paddingVertical: 3 }}>
        <Text style={{ fontFamily: 'IBMPlexMono_600SemiBold', fontSize: 10, color: c.text }}>{c.label}</Text>
      </View>
    );
  };

  return (
    <SafeAreaView style={styles.container}>
      {/* Header */}
      <View style={[styles.header, { paddingTop: Platform.OS === 'ios' ? 8 : (insets.top > 0 ? insets.top + 4 : 12) }]}>
        <Text style={styles.title}>Stock & Catalogue</Text>
        {canManageStock && (
          <TouchableOpacity style={styles.addBtn} onPress={() => router.push('/produit/nouveau')}>
            <Ionicons name="add" size={22} color={Colors.surfaceContainerLowest} />
          </TouchableOpacity>
        )}
      </View>

      {/* Recherche */}
      <View style={styles.searchRow}>
        <Ionicons name="search-outline" size={18} color={Colors.muted} style={{ marginRight: 8 }} />
        <TextInput
          style={styles.searchInput}
          value={search}
          onChangeText={setSearch}
          placeholder="Rechercher un produit..."
          placeholderTextColor={Colors.muted}
        />
      </View>

      {/* Filtres statut */}
      <View style={styles.filtreRow}>
        {(['tous', 'ok', 'faible', 'rupture', 'archives'] as const).map(f => {
          const labels = { tous: 'Tous', ok: '✓ En stock', faible: '⚠ Faible', rupture: '⊘ Rupture', archives: '📦 Archivés' };
          const active = filtre === f;
          return (
            <TouchableOpacity
              key={f}
              style={[styles.filtrePill, active && styles.filtrePillActive]}
              onPress={() => setFiltre(f as any)}
            >
              <Text style={[styles.filtrePillText, active && styles.filtrePillTextActive]}>{labels[f]}</Text>
            </TouchableOpacity>
          );
        })}
      </View>

      {/* Filtres par Catégorie */}
      {categories.length > 0 && (
        <View style={{ marginBottom: 6 }}>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: Spacing.marginPage, gap: 6 }}>
            <TouchableOpacity
              style={[styles.catPill, selectedCat === 'tous' && styles.catPillActive]}
              onPress={() => setSelectedCat('tous')}
            >
              <Text style={[styles.catPillText, selectedCat === 'tous' && styles.catPillTextActive]}>
                Toutes catégories
              </Text>
            </TouchableOpacity>

            {categories.map(c => {
              const active = selectedCat === c;
              const count = produits.filter(p => p.categorie === c).length;
              return (
                <TouchableOpacity
                  key={c}
                  style={[styles.catPill, active && styles.catPillActive]}
                  onPress={() => setSelectedCat(c)}
                >
                  <Text style={[styles.catPillText, active && styles.catPillTextActive]}>
                    {c} ({count})
                  </Text>
                </TouchableOpacity>
              );
            })}
          </ScrollView>
        </View>
      )}

      {/* Compteur */}
      <View style={styles.countRow}>
        <Text style={styles.countText}>{filtered.length} produit{filtered.length !== 1 ? 's' : ''}</Text>
        {canManageStock && (
          <TouchableOpacity onPress={() => router.push('/stock/entree')}>
            <Text style={styles.entreeLink}>+ Entrée de stock</Text>
          </TouchableOpacity>
        )}
      </View>

      {loading ? (
        <ActivityIndicator size="large" color={Colors.marigold} style={{ marginTop: 40 }} />
      ) : (
        <FlatList
          data={filtered}
          keyExtractor={p => p.id}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={Colors.marigold} />}
          contentContainerStyle={styles.listContent}
          ListEmptyComponent={
            <View style={styles.empty}>
              <Ionicons name="cube-outline" size={40} color={Colors.muted} />
              <Text style={styles.emptyText}>Aucun produit trouvé</Text>
              {canManageStock && (
                <TouchableOpacity style={styles.addFirstBtn} onPress={() => router.push('/produit/nouveau')}>
                  <Text style={styles.addFirstText}>Ajouter un produit</Text>
                </TouchableOpacity>
              )}
            </View>
          }
          renderItem={({ item }) => {
            const statut = getStatutStock(item);
            const prixAffiche = (item.vendu_au_detail === false && item.contenance && item.contenance > 1)
              ? (item.prix_carton ?? (item.prix * item.contenance))
              : item.prix;
            const labelPrix = (item.vendu_au_detail === false && item.contenance && item.contenance > 1)
              ? ` / carton (${item.contenance} ${item.unite}s)`
              : ` / ${item.unite}`;

            return (
              <TouchableOpacity style={styles.produitRow} onPress={() => router.push(`/produit/${item.id}`)}>
                {/* Ligne 1: Nom (Format) + Prix */}
                <View style={styles.produitRowHeader}>
                  <Text style={styles.produitNom} numberOfLines={1}>{formatNomProduit(item.nom, item.format_unite)}</Text>
                  <Text style={styles.produitPrix}>
                    {formatMontant(prixAffiche, devise)}<Text style={styles.produitPrixUnite}>{labelPrix}</Text>
                  </Text>
                </View>

                {/* Ligne 2: Code & Catégorie */}
                <Text style={styles.produitCode} numberOfLines={1}>
                  {item.code_barre ?? item.code_interne ?? '—'} · {item.categorie ?? 'Sans catégorie'}
                </Text>

                {/* Ligne 3: Stock & Badge / Bouton Restaurer */}
                <View style={styles.produitStockFooter}>
                  <Text style={[styles.produitStockText, statut !== 'ok' && { color: statut === 'rupture' ? Colors.alert : '#A66E00' }]}>
                    {formatStockCombine(item.stock, item.unite, item.contenance)}
                  </Text>
                  {filtre === 'archives' ? (
                    <TouchableOpacity
                      style={{ backgroundColor: Colors.primaryContainer, paddingHorizontal: 12, paddingVertical: 6, borderRadius: Radius.full }}
                      onPress={() => handleRestaurer(item)}
                    >
                      <Text style={{ fontFamily: 'Inter_700Bold', fontSize: 11, color: Colors.ink }}>↺ Restaurer</Text>
                    </TouchableOpacity>
                  ) : (
                    <StatutBadge statut={statut} />
                  )}
                </View>
              </TouchableOpacity>
            );
          }}
        />
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.paper },
  header: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
    paddingHorizontal: Spacing.marginPage,
    paddingTop: 8,
    paddingBottom: 10,
    backgroundColor: Colors.surface,
    borderBottomWidth: 1, borderBottomColor: Colors.line,
  },
  title: { fontFamily: 'SpaceGrotesk_700Bold', fontSize: 24, color: Colors.ink },
  addBtn: { width: 42, height: 42, borderRadius: Radius.full, backgroundColor: '#0F172A', alignItems: 'center', justifyContent: 'center', shadowColor: '#0F172A', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.2, shadowRadius: 6, elevation: 4 },
  searchRow: {
    flexDirection: 'row', alignItems: 'center',
    marginHorizontal: Spacing.marginPage, marginTop: 12, marginBottom: 12,
    backgroundColor: Colors.surface,
    borderWidth: 1, borderColor: Colors.line,
    borderRadius: Radius.lg, paddingHorizontal: 14, height: 48,
    shadowColor: '#0F172A', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.03, shadowRadius: 6, elevation: 2,
  },
  searchInput: { flex: 1, fontFamily: 'Inter_500Medium', fontSize: 14, color: Colors.ink },
  filtreRow: { flexDirection: 'row', gap: 8, paddingHorizontal: Spacing.marginPage, marginBottom: 14 },
  filtrePill: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: Radius.full, backgroundColor: Colors.surfaceContainerLow, borderWidth: 1, borderColor: Colors.line },
  filtrePillActive: { backgroundColor: Colors.ink, borderColor: Colors.ink },
  filtrePillText: { fontFamily: 'Inter_600SemiBold', fontSize: 12, color: Colors.inkSoft },
  filtrePillTextActive: { color: Colors.marigold, fontFamily: 'Inter_700Bold' },
  catPill: { paddingHorizontal: 12, paddingVertical: 5, borderRadius: Radius.full, backgroundColor: Colors.surfaceContainerLow, borderWidth: 1, borderColor: Colors.line },
  catPillActive: { backgroundColor: Colors.marigold, borderColor: Colors.marigold },
  catPillText: { fontFamily: 'Inter_600SemiBold', fontSize: 11, color: Colors.inkSoft },
  catPillTextActive: { color: '#FFF', fontFamily: 'Inter_700Bold' },
  countRow: { flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: Spacing.marginPage, marginBottom: 10, alignItems: 'center' },
  countText: { fontFamily: 'Inter_500Medium', fontSize: 13, color: Colors.muted },
  entreeLink: { fontFamily: 'Inter_700Bold', fontSize: 13, color: '#10B981', backgroundColor: '#D1FAE5', paddingHorizontal: 12, paddingVertical: 4, borderRadius: Radius.full },
  listContent: { paddingHorizontal: Spacing.marginPage, paddingBottom: 120 },
  produitRow: {
    paddingVertical: 12, paddingHorizontal: 16,
    backgroundColor: Colors.surface,
    borderRadius: Radius.lg,
    borderWidth: 1, borderColor: Colors.line,
    marginBottom: 8, gap: 6,
    shadowColor: '#0F172A', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.03, shadowRadius: 4, elevation: 1,
  },
  produitRowHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 12 },
  produitNom: { flex: 1, fontFamily: 'Inter_600SemiBold', fontSize: 15, color: Colors.ink },
  produitPrix: { fontFamily: 'IBMPlexMono_700Bold', fontSize: 14, color: Colors.ink },
  produitPrixUnite: { fontFamily: 'Inter_400Regular', fontSize: 11, color: Colors.muted },
  produitCode: { fontFamily: 'IBMPlexMono_400Regular', fontSize: 11, color: Colors.muted },
  produitStockFooter: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 4, paddingTop: 6, borderTopWidth: 1, borderTopColor: Colors.surfaceContainerLow },
  produitStockText: { flex: 1, fontFamily: 'IBMPlexMono_600SemiBold', fontSize: 12, color: '#10B981', marginRight: 8 },
  empty: { alignItems: 'center', paddingVertical: 60, gap: 12 },
  emptyText: { fontFamily: 'Inter_500Medium', fontSize: 14, color: Colors.muted },
  addFirstBtn: { backgroundColor: '#F59E0B', paddingHorizontal: 20, paddingVertical: 12, borderRadius: Radius.lg },
  addFirstText: { fontFamily: 'SpaceGrotesk_700Bold', fontSize: 14, color: '#0F172A' },
});
