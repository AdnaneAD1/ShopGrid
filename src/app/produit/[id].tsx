import React, { useEffect, useState, useCallback } from 'react';
import {
  View, Text, TextInput, TouchableOpacity, ScrollView,
  StyleSheet, Alert, ActivityIndicator, SafeAreaView, Platform, Switch,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useLocalSearchParams, router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { supabase } from '@/lib/supabase';
import { Colors, Spacing, Radius, formatMontant, getDeviseSymbol } from '@/lib/colors';
import { formatStockCombine, formatNomProduit, UNITES, needsFormatUnite, UNITES_FRACTIONNABLES } from '@/lib/config';
import { useAuth } from '@/src/context/AuthContext';
import { useRealtime } from '@/src/context/RealtimeContext';
import type { Produit } from '@/lib/database.types';

export default function FicheProduitScreen() {
  const insets = useSafeAreaInsets();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { profile, boutique } = useAuth();
  const [produit, setProduit] = useState<Produit | null>(null);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState(false);
  const [form, setForm] = useState<Partial<Produit>>({});
  const [saving, setSaving] = useState(false);

  const devise = boutique?.devise === 'XOF' ? 'FCFA' : (boutique?.devise ?? 'FCFA');
  const canManageStock = profile?.role === 'admin' || profile?.role === 'proprietaire' || profile?.role === 'gerant';

  const load = useCallback(async () => {
    if (!id) return;
    const { data } = await supabase.from('produits').select('*').eq('id', id).single();
    if (data) { setProduit(data); setForm(data); }
  }, [id]);

  const { stockRefreshSignal, ventesRefreshSignal } = useRealtime();

  useEffect(() => { load().finally(() => setLoading(false)); }, [load, stockRefreshSignal, ventesRefreshSignal]);

  const saveChanges = async () => {
    if (!produit || !form.nom || form.prix === undefined) return;
    setSaving(true);
    const { error } = await supabase.from('produits').update(form).eq('id', produit.id);
    setSaving(false);
    if (error) { Alert.alert('Erreur', error.message); return; }
    await load();
    setEditing(false);
  };

  const handleDeleteProduct = () => {
    if (!produit) return;
    Alert.alert(
      '🗑️ Supprimer le produit',
      `Êtes-vous sûr de vouloir supprimer définitivement "${produit.nom}" ? Le produit sera retiré du catalogue.`,
      [
        { text: 'Annuler', style: 'cancel' },
        {
          text: 'Supprimer',
          style: 'destructive',
          onPress: async () => {
            setSaving(true);
            // 1. Tenter la suppression physique
            const { error } = await supabase.from('produits').delete().eq('id', produit.id);
            
            if (error) {
              // 2. Si le produit possède un historique de ventes ou de mouvements, on procède au masquage (soft-delete)
              const { error: softErr } = await supabase.from('produits').update({ actif: false }).eq('id', produit.id);
              setSaving(false);
              if (softErr) {
                Alert.alert('Erreur de suppression', softErr.message);
              } else {
                Alert.alert('Produit retiré', 'Le produit a été archivé et retiré du catalogue actif avec succès.', [
                  { text: 'OK', onPress: () => router.back() }
                ]);
              }
            } else {
              setSaving(false);
              Alert.alert('Succès', 'Le produit a été supprimé définitvement.', [
                { text: 'OK', onPress: () => router.back() }
              ]);
            }
          }
        }
      ]
    );
  };

  const genererCodeInterne = async () => {
    if (!profile?.boutique_id) return;
    const { data } = await supabase.rpc('generate_code_interne', { p_boutique_id: profile.boutique_id });
    setForm(f => ({ ...f, code_interne: data }));
  };

  if (loading) return <ActivityIndicator size="large" color={Colors.marigold} style={{ flex: 1 }} />;
  if (!produit) return <View style={styles.container}><Text>Produit introuvable</Text></View>;

  const statut = produit.stock <= 0 ? 'rupture' : produit.stock <= produit.seuil_alerte ? 'faible' : 'ok';
  const statutColors = { ok: Colors.marketGreen, faible: '#A66E00', rupture: Colors.alert };

  return (
    <SafeAreaView style={styles.container}>
      <View style={[styles.navBar, { paddingTop: Platform.OS === 'ios' ? 8 : (insets.top > 0 ? insets.top + 4 : 12) }]}>
        <TouchableOpacity style={styles.backBtn} onPress={() => router.back()}>
          <Ionicons name="arrow-back" size={20} color={Colors.ink} />
        </TouchableOpacity>
        <Text style={styles.navTitle}>{editing ? 'Modifier le produit' : 'Fiche produit'}</Text>
        {canManageStock ? (
          <TouchableOpacity onPress={() => setEditing(e => !e)}>
            <Text style={styles.editLink}>{editing ? 'Annuler' : 'Modifier'}</Text>
          </TouchableOpacity>
        ) : (
          <View style={{ width: 36 }} />
        )}
      </View>

      <ScrollView contentContainerStyle={styles.scroll}>
        {/* Carte principale */}
        <View style={styles.card}>
          <View style={styles.cardHeader}>
            <Text style={styles.produitNom}>{formatNomProduit(produit.nom, produit.format_unite)}</Text>
            <View style={[styles.statutBadge, { backgroundColor: statut === 'ok' ? 'rgba(47,125,92,0.12)' : statut === 'faible' ? 'rgba(232,163,61,0.15)' : Colors.errorContainer }]}>
              <Text style={[styles.statutText, { color: statutColors[statut] }]}>
                {statut === 'ok' ? 'En stock' : statut === 'faible' ? 'Stock faible' : 'Rupture'}
              </Text>
            </View>
          </View>

          <View style={styles.kpiRow}>
            <View style={styles.kpi}>
              <Text style={styles.kpiLabel}>PRIX DE VENTE</Text>
              <Text style={styles.kpiValue}>{formatMontant(produit.prix, devise)}</Text>
            </View>
            <View style={styles.kpiDivider} />
            <View style={[styles.kpi, { flex: 1.4 }]}>
              <Text style={styles.kpiLabel}>STOCK ACTUEL</Text>
              <Text style={[styles.kpiValue, { color: statutColors[statut], fontSize: 13 }]} numberOfLines={2}>
                {formatStockCombine(produit.stock, produit.unite, produit.contenance)}
              </Text>
            </View>
            <View style={styles.kpiDivider} />
            <View style={styles.kpi}>
              <Text style={styles.kpiLabel}>SEUIL ALERTE</Text>
              <Text style={styles.kpiValue}>{produit.seuil_alerte}</Text>
            </View>
          </View>
        </View>

        {/* Détails */}
        <View style={styles.card}>
          <Text style={styles.sectionTitle}>Informations</Text>
          {editing ? (
            <View style={styles.editForm}>
              {/* Nom */}
              <View style={styles.field}>
                <Text style={styles.fieldLabel}>NOM DU PRODUIT *</Text>
                <TextInput style={styles.input} value={form.nom ?? ''} onChangeText={v => setForm(f => ({ ...f, nom: v }))} />
              </View>

              {/* Catégorie */}
              <View style={styles.field}>
                <Text style={styles.fieldLabel}>CATÉGORIE</Text>
                <TextInput style={styles.input} value={form.categorie ?? ''} onChangeText={v => setForm(f => ({ ...f, categorie: v || null }))} placeholder="ex: Épicerie" placeholderTextColor={Colors.muted} />
              </View>

              {/* Unités de vente */}
              <View style={styles.field}>
                <Text style={styles.fieldLabel}>UNITÉ DE MESURE DE RÉFÉRENCE</Text>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginTop: 4 }}>
                  <View style={{ flexDirection: 'row', gap: 6 }}>
                    {UNITES.map(u => (
                      <TouchableOpacity
                        key={u.value}
                        style={[{ paddingHorizontal: 12, paddingVertical: 6, borderRadius: Radius.md, borderWidth: 1, borderColor: Colors.line, backgroundColor: Colors.paper }, form.unite === u.value && { backgroundColor: Colors.ink, borderColor: Colors.ink }]}
                        onPress={() => setForm(f => ({ ...f, unite: u.value as any }))}
                      >
                        <Text style={[{ fontFamily: 'Inter_600SemiBold', fontSize: 12, color: Colors.inkSoft }, form.unite === u.value && { color: Colors.marigold, fontFamily: 'Inter_700Bold' }]}>
                          {u.label}
                        </Text>
                      </TouchableOpacity>
                    ))}
                  </View>
                </ScrollView>
              </View>

              {/* Format / Contenance Unitaire (Masqué si l'unité est déjà la mesure directe comme Kg, Litre) */}
              {needsFormatUnite(form.unite ?? 'piece') && (
                <View style={styles.field}>
                  <Text style={styles.fieldLabel}>FORMAT / CONTENANCE UNITAIRE (EX: 1,5 L, 50 CL)</Text>
                  <TextInput style={styles.input} value={form.format_unite ?? ''} onChangeText={v => setForm(f => ({ ...f, format_unite: v || null }))} placeholder="ex: 1,5 L, 50 cl, 1 kg" placeholderTextColor={Colors.muted} />
                </View>
              )}

              {/* Portion / Quantité minimale pour unités fractionnables */}
              {UNITES_FRACTIONNABLES.has(form.unite ?? 'piece') && (
                <View style={[styles.field, { backgroundColor: '#F8FAFC', padding: 10, borderRadius: Radius.md, borderWidth: 1, borderColor: '#E2E8F0', marginVertical: 4 }]}>
                  <Text style={styles.fieldLabel}>PORTION / QUANTITÉ MINIMALE DE VENTE ({ (form.unite ?? '').toUpperCase() })</Text>
                  <TextInput
                    style={[styles.input, { backgroundColor: '#FFF' }]}
                    value={String(form.quantite_minima ?? '')}
                    onChangeText={v => setForm(f => ({ ...f, quantite_minima: parseFloat(v) > 0 ? parseFloat(v) : 1 }))}
                    placeholder="Par défaut : 1 (ex: 50 pour 50g)"
                    placeholderTextColor={Colors.muted}
                    keyboardType="numeric"
                  />
                  <Text style={{ fontFamily: 'Inter_400Regular', fontSize: 11, color: Colors.inkSoft, marginTop: 2 }}>
                    💡 Si laissé vide, la quantité minimale par défaut est 1. Le prix de vente s'applique à cette quantité.
                  </Text>
                </View>
              )}

              {/* Switch Conditionnement Carton */}
              <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', backgroundColor: Colors.surfaceContainerLow, borderWidth: 1, borderColor: Colors.line, padding: 12, borderRadius: Radius.md, marginVertical: 6 }}>
                <View style={{ flex: 1, marginRight: 8 }}>
                  <Text style={{ fontFamily: 'Inter_700Bold', fontSize: 13, color: Colors.ink }}>📦 Vente en Carton / Pack ?</Text>
                  <Text style={{ fontFamily: 'Inter_400Regular', fontSize: 11, color: Colors.muted, marginTop: 2 }}>Produit vendu par carton de plusieurs unités.</Text>
                </View>
                <Switch
                  value={!!(form.contenance && form.contenance > 1)}
                  onValueChange={(v) => setForm(f => ({ ...f, contenance: v ? 24 : null }))}
                  trackColor={{ false: '#CBD5E1', true: Colors.marigold }}
                  thumbColor="#FFFFFF"
                />
              </View>

              {!!(form.contenance && form.contenance > 1) && (
                <View style={{ backgroundColor: Colors.surfaceContainerLow, borderWidth: 1, borderColor: Colors.line, padding: 12, borderRadius: Radius.md, gap: 10, marginBottom: 8 }}>
                  <View style={styles.field}>
                    <Text style={styles.fieldLabel}>CONTENANCE DU CARTON (NBRE D'UNITÉS) *</Text>
                    <TextInput
                      style={[styles.input, { backgroundColor: '#FFF' }]}
                      value={String(form.contenance ?? '')}
                      onChangeText={v => {
                        const cont = parseFloat(v) || 0;
                        setForm(f => ({ ...f, contenance: cont > 0 ? cont : null }));
                      }}
                      keyboardType="numeric"
                      placeholder="ex: 24"
                    />
                  </View>

                  <View style={{ flexDirection: 'row', gap: 10 }}>
                    <View style={[styles.field, { flex: 1 }]}>
                      <Text style={styles.fieldLabel}>PRIX ACHAT CARTON</Text>
                      <TextInput
                        style={[styles.input, { backgroundColor: '#FFF' }]}
                        value={String(form.prix_achat_carton ?? '')}
                        onChangeText={v => setForm(f => ({ ...f, prix_achat_carton: parseFloat(v) || 0 }))}
                        keyboardType="numeric"
                        placeholder="0"
                      />
                    </View>

                    <View style={[styles.field, { flex: 1 }]}>
                      <Text style={styles.fieldLabel}>PRIX VENTE CARTON</Text>
                      <TextInput
                        style={[styles.input, { backgroundColor: '#FFF' }]}
                        value={String(form.prix_carton ?? '')}
                        onChangeText={v => setForm(f => ({ ...f, prix_carton: parseFloat(v) || 0 }))}
                        keyboardType="numeric"
                        placeholder="0"
                      />
                    </View>
                  </View>
                </View>
              )}

              <View style={{ flexDirection: 'row', gap: 12 }}>
                <View style={[styles.field, { flex: 1 }]}>
                  <Text style={styles.fieldLabel}>PRIX D'ACHAT UNITAIRE ({getDeviseSymbol(boutique?.devise)})</Text>
                  <TextInput style={styles.input} value={String(form.prix_achat ?? '')} onChangeText={v => setForm(f => ({ ...f, prix_achat: parseFloat(v) || 0 }))} keyboardType="numeric" placeholder="0" placeholderTextColor={Colors.muted} />
                  <Text style={{ fontFamily: 'Inter_400Regular', fontSize: 10, color: Colors.muted, marginTop: 2 }}>💡 Ou coût de fabrication/conception</Text>
                </View>
                <View style={[styles.field, { flex: 1 }]}>
                  <Text style={styles.fieldLabel}>PRIX DE VENTE UNITAIRE ({getDeviseSymbol(boutique?.devise)}) *</Text>
                  <TextInput style={styles.input} value={String(form.prix ?? '')} onChangeText={v => setForm(f => ({ ...f, prix: parseFloat(v) || 0 }))} keyboardType="numeric" />
                </View>
              </View>

              <View style={styles.field}>
                <Text style={styles.fieldLabel}>SEUIL D'ALERTE ({form.unite?.toUpperCase() ?? 'PIÈCES'})</Text>
                <TextInput style={styles.input} value={String(form.seuil_alerte ?? '')} onChangeText={v => setForm(f => ({ ...f, seuil_alerte: parseFloat(v) || 0 }))} keyboardType="numeric" />
              </View>

              <TouchableOpacity style={styles.btnSave} onPress={saveChanges} disabled={saving}>
                {saving ? <ActivityIndicator color={Colors.ink} /> : <Text style={styles.btnSaveText}>Enregistrer les modifications</Text>}
              </TouchableOpacity>
            </View>
          ) : (
            <View style={styles.infoGrid}>
              {[
                ['Prix d\'achat unitaire', formatMontant(produit.prix_achat ?? 0, devise)],
                ['Prix de vente unitaire', formatMontant(produit.prix, devise)],
                ['Bénéfice / unité', formatMontant((produit.prix - (produit.prix_achat ?? 0)), devise)],
                ['Format unitaire', produit.format_unite ?? '—'],
                ...(produit.contenance && produit.contenance > 1 ? [
                  ['Contenance carton', `${produit.contenance} ${produit.unite}s / carton`],
                  ['Prix de vente carton', produit.prix_carton ? formatMontant(produit.prix_carton, devise) : '—'],
                  ['Prix d\'achat carton', (produit.prix_achat_carton ?? (produit.prix_achat ? produit.prix_achat * produit.contenance : null)) ? formatMontant(produit.prix_achat_carton ?? (produit.prix_achat! * produit.contenance), devise) : '—'],
                ] : []),
                ['Catégorie', produit.categorie ?? 'Non classé'],
                ['Code-barre', produit.code_barre ?? '—'],
                ['Code interne', produit.code_interne ?? '—'],
                ['Ajouté le', new Date(produit.created_at).toLocaleDateString('fr-FR')],
              ].map(([k, v]) => (
                <View key={k} style={styles.infoRow}>
                  <Text style={styles.infoKey}>{k}</Text>
                  <Text style={styles.infoValue}>{v}</Text>
                </View>
              ))}
            </View>
          )}
        </View>

        {/* Actions stock (Uniquement pour Gérant, Propriétaire ou Admin) */}
        {!editing && canManageStock && (
          <View style={styles.actionsCard}>
            <Text style={styles.sectionTitle}>Gestion du stock</Text>
            <TouchableOpacity style={styles.actionBtn} onPress={() => router.push({ pathname: '/stock/entree', params: { produitId: produit.id } })}>
              <View style={styles.actionIcon}><Ionicons name="arrow-down-circle" size={22} color={Colors.marketGreen} /></View>
              <View style={styles.actionText}>
                <Text style={styles.actionTitle}>Entrée de stock</Text>
                <Text style={styles.actionSub}>Réapprovisionnement</Text>
              </View>
              <Ionicons name="chevron-forward" size={18} color={Colors.muted} />
            </TouchableOpacity>
            <TouchableOpacity style={styles.actionBtn} onPress={() => router.push({ pathname: '/stock/ajustement', params: { produitId: produit.id } })}>
              <View style={styles.actionIcon}><Ionicons name="swap-vertical" size={22} color={Colors.marigold} /></View>
              <View style={styles.actionText}>
                <Text style={styles.actionTitle}>Ajustement d'inventaire</Text>
                <Text style={styles.actionSub}>Casse, vol, erreur de comptage</Text>
              </View>
              <Ionicons name="chevron-forward" size={18} color={Colors.muted} />
            </TouchableOpacity>
          </View>
        )}

        {/* Bouton de suppression réservé (Propriétaire, Admin, Gérant) */}
        {canManageStock && (
          <TouchableOpacity style={styles.deleteBtn} onPress={handleDeleteProduct} disabled={saving}>
            <Ionicons name="trash-outline" size={18} color="#DC2626" />
            <Text style={styles.deleteBtnText}>Supprimer ce produit</Text>
          </TouchableOpacity>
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
  editLink: { fontFamily: 'Inter_600SemiBold', fontSize: 14, color: Colors.marigold },
  scroll: { padding: Spacing.marginPage, gap: 16, paddingBottom: 80 },
  card: { backgroundColor: Colors.surfaceContainerLowest, borderWidth: 1, borderColor: Colors.line, borderRadius: Radius.lg, padding: Spacing.stackMd, gap: Spacing.stackSm },
  actionsCard: { backgroundColor: Colors.surfaceContainerLowest, borderWidth: 1, borderColor: Colors.line, borderRadius: Radius.lg, padding: Spacing.stackMd, gap: 4 },
  cardHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' },
  produitNom: { fontFamily: 'SpaceGrotesk_700Bold', fontSize: 20, color: Colors.ink, flex: 1, marginRight: 12 },
  statutBadge: { borderRadius: Radius.full, paddingHorizontal: 12, paddingVertical: 4 },
  statutText: { fontFamily: 'IBMPlexMono_600SemiBold', fontSize: 11 },
  kpiRow: { flexDirection: 'row', alignItems: 'center' },
  kpi: { flex: 1, alignItems: 'center' },
  kpiLabel: { fontFamily: 'IBMPlexMono_600SemiBold', fontSize: 10, letterSpacing: 0.8, color: Colors.muted, textTransform: 'uppercase' },
  kpiValue: { fontFamily: 'IBMPlexMono_700Bold', fontSize: 18, color: Colors.ink, marginTop: 4 },
  kpiDivider: { width: 1, height: 40, backgroundColor: Colors.line },
  sectionTitle: { fontFamily: 'SpaceGrotesk_700Bold', fontSize: 15, color: Colors.ink },
  infoGrid: { gap: 10 },
  infoRow: { flexDirection: 'row', justifyContent: 'space-between' },
  infoKey: { fontFamily: 'IBMPlexMono_400Regular', fontSize: 13, color: Colors.muted },
  infoValue: { fontFamily: 'IBMPlexMono_600SemiBold', fontSize: 13, color: Colors.ink },
  editForm: { gap: Spacing.stackSm },
  field: { gap: 6 },
  fieldLabel: { fontFamily: 'IBMPlexMono_600SemiBold', fontSize: 11, letterSpacing: 1, color: Colors.inkSoft, textTransform: 'uppercase' },
  input: { backgroundColor: Colors.surface, borderWidth: 1, borderColor: Colors.line, borderRadius: Radius.md, paddingHorizontal: 12, height: 44, fontFamily: 'IBMPlexMono_400Regular', fontSize: 14, color: Colors.ink },
  codeRow: { flexDirection: 'row', gap: 8 },
  genBtn: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: Colors.surfaceContainerHigh, borderRadius: Radius.md, paddingHorizontal: 12, height: 44 },
  genBtnText: { fontFamily: 'Inter_600SemiBold', fontSize: 13, color: Colors.ink },
  btnSave: { backgroundColor: Colors.marigold, borderRadius: Radius.lg, height: 52, alignItems: 'center', justifyContent: 'center', marginTop: 4, shadowColor: Colors.marigold, shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.4, shadowRadius: 8, elevation: 6 },
  btnSaveText: { fontFamily: 'SpaceGrotesk_700Bold', fontSize: 15, color: Colors.ink },
  actionBtn: { flexDirection: 'row', alignItems: 'center', paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: Colors.line },
  actionIcon: { width: 40, height: 40, borderRadius: Radius.md, backgroundColor: Colors.surfaceContainerHigh, alignItems: 'center', justifyContent: 'center', marginRight: 12 },
  actionText: { flex: 1 },
  actionTitle: { fontFamily: 'Inter_600SemiBold', fontSize: 14, color: Colors.ink },
  actionSub: { fontFamily: 'Inter_400Regular', fontSize: 12, color: Colors.muted },
  deleteBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, height: 48, backgroundColor: '#FEE2E2', borderWidth: 1, borderColor: '#FCA5A5', borderRadius: Radius.lg, marginTop: 10 },
  deleteBtnText: { fontFamily: 'Inter_700Bold', fontSize: 14, color: '#DC2626' },
});
