import React, { useState } from 'react';
import {
  Modal, View, Text, TextInput, TouchableOpacity, ScrollView,
  StyleSheet, ActivityIndicator, Alert, KeyboardAvoidingView, Platform, Switch,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { supabase } from '@/lib/supabase';
import { Colors, Spacing, Radius, formatMontant } from '@/lib/colors';
import { UNITES, needsFormatUnite } from '@/lib/config';
import type { Produit } from '@/lib/database.types';

interface Props {
  visible: boolean;
  codeBarre?: string;
  boutiqueId: string;
  onClose: () => void;
  onCreated: (produit: Produit) => void;
}

const CATEGORIES_SUGGEREES = ['Épicerie', 'Boissons', 'Hygiène', 'Boulangerie', 'Frais', 'Cosmétiques', 'Divers'];

export default function QuickProductModal({ visible, codeBarre, boutiqueId, onClose, onCreated }: Props) {
  const insets = useSafeAreaInsets();
  const [nom, setNom] = useState('');
  const [prix, setPrix] = useState('');
  const [prixAchat, setPrixAchat] = useState('');
  const [stockInitial, setStockInitial] = useState('1');
  const [seuilAlerte, setSeuilAlerte] = useState('5');
  const [unite, setUnite] = useState('piece');
  const [formatUnite, setFormatUnite] = useState('');
  const [hasConditionnement, setHasConditionnement] = useState(false);
  const [contenance, setContenance] = useState('');
  const [prixCarton, setPrixCarton] = useState('');
  const [venduAuDetail, setVenduAuDetail] = useState(true);
  const [categorie, setCategorie] = useState('');
  const [loading, setLoading] = useState(false);

  // Dynamic margin calculation
  const pVente = parseFloat(prix) || 0;
  const pAchat = parseFloat(prixAchat) || 0;
  const beneficeUnitaire = pVente > 0 && pAchat > 0 ? pVente - pAchat : 0;
  const tauxMarge = pVente > 0 && pAchat > 0 ? Math.round((beneficeUnitaire / pVente) * 100) : 0;

  const resetForm = () => {
    setNom('');
    setPrix('');
    setPrixAchat('');
    setStockInitial('1');
    setSeuilAlerte('5');
    setUnite('piece');
    setHasConditionnement(false);
    setContenance('');
    setPrixCarton('');
    setVenduAuDetail(true);
    setCategorie('');
  };

  const handleCreate = async () => {
    if (!nom.trim()) { Alert.alert('Requis', 'Le nom du produit est obligatoire'); return; }
    if (!prix || isNaN(parseFloat(prix)) || parseFloat(prix) <= 0) {
      Alert.alert('Requis', 'Le prix de vente doit être supérieur à 0'); return;
    }
    if (!boutiqueId) { Alert.alert('Erreur', 'Boutique non identifiée'); return; }

    setLoading(true);
    try {
      const initQty = parseFloat(stockInitial) || 0;
      const alertQty = parseFloat(seuilAlerte) || 5;

      const { data, error } = await supabase
        .from('produits')
        .insert({
          boutique_id: boutiqueId,
          nom: nom.trim(),
          prix: parseFloat(prix),
          prix_achat: parseFloat(prixAchat) || 0,
          categorie: categorie.trim() || null,
          code_barre: codeBarre ?? null,
          unite: unite,
          format_unite: needsFormatUnite(unite) && formatUnite.trim() ? formatUnite.trim() : null,
          contenance: hasConditionnement && parseFloat(contenance) > 1 ? parseFloat(contenance) : null,
          prix_carton: hasConditionnement && parseFloat(prixCarton) > 0 ? parseFloat(prixCarton) : null,
          vendu_au_detail: hasConditionnement ? venduAuDetail : true,
          stock: initQty,
          seuil_alerte: alertQty,
        })
        .select()
        .single();

      if (error || !data) throw error ?? new Error('Erreur de création');

      // Create stock movement if initial stock > 0
      if (initQty > 0) {
        await supabase.from('mouvements_stock').insert({
          boutique_id: boutiqueId,
          produit_id: data.id,
          type: 'entree',
          quantite: initQty,
          motif: 'Stock initial',
        });
      }

      resetForm();
      onCreated(data);
    } catch (err: any) {
      Alert.alert('Erreur', err.message ?? 'Impossible de créer le produit');
    } finally {
      setLoading(false);
    }
  };

  const bottomInset = insets.bottom > 0 ? insets.bottom : (Platform.OS === 'ios' ? 20 : 12);

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={styles.overlay}>
        <TouchableOpacity style={{ flex: 1 }} activeOpacity={1} onPress={onClose} />
        <View style={[styles.sheet, { paddingBottom: bottomInset + 12 }]}>
          {/* Handle */}
          <View style={styles.handle} />
          <View style={styles.headerRow}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <Ionicons name="flash-outline" size={20} color={Colors.marigold} />
              <Text style={styles.title}>Nouveau Produit Scanné</Text>
            </View>
            <TouchableOpacity onPress={onClose}>
              <Ionicons name="close" size={22} color={Colors.ink} />
            </TouchableOpacity>
          </View>

          {codeBarre && (
            <View style={styles.codeBadge}>
              <Ionicons name="barcode-outline" size={16} color="#92400E" />
              <Text style={styles.codeText}>Code-barres : {codeBarre}</Text>
            </View>
          )}

          <ScrollView style={styles.scrollForm} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
            {/* Nom */}
            <View style={styles.field}>
              <Text style={styles.label}>NOM DU PRODUIT *</Text>
              <TextInput
                style={styles.input}
                value={nom}
                onChangeText={setNom}
                placeholder="ex: Eau Minérale 1.5L"
                placeholderTextColor={Colors.muted}
              />
            </View>

            {/* Prix Achat & Prix Vente */}
            <View style={styles.row}>
              <View style={[styles.field, { flex: 1 }]}>
                <Text style={styles.label}>PRIX D'ACHAT</Text>
                <TextInput
                  style={styles.input}
                  value={prixAchat}
                  onChangeText={setPrixAchat}
                  placeholder="0"
                  placeholderTextColor={Colors.muted}
                  keyboardType="numeric"
                />
              </View>
              <View style={[styles.field, { flex: 1 }]}>
                <Text style={styles.label}>PRIX DE VENTE *</Text>
                <TextInput
                  style={styles.input}
                  value={prix}
                  onChangeText={setPrix}
                  placeholder="0"
                  placeholderTextColor={Colors.muted}
                  keyboardType="numeric"
                />
              </View>
            </View>

            {/* Indicator of live margin */}
            {pVente > 0 && pAchat > 0 && (
              <View style={[styles.marginBadge, beneficeUnitaire < 0 && styles.marginBadgeNeg]}>
                <Ionicons
                  name={beneficeUnitaire >= 0 ? "trending-up" : "trending-down"}
                  size={14}
                  color={beneficeUnitaire >= 0 ? "#065F46" : Colors.alert}
                />
                <Text style={[styles.marginText, beneficeUnitaire < 0 && { color: Colors.alert }]}>
                  Bénéfice : +{formatMontant(beneficeUnitaire, 'FCFA')} ({tauxMarge}% marge)
                </Text>
              </View>
            )}

            {/* Stock Initial & Seuil d'Alerte */}
            <View style={styles.row}>
              <View style={[styles.field, { flex: 1 }]}>
                <Text style={styles.label}>STOCK INITIAL</Text>
                <TextInput
                  style={styles.input}
                  value={stockInitial}
                  onChangeText={setStockInitial}
                  placeholder="1"
                  placeholderTextColor={Colors.muted}
                  keyboardType="numeric"
                />
              </View>
              <View style={[styles.field, { flex: 1 }]}>
                <Text style={styles.label}>SEUIL D'ALERTE</Text>
                <TextInput
                  style={styles.input}
                  value={seuilAlerte}
                  onChangeText={setSeuilAlerte}
                  placeholder="5"
                  placeholderTextColor={Colors.muted}
                  keyboardType="numeric"
                />
              </View>
            </View>

            {/* Unité de Mesure */}
            <View style={styles.field}>
              <Text style={styles.label}>UNITÉ DE VENTE</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.pillsRow}>
                {UNITES.map(u => {
                  const active = unite === u.value;
                  return (
                    <TouchableOpacity
                      key={u.value}
                      style={[styles.unitePill, active && styles.unitePillActive]}
                      onPress={() => setUnite(u.value)}
                    >
                      <Text style={[styles.unitePillText, active && styles.unitePillTextActive]}>
                        {u.label}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </ScrollView>
            </View>

            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', backgroundColor: Colors.surfaceContainerHigh, borderWidth: 1, borderColor: Colors.line, padding: 12, borderRadius: Radius.md, marginTop: 4 }}>
              <Text style={{ fontFamily: 'Inter_600SemiBold', fontSize: 13, color: Colors.ink }}>📦 Vente en Carton / Pack ?</Text>
              <Switch
                value={hasConditionnement}
                onValueChange={setHasConditionnement}
                trackColor={{ false: '#CBD5E1', true: Colors.marigold }}
                thumbColor="#FFFFFF"
                ios_backgroundColor="#CBD5E1"
              />
            </View>

            {hasConditionnement && (
              <View style={{ gap: 10 }}>
                <View style={{ flexDirection: 'row', gap: 12 }}>
                  <View style={[styles.field, { flex: 1 }]}>
                    <Text style={styles.label}>CONTENANCE CARTON</Text>
                    <TextInput
                      style={styles.input}
                      value={contenance}
                      onChangeText={setContenance}
                      placeholder="ex: 24"
                      placeholderTextColor={Colors.muted}
                      keyboardType="numeric"
                    />
                  </View>
                  <View style={[styles.field, { flex: 1 }]}>
                    <Text style={styles.label}>PRIX DU CARTON</Text>
                    <TextInput
                      style={styles.input}
                      value={prixCarton}
                      onChangeText={setPrixCarton}
                      placeholder="ex: 12000"
                      placeholderTextColor={Colors.muted}
                      keyboardType="numeric"
                    />
                  </View>
                </View>

                <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', backgroundColor: Colors.surfaceContainerHigh, borderWidth: 1, borderColor: Colors.line, padding: 12, borderRadius: Radius.md }}>
                  <Text style={{ fontFamily: 'Inter_500Medium', fontSize: 12, color: Colors.ink, flex: 1 }}>
                    Vente au détail (à l'unité) autorisée ?
                  </Text>
                  <Switch
                    value={venduAuDetail}
                    onValueChange={setVenduAuDetail}
                    trackColor={{ false: '#CBD5E1', true: '#10B981' }}
                    thumbColor="#FFFFFF"
                    ios_backgroundColor="#CBD5E1"
                  />
                </View>
              </View>
            )}

            {/* Catégorie */}
            <View style={styles.field}>
              <Text style={styles.label}>CATÉGORIE</Text>
              <TextInput
                style={styles.input}
                value={categorie}
                onChangeText={setCategorie}
                placeholder="ex: Boissons"
                placeholderTextColor={Colors.muted}
              />
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.pillsRow}>
                {CATEGORIES_SUGGEREES.map(c => (
                  <TouchableOpacity
                    key={c}
                    style={[styles.catPill, categorie === c && styles.catPillActive]}
                    onPress={() => setCategorie(c)}
                  >
                    <Text style={[styles.catPillText, categorie === c && styles.catPillTextActive]}>{c}</Text>
                  </TouchableOpacity>
                ))}
              </ScrollView>
            </View>
          </ScrollView>

          <TouchableOpacity style={styles.btnPrimary} onPress={handleCreate} disabled={loading}>
            {loading ? (
              <ActivityIndicator color={Colors.ink} />
            ) : (
              <>
                <Ionicons name="checkmark-circle" size={20} color={Colors.ink} />
                <Text style={styles.btnText}>Créer & Ajouter au Panier</Text>
              </>
            )}
          </TouchableOpacity>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'flex-end' },
  sheet: {
    backgroundColor: Colors.surfaceContainerLowest,
    borderTopLeftRadius: Radius.xl,
    borderTopRightRadius: Radius.xl,
    padding: Spacing.stackMd,
    maxHeight: '88%',
    gap: 12,
  },
  handle: { width: 40, height: 4, backgroundColor: Colors.line, borderRadius: Radius.full, alignSelf: 'center', marginBottom: 2 },
  headerRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  title: { fontFamily: 'SpaceGrotesk_700Bold', fontSize: 17, color: Colors.ink },
  codeBadge: { flexDirection: 'row', gap: 6, alignItems: 'center', backgroundColor: '#FEF3C7', borderRadius: Radius.md, paddingHorizontal: 10, paddingVertical: 6, alignSelf: 'flex-start' },
  codeText: { fontFamily: 'IBMPlexMono_600SemiBold', fontSize: 12, color: '#92400E' },
  scrollForm: { gap: 12 },
  field: { gap: 6, marginBottom: 10 },
  row: { flexDirection: 'row', gap: 12 },
  label: { fontFamily: 'IBMPlexMono_600SemiBold', fontSize: 10, letterSpacing: 0.8, color: Colors.inkSoft, textTransform: 'uppercase' },
  input: { backgroundColor: Colors.surface, borderWidth: 1, borderColor: Colors.line, borderRadius: Radius.md, paddingHorizontal: 12, height: 44, fontFamily: 'Inter_500Medium', fontSize: 14, color: Colors.ink },
  marginBadge: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: '#D1FAE5', borderRadius: Radius.md, paddingHorizontal: 10, paddingVertical: 6, marginBottom: 10 },
  marginBadgeNeg: { backgroundColor: Colors.errorContainer },
  marginText: { fontFamily: 'IBMPlexMono_600SemiBold', fontSize: 11, color: '#065F46' },
  pillsRow: { flexDirection: 'row', gap: 6, paddingVertical: 2 },
  unitePill: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: Radius.full, backgroundColor: Colors.surface, borderWidth: 1, borderColor: Colors.line },
  unitePillActive: { backgroundColor: Colors.ink, borderColor: Colors.ink },
  unitePillText: { fontFamily: 'Inter_600SemiBold', fontSize: 12, color: Colors.inkSoft },
  unitePillTextActive: { color: Colors.marigold, fontFamily: 'Inter_700Bold' },
  catPill: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: Radius.full, backgroundColor: Colors.surfaceContainerHigh },
  catPillActive: { backgroundColor: '#FEF3C7' },
  catPillText: { fontFamily: 'Inter_500Medium', fontSize: 11, color: Colors.muted },
  catPillTextActive: { color: '#92400E', fontFamily: 'Inter_700Bold' },
  btnPrimary: { backgroundColor: Colors.marigold, borderRadius: Radius.lg, height: 52, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, marginTop: 4, shadowColor: Colors.marigold, shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.3, shadowRadius: 8, elevation: 6 },
  btnText: { fontFamily: 'SpaceGrotesk_700Bold', fontSize: 15, color: Colors.ink },
});
