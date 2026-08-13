import React, { useState, useEffect } from 'react';
import {
  View, Text, TextInput, TouchableOpacity, ScrollView,
  StyleSheet, Alert, ActivityIndicator, SafeAreaView, Platform, KeyboardAvoidingView,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { router, useLocalSearchParams } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { supabase } from '@/lib/supabase';
import { Colors, Spacing, Radius } from '@/lib/colors';
import { useAuth } from '@/src/context/AuthContext';
import { useRealtime } from '@/src/context/RealtimeContext';
import { MOTIFS_AJUSTEMENT } from '@/lib/config';
import type { Produit } from '@/lib/database.types';

export default function AjustementStockScreen() {
  const insets = useSafeAreaInsets();
  const { produitId } = useLocalSearchParams<{ produitId?: string }>();
  const { profile } = useAuth();
  const { stockRefreshSignal } = useRealtime();
  const [produit, setProduit] = useState<Produit | null>(null);
  const [stockCompte, setStockCompte] = useState('');
  const [selectedMotif, setSelectedMotif] = useState('');
  const [motifAutreText, setMotifAutreText] = useState('');
  const [search, setSearch] = useState('');
  const [searchResults, setSearchResults] = useState<Produit[]>([]);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const targetId = produitId || produit?.id;
    if (targetId && profile?.boutique_id) {
      supabase.from('produits').select('*').eq('id', targetId).single().then(({ data }) => { if (data) setProduit(data); });
    }
  }, [produitId, profile?.boutique_id, stockRefreshSignal]);

  const handleSearch = async (q: string) => {
    setSearch(q);
    if (!q.trim() || !profile?.boutique_id) { setSearchResults([]); return; }
    const { data } = await supabase
      .from('produits')
      .select('*')
      .eq('boutique_id', profile.boutique_id)
      .or('actif.eq.true,actif.is.null')
      .ilike('nom', `%${q}%`)
      .limit(8);
    setSearchResults(data ?? []);
  };

  const handleSave = async () => {
    if (!produit || stockCompte === '' || isNaN(parseFloat(stockCompte))) { Alert.alert('Erreur', 'Renseignez le produit et le stock compté'); return; }
    
    const motifFinal = selectedMotif === 'Autre' ? (motifAutreText.trim() ? `Autre: ${motifAutreText.trim()}` : 'Autre') : selectedMotif;
    if (!selectedMotif) { Alert.alert('Requis', 'Sélectionnez un motif'); return; }
    if (!profile?.boutique_id) return;

    const stockActuel = produit.stock;
    const nouvelleQty = parseFloat(stockCompte);
    const ecart = nouvelleQty - stockActuel;

    setSaving(true);
    const { error } = await supabase.from('mouvements_stock').insert({
      boutique_id: profile.boutique_id,
      produit_id: produit.id,
      type: 'ajustement_inventaire',
      quantite: ecart,
      motif: motifFinal,
      effectue_par: profile.id,
    });
    if (!error) {
      await supabase.from('produits').update({ stock: nouvelleQty }).eq('id', produit.id);
    }
    setSaving(false);
    if (error) { Alert.alert('Erreur', error.message); return; }
    Alert.alert('Inventaire enregistré', `Écart : ${ecart >= 0 ? '+' : ''}${ecart} ${produit.unite}`, [{ text: 'OK', onPress: () => router.back() }]);
  };

  const ecart = produit && stockCompte !== '' ? parseFloat(stockCompte) - produit.stock : null;

  return (
    <SafeAreaView style={styles.container}>
      <View style={[styles.navBar, { paddingTop: Platform.OS === 'ios' ? 8 : (insets.top > 0 ? insets.top + 4 : 12) }]}>
        <TouchableOpacity style={styles.backBtn} onPress={() => router.back()}><Ionicons name="arrow-back" size={20} color={Colors.ink} /></TouchableOpacity>
        <Text style={styles.navTitle}>Ajustement d'inventaire</Text>
        <View style={{ width: 36 }} />
      </View>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={{ flex: 1 }}>
        <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
        {/* Produit */}
        <View style={styles.card}>
          <Text style={styles.sectionTitle}>Produit à inventorier</Text>
          {produit ? (
            <View style={styles.produitSelected}>
              <View style={{ flex: 1 }}>
                <Text style={styles.produitNom}>{produit.nom}</Text>
                <Text style={styles.produitStock}>Stock système : <Text style={{ fontFamily: 'IBMPlexMono_700Bold' }}>{produit.stock} {produit.unite}</Text></Text>
              </View>
              <TouchableOpacity onPress={() => setProduit(null)}><Ionicons name="close-circle" size={22} color={Colors.muted} /></TouchableOpacity>
            </View>
          ) : (
            <>
              <View style={styles.searchRow}>
                <Ionicons name="search-outline" size={18} color={Colors.muted} />
                <TextInput style={styles.searchInput} value={search} onChangeText={handleSearch} placeholder="Rechercher un produit..." placeholderTextColor={Colors.muted} />
              </View>
              {searchResults.map(p => (
                <TouchableOpacity key={p.id} style={styles.searchResult} onPress={() => { setProduit(p); setSearch(''); setSearchResults([]); }}>
                  <Text style={styles.searchResultNom}>{p.nom}</Text>
                  <Text style={styles.searchResultStock}>{p.stock} {p.unite}</Text>
                </TouchableOpacity>
              ))}
            </>
          )}
        </View>

        {produit && (
          <>
            <View style={styles.card}>
              <View style={styles.field}>
                <Text style={styles.label}>STOCK COMPTÉ ({produit.unite})</Text>
                <TextInput style={styles.input} value={stockCompte} onChangeText={setStockCompte} placeholder="Quantité physique réelle" placeholderTextColor={Colors.muted} keyboardType="numeric" autoFocus />
              </View>
              {ecart !== null && (
                <View style={[styles.ecartBox, { backgroundColor: ecart >= 0 ? 'rgba(47,125,92,0.08)' : 'rgba(193,68,60,0.08)' }]}>
                  <Text style={styles.ecartLabel}>ÉCART CONSTATÉ</Text>
                  <Text style={[styles.ecartValue, { color: ecart >= 0 ? Colors.marketGreen : Colors.alert }]}>
                    {ecart >= 0 ? '+' : ''}{ecart} {produit.unite}
                  </Text>
                </View>
              )}
            </View>

            <View style={styles.card}>
              <Text style={styles.sectionTitle}>Motif de l'ajustement</Text>
              <View style={styles.motifGrid}>
                {MOTIFS_AJUSTEMENT.map(m => (
                  <TouchableOpacity key={m} style={[styles.motifPill, selectedMotif === m && styles.motifPillActive]} onPress={() => setSelectedMotif(m)}>
                    <Text style={[styles.motifText, selectedMotif === m && styles.motifTextActive]}>{m}</Text>
                  </TouchableOpacity>
                ))}
              </View>
              {selectedMotif === 'Autre' && (
                <TextInput
                  style={styles.input}
                  value={motifAutreText}
                  placeholder="Précisez le motif..."
                  placeholderTextColor={Colors.muted}
                  onChangeText={setMotifAutreText}
                />
              )}
            </View>

            <TouchableOpacity style={[styles.btnSave, (!selectedMotif || stockCompte === '') && styles.btnDisabled]} onPress={handleSave} disabled={saving || !selectedMotif || stockCompte === ''}>
              {saving ? <ActivityIndicator color={Colors.ink} /> : (
                <>
                  <Ionicons name="swap-vertical" size={22} color={Colors.ink} />
                  <Text style={styles.btnSaveText}>Valider l'inventaire</Text>
                </>
              )}
            </TouchableOpacity>
          </>
        )}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.paper },
  navBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: Spacing.marginPage, paddingTop: Platform.OS === 'android' ? Spacing.stackMd : 8, paddingBottom: 12, borderBottomWidth: 1, borderBottomColor: Colors.line, backgroundColor: Colors.surfaceContainerLowest },
  backBtn: { width: 36, height: 36, borderRadius: Radius.full, backgroundColor: Colors.surfaceContainerHigh, alignItems: 'center', justifyContent: 'center' },
  navTitle: { fontFamily: 'SpaceGrotesk_700Bold', fontSize: 17, color: Colors.ink },
  scroll: { padding: Spacing.marginPage, gap: 16, paddingBottom: 80 },
  card: { backgroundColor: Colors.surfaceContainerLowest, borderWidth: 1, borderColor: Colors.line, borderRadius: Radius.lg, padding: Spacing.stackMd, gap: Spacing.stackSm },
  sectionTitle: { fontFamily: 'SpaceGrotesk_700Bold', fontSize: 15, color: Colors.ink },
  produitSelected: { flexDirection: 'row', alignItems: 'center', backgroundColor: Colors.surfaceContainerHigh, borderRadius: Radius.md, padding: 12 },
  produitNom: { fontFamily: 'Inter_600SemiBold', fontSize: 15, color: Colors.ink },
  produitStock: { fontFamily: 'IBMPlexMono_400Regular', fontSize: 12, color: Colors.muted, marginTop: 2 },
  searchRow: { flexDirection: 'row', alignItems: 'center', backgroundColor: Colors.surface, borderWidth: 1, borderColor: Colors.line, borderRadius: Radius.md, paddingHorizontal: 12, height: 44, gap: 8 },
  searchInput: { flex: 1, fontFamily: 'Inter_400Regular', fontSize: 14, color: Colors.ink },
  searchResult: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: Colors.line },
  searchResultNom: { fontFamily: 'Inter_600SemiBold', fontSize: 14, color: Colors.ink },
  searchResultStock: { fontFamily: 'IBMPlexMono_400Regular', fontSize: 12, color: Colors.muted },
  field: { gap: 6 },
  label: { fontFamily: 'IBMPlexMono_600SemiBold', fontSize: 11, letterSpacing: 1, color: Colors.inkSoft, textTransform: 'uppercase' },
  input: { backgroundColor: Colors.surface, borderWidth: 1, borderColor: Colors.line, borderRadius: Radius.md, paddingHorizontal: 12, height: 44, fontFamily: 'IBMPlexMono_400Regular', fontSize: 14, color: Colors.ink },
  ecartBox: { borderRadius: Radius.md, padding: 16, alignItems: 'center', gap: 4 },
  ecartLabel: { fontFamily: 'IBMPlexMono_600SemiBold', fontSize: 11, letterSpacing: 1, color: Colors.muted, textTransform: 'uppercase' },
  ecartValue: { fontFamily: 'IBMPlexMono_700Bold', fontSize: 28 },
  motifGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  motifPill: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: Radius.full, borderWidth: 1, borderColor: Colors.line, backgroundColor: Colors.surface },
  motifPillActive: { backgroundColor: Colors.ink, borderColor: Colors.ink },
  motifText: { fontFamily: 'Inter_600SemiBold', fontSize: 13, color: Colors.inkSoft },
  motifTextActive: { color: Colors.marigold },
  btnSave: { backgroundColor: Colors.marigold, borderRadius: Radius.lg, height: 56, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10, shadowColor: Colors.marigold, shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.4, shadowRadius: 10, elevation: 8 },
  btnDisabled: { opacity: 0.5 },
  btnSaveText: { fontFamily: 'SpaceGrotesk_700Bold', fontSize: 16, color: Colors.ink },
});
