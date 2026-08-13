import React, { useState } from 'react';
import {
  View, Text, TextInput, TouchableOpacity, ScrollView,
  StyleSheet, Alert, ActivityIndicator, SafeAreaView, Platform, KeyboardAvoidingView, Modal, Switch,
} from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { supabase } from '@/lib/supabase';
import { Colors, Spacing, Radius, formatMontant, getDeviseSymbol } from '@/lib/colors';
import { useAuth } from '@/src/context/AuthContext';
import { UNITES, needsFormatUnite, UNITES_FRACTIONNABLES } from '@/lib/config';
import ScannerView from '@/src/components/ScannerView';

const CATEGORIES_SUGGEREES = ['Épicerie', 'Boissons', 'Hygiène', 'Boulangerie', 'Frais', 'Cosmétiques', 'Électronique'];

const SUGGESTIONS_FORMAT: Record<string, string[]> = {
  sac: ['50 kg', '25 kg', '10 kg', '5 kg', '100 kg'],
  pagne: ['6 Yards (1 pièce)', '3 Yards (Demi-pièce)', '12 Yards (2 pièces)'],
  m: ['1 m', '5 m', '10 m', '50 m (Rouleau)'],
  yd: ['6 yards', '3 yards', '12 yards'],
  litre: ['1,5 L', '1 L', '0,5 L', '5 L', '10 L', '20 L'],
  cl: ['33 cl', '50 cl', '65 cl', '75 cl', '25 cl'],
  kg: ['1 kg', '5 kg', '25 kg', '50 kg', '0,5 kg'],
  g: ['500 g', '250 g', '100 g', '50 g'],
  bouteille: ['1,5 L', '1 L', '50 cl', '33 cl', '75 cl'],
  sachet: ['1 kg', '500 g', '250 g', '1 L'],
  boite: ['400 g', '800 g', '1 kg', '250 g'],
  piece: ['Grand format', 'Moyen format', 'Petit format'],
};

export default function NouveauProduitScreen() {
  const insets = useSafeAreaInsets();
  const { profile, boutique } = useAuth();
  const [form, setForm] = useState({
    nom: '',
    categorie: '',
    prix: '',
    prix_achat: '',
    prix_achat_carton: '',
    prix_carton: '',
    unite: 'piece',
    format_unite: '',
    hasConditionnement: false,
    contenance: '',
    vendu_au_detail: true,
    stock: '0',
    stock_carton: '',
    seuil_alerte: '5',
    quantite_minima: '',
    code_barre: '',
    code_interne: '',
  });
  const [saving, setSaving] = useState(false);
  const [scanActive, setScanActive] = useState(false);

  const devise = boutique?.devise === 'XOF' ? 'FCFA' : (boutique?.devise ?? 'FCFA');
  const deviseSymbole = getDeviseSymbol(boutique?.devise);

  const set = (key: string) => (val: string) => setForm(f => ({ ...f, [key]: val }));

  const genererCodeInterne = async () => {
    if (profile?.boutique_id) {
      const { data } = await supabase.rpc('generate_code_interne', { p_boutique_id: profile.boutique_id });
      if (data) {
        setForm(f => ({ ...f, code_interne: data }));
        return;
      }
    }
    const code = 'INT-' + Math.floor(100000 + Math.random() * 900000);
    setForm(f => ({ ...f, code_interne: code }));
  };

  const handleBarcodeScan = (scannedCode: string) => {
    setScanActive(false);
    setForm(f => ({ ...f, code_barre: scannedCode }));
  };

  // Calculs automatiques bidirectionnels (Carton ↔ Unité)
  const handlePrixAchatCartonChange = (val: string) => {
    const pAchatCarton = parseFloat(val);
    const cont = parseFloat(form.contenance);
    
    setForm(f => {
      const next = { ...f, prix_achat_carton: val };
      if (!isNaN(pAchatCarton) && pAchatCarton > 0 && !isNaN(cont) && cont > 0) {
        next.prix_achat = String(Math.round(pAchatCarton / cont));
      }
      return next;
    });
  };

  const handlePrixCartonChange = (val: string) => {
    const pCarton = parseFloat(val);
    const cont = parseFloat(form.contenance);
    
    setForm(f => {
      const next = { ...f, prix_carton: val };
      if (!isNaN(pCarton) && pCarton > 0 && !isNaN(cont) && cont > 0) {
        next.prix = String(Math.round(pCarton / cont));
      }
      return next;
    });
  };

  const handleContenanceChange = (val: string) => {
    const cont = parseFloat(val);
    
    setForm(f => {
      const pAchatCarton = parseFloat(f.prix_achat_carton);
      const pCarton = parseFloat(f.prix_carton);
      const stockCarton = parseFloat(f.stock_carton);

      const next = { ...f, contenance: val };
      if (!isNaN(cont) && cont > 0) {
        if (!isNaN(pAchatCarton) && pAchatCarton > 0) {
          next.prix_achat = String(Math.round(pAchatCarton / cont));
        }
        if (!isNaN(pCarton) && pCarton > 0) {
          next.prix = String(Math.round(pCarton / cont));
        }
        if (!isNaN(stockCarton) && stockCarton > 0) {
          next.stock = String(Math.round(stockCarton * cont));
        }
      }
      return next;
    });
  };

  const handlePrixAchatUnitaireChange = (val: string) => {
    const pAchatUnit = parseFloat(val);
    const cont = parseFloat(form.contenance);

    setForm(f => {
      const next = { ...f, prix_achat: val };
      if (!isNaN(pAchatUnit) && pAchatUnit > 0 && !isNaN(cont) && cont > 0) {
        next.prix_achat_carton = String(Math.round(pAchatUnit * cont));
      }
      return next;
    });
  };

  const handleStockCartonChange = (val: string) => {
    const stockCarton = parseFloat(val);
    const cont = parseFloat(form.contenance);

    setForm(f => {
      const next = { ...f, stock_carton: val };
      if (!isNaN(stockCarton) && stockCarton >= 0 && !isNaN(cont) && cont > 0) {
        next.stock = String(Math.round(stockCarton * cont));
      } else if (!val) {
        next.stock = '0';
      }
      return next;
    });
  };

  // Calcul de la marge et du bénéfice estimé
  const pVente = parseFloat(form.prix) || 0;
  const pAchat = parseFloat(form.prix_achat) || 0;
  const beneficeUnitaire = pVente > 0 ? pVente - pAchat : 0;
  const tauxMarge = pVente > 0 && pAchat > 0 ? Math.round((beneficeUnitaire / pVente) * 100) : 0;

  const handleSave = async () => {
    if (!form.nom.trim()) { Alert.alert('Erreur', 'Le nom du produit est obligatoire'); return; }
    if (!form.prix || isNaN(Number(form.prix)) || Number(form.prix) <= 0) {
      Alert.alert('Erreur', 'Le prix de vente doit être supérieur à 0'); return;
    }
    if (!profile?.boutique_id) { Alert.alert('Erreur', 'Aucune boutique associée'); return; }

    setSaving(true);
    let codeInterneFinal = form.code_interne;
    if (!codeInterneFinal) {
      const { data: codeRpc } = await supabase.rpc('generate_code_interne', { p_boutique_id: profile.boutique_id });
      codeInterneFinal = codeRpc || ('INT-' + Math.floor(100000 + Math.random() * 900000));
    }

    const quantiteMinimaVal = parseFloat(form.quantite_minima) > 0 ? parseFloat(form.quantite_minima) : 1;

    const { data, error } = await supabase.from('produits').insert([{
      boutique_id: profile.boutique_id,
      nom: form.nom.trim(),
      categorie: form.categorie.trim() || null,
      prix: parseFloat(form.prix),
      prix_achat: parseFloat(form.prix_achat) || 0,
      prix_carton: form.hasConditionnement && parseFloat(form.prix_carton) > 0 ? parseFloat(form.prix_carton) : null,
      unite: form.unite,
      format_unite: form.format_unite.trim() || null,
      contenance: form.hasConditionnement && parseFloat(form.contenance) > 1 ? parseFloat(form.contenance) : null,
      vendu_au_detail: form.hasConditionnement ? form.vendu_au_detail : true,
      quantite_minima: quantiteMinimaVal,
      stock: parseFloat(form.stock) || 0,
      seuil_alerte: parseFloat(form.seuil_alerte) >= 0 ? parseFloat(form.seuil_alerte) : 5,
      code_barre: form.code_barre.trim() || null,
      code_interne: codeInterneFinal,
    }]).select().single();

    if (error) {
      setSaving(false);
      Alert.alert('Erreur lors de la création', error.message);
      return;
    }

    if (parseFloat(form.stock) > 0 && data) {
      await supabase.from('mouvements_stock').insert({
        boutique_id: profile.boutique_id,
        produit_id: data.id,
        type: 'entree',
        quantite: parseFloat(form.stock),
        motif: 'Stock initial',
        effectue_par: profile.id,
      });
    }
    setSaving(false);
    router.replace(`/produit/${data?.id}`);
  };

  const topPadding = Platform.OS === 'ios' ? 8 : (insets.top > 0 ? insets.top + 4 : 12);

  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1 }}>
      <SafeAreaView style={styles.container}>
        <View style={[styles.navBar, { paddingTop: topPadding }]}>
          <TouchableOpacity style={styles.backBtn} onPress={() => router.back()}>
            <Ionicons name="arrow-back" size={20} color={Colors.ink} />
          </TouchableOpacity>
          <Text style={styles.navTitle}>Nouveau produit</Text>
          <View style={{ width: 36 }} />
        </View>

        <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
          {/* Infos générales */}
          <View style={styles.card}>
            <View style={styles.field}>
              <Text style={styles.label}>NOM DU PRODUIT *</Text>
              <TextInput style={styles.input} value={form.nom} onChangeText={set('nom')} placeholder="Ex: Farine de blé 1kg, Nescafé..." placeholderTextColor={Colors.muted} />
            </View>
            <View style={styles.field}>
              <Text style={styles.label}>CATÉGORIE</Text>
              <TextInput style={styles.input} value={form.categorie} onChangeText={set('categorie')} placeholder="Sélectionner ou saisir" placeholderTextColor={Colors.muted} />
              <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginTop: 6 }}>
                <View style={styles.suggestions}>
                  {CATEGORIES_SUGGEREES.map(c => (
                    <TouchableOpacity key={c} style={[styles.suggPill, form.categorie === c && styles.suggPillActive]} onPress={() => set('categorie')(c)}>
                      <Text style={[styles.suggText, form.categorie === c && styles.suggTextActive]}>{c}</Text>
                    </TouchableOpacity>
                  ))}
                </View>
              </ScrollView>
            </View>
          </View>

          {/* Tarification & Configuration des Prix */}
          <View style={styles.card}>
            <Text style={styles.cardSectionTitle}>Tarification & Configuration des Prix</Text>
            
            {/* Unités de vente */}
            <View style={[styles.field, { marginBottom: 12 }]}>
              <Text style={styles.label}>UNITÉ DE MESURE DE RÉFÉRENCE</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginTop: 4 }}>
                <View style={styles.unitePillContainer}>
                  {UNITES.map(u => (
                    <TouchableOpacity
                      key={u.value}
                      style={[styles.uniteBadge, form.unite === u.value && styles.uniteBadgeActive]}
                      onPress={() => set('unite')(u.value)}
                    >
                      <Text style={[styles.uniteBadgeText, form.unite === u.value && styles.uniteBadgeTextActive]}>
                        {u.label}
                      </Text>
                    </TouchableOpacity>
                  ))}
                </View>
              </ScrollView>
            </View>

            {/* Format / Contenance Unitaire Standard (Masqué pour les unités qui représentent déjà la mesure exacte comme Kg, Litre, Mètre) */}
            {needsFormatUnite(form.unite) && (
              <View style={[styles.field, { marginBottom: 14 }]}>
                <Text style={styles.label}>FORMAT / CONTENANCE UNITAIRE STANDARD</Text>
                <TextInput
                  style={styles.input}
                  value={form.format_unite}
                  onChangeText={set('format_unite')}
                  placeholder="ex: 1,5 L, 50 cl, 1 kg, 33 cl..."
                  placeholderTextColor={Colors.muted}
                />
                <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginTop: 6 }}>
                  <View style={styles.suggestions}>
                    {(SUGGESTIONS_FORMAT[form.unite] || ['1,5 L', '1 L', '50 cl', '1 kg']).map(fmt => (
                      <TouchableOpacity
                        key={fmt}
                        style={[styles.suggPill, form.format_unite === fmt && styles.suggPillActive]}
                        onPress={() => set('format_unite')(fmt)}
                      >
                        <Text style={[styles.suggText, form.format_unite === fmt && styles.suggTextActive]}>{fmt}</Text>
                      </TouchableOpacity>
                    ))}
                  </View>
                </ScrollView>
              </View>
            )}

            {/* Quantité minimale / Portion pour unités fractionnables */}
            {UNITES_FRACTIONNABLES.has(form.unite) && (
              <View style={[styles.field, { backgroundColor: '#F8FAFC', padding: 12, borderRadius: Radius.md, borderWidth: 1, borderColor: '#E2E8F0', marginBottom: 12 }]}>
                <Text style={styles.label}>QUANTITÉ MINIMALE DE VENTE / PORTION ({form.unite.toUpperCase()})</Text>
                <TextInput
                  style={[styles.input, { backgroundColor: '#FFF' }]}
                  value={form.quantite_minima}
                  onChangeText={set('quantite_minima')}
                  placeholder="Par défaut : 1 (ex: 50 pour une portion de 50g)"
                  placeholderTextColor={Colors.muted}
                  keyboardType="numeric"
                />
                <Text style={{ fontFamily: 'Inter_400Regular', fontSize: 11, color: Colors.inkSoft, marginTop: 4 }}>
                  💡 <Text style={{ fontFamily: 'Inter_600SemiBold' }}>Exemple :</Text> Si vous vendez les épices par dose de 50g, saisissez <Text style={{ fontFamily: 'IBMPlexMono_700Bold' }}>50</Text>. Le prix d'achat et le prix de vente s'appliqueront à cette portion. Si laissé vide, la valeur par défaut est 1 {form.unite}.
                </Text>
              </View>
            )}

            {/* 1. Switch Vente en Carton / Pack */}
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', backgroundColor: Colors.surfaceContainerHigh, borderWidth: 1, borderColor: Colors.line, padding: 12, borderRadius: Radius.md, marginBottom: 12 }}>
              <View style={{ flex: 1, marginRight: 8 }}>
                <Text style={{ fontFamily: 'Inter_700Bold', fontSize: 14, color: Colors.ink }}>📦 Vente en Carton / Pack / Casier ?</Text>
                <Text style={{ fontFamily: 'Inter_400Regular', fontSize: 12, color: Colors.muted, marginTop: 2 }}>
                  Activez si vous achetez ou vendez ce produit par carton / pack complet.
                </Text>
              </View>
              <Switch
                value={form.hasConditionnement}
                onValueChange={(v: boolean) => setForm(f => ({ ...f, hasConditionnement: v }))}
                trackColor={{ false: '#CBD5E1', true: Colors.marigold }}
                thumbColor="#FFFFFF"
                ios_backgroundColor="#CBD5E1"
              />
            </View>

            {/* 2. SI CARTON ACTIVÉ : PRIX CARTON EN PREMIER AVEC DESIGN SLEEK */}
            {form.hasConditionnement && (
              <View style={{ backgroundColor: Colors.surfaceContainerLow, borderWidth: 1, borderColor: Colors.line, padding: 14, borderRadius: Radius.md, gap: 12, marginBottom: 14 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                  <Ionicons name="cube-outline" size={18} color={Colors.marigold} />
                  <Text style={{ fontFamily: 'SpaceGrotesk_700Bold', fontSize: 14, color: Colors.ink }}>
                    Configuration du Carton / Pack
                  </Text>
                </View>

                <View style={styles.field}>
                  <Text style={styles.label}>CONTENANCE DU CARTON (NBRE D'UNITÉS DEDANS) *</Text>
                  <TextInput
                    style={[styles.input, { backgroundColor: '#FFF' }]}
                    value={form.contenance}
                    onChangeText={handleContenanceChange}
                    placeholder="ex: 24 (bouteilles/pièces dans 1 carton)"
                    placeholderTextColor={Colors.muted}
                    keyboardType="numeric"
                  />
                </View>

                <View style={{ flexDirection: 'row', gap: 12 }}>
                  <View style={[styles.field, { flex: 1 }]}>
                    <Text style={styles.label}>PRIX D'ACHAT CARTON</Text>
                    <View style={styles.priceRow}>
                      <TextInput
                        style={[styles.input, { flex: 1, borderTopRightRadius: 0, borderBottomRightRadius: 0, borderRightWidth: 0, backgroundColor: '#FFF' }]}
                        value={form.prix_achat_carton}
                        onChangeText={handlePrixAchatCartonChange}
                        placeholder="ex: 9600"
                        placeholderTextColor={Colors.muted}
                        keyboardType="numeric"
                      />
                      <View style={styles.deviseTag}><Text style={styles.deviseText}>{deviseSymbole}</Text></View>
                    </View>
                  </View>

                  <View style={[styles.field, { flex: 1 }]}>
                    <Text style={styles.label}>PRIX DE VENTE CARTON *</Text>
                    <View style={styles.priceRow}>
                      <TextInput
                        style={[styles.input, { flex: 1, borderTopRightRadius: 0, borderBottomRightRadius: 0, borderRightWidth: 0, backgroundColor: '#FFF' }]}
                        value={form.prix_carton}
                        onChangeText={handlePrixCartonChange}
                        placeholder="ex: 12000"
                        placeholderTextColor={Colors.muted}
                        keyboardType="numeric"
                      />
                      <View style={styles.deviseTag}><Text style={styles.deviseText}>{deviseSymbole}</Text></View>
                    </View>
                  </View>
                </View>
              </View>
            )}

            {/* 3. TARIFICATION À L'UNITÉ (DÉTAIL) */}
            <Text style={{ fontFamily: 'SpaceGrotesk_700Bold', fontSize: 14, color: Colors.ink, marginBottom: 8 }}>
              🍾 Tarification à l'Unité ({form.unite.toUpperCase()})
            </Text>

            <View style={{ flexDirection: 'row', gap: 12 }}>
              <View style={[styles.field, { flex: 1 }]}>
                <Text style={styles.label}>PRIX D'ACHAT UNITAIRE</Text>
                <View style={styles.priceRow}>
                  <TextInput
                    style={[styles.input, { flex: 1, borderTopRightRadius: 0, borderBottomRightRadius: 0, borderRightWidth: 0 }]}
                    value={form.prix_achat}
                    onChangeText={handlePrixAchatUnitaireChange}
                    placeholder="0"
                    placeholderTextColor={Colors.muted}
                    keyboardType="numeric"
                  />
                  <View style={styles.deviseTag}><Text style={styles.deviseText}>{deviseSymbole}</Text></View>
                </View>
                <Text style={{ fontFamily: 'Inter_400Regular', fontSize: 10, color: Colors.muted, marginTop: 2 }}>
                  💡 Ou coût de fabrication / conception si vous fabriquez vous-même.
                </Text>
              </View>

              <View style={[styles.field, { flex: 1 }]}>
                <Text style={styles.label}>PRIX DE VENTE UNITAIRE *</Text>
                <View style={styles.priceRow}>
                  <TextInput
                    style={[styles.input, { flex: 1, borderTopRightRadius: 0, borderBottomRightRadius: 0, borderRightWidth: 0 }]}
                    value={form.prix}
                    onChangeText={set('prix')}
                    placeholder="0"
                    placeholderTextColor={Colors.muted}
                    keyboardType="numeric"
                  />
                  <View style={styles.deviseTag}><Text style={styles.deviseText}>{deviseSymbole}</Text></View>
                </View>
              </View>
            </View>

            {/* Switch Vente au détail si Carton activé */}
            {form.hasConditionnement && (
              <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', backgroundColor: Colors.surfaceContainerHigh, borderWidth: 1, borderColor: Colors.line, padding: 12, borderRadius: Radius.md, marginTop: 10 }}>
                <View style={{ flex: 1, marginRight: 8 }}>
                  <Text style={{ fontFamily: 'Inter_600SemiBold', fontSize: 13, color: Colors.ink }}>
                    Autoriser la vente au détail (à l'unité) ?
                  </Text>
                  <Text style={{ fontFamily: 'Inter_400Regular', fontSize: 11, color: Colors.muted, marginTop: 2 }}>
                    {form.vendu_au_detail
                      ? 'Oui : Peut être vendu par carton OU à la bouteille/pièce.'
                      : 'Non : Ce produit ne peut être vendu QUE par carton entier.'}
                  </Text>
                </View>
                <Switch
                  value={form.vendu_au_detail}
                  onValueChange={(v: boolean) => setForm(f => ({ ...f, vendu_au_detail: v }))}
                  trackColor={{ false: '#CBD5E1', true: '#10B981' }}
                  thumbColor="#FFFFFF"
                  ios_backgroundColor="#CBD5E1"
                />
              </View>
            )}

            {/* Calculateur de bénéfice unitaire en direct */}
            {pVente > 0 && (
              <View style={[styles.marginCard, { marginTop: 12 }, beneficeUnitaire < 0 && styles.marginCardNegative]}>
                <View style={styles.marginRow}>
                  <Ionicons
                    name={beneficeUnitaire >= 0 ? "trending-up" : "trending-down"}
                    size={20}
                    color={beneficeUnitaire >= 0 ? Colors.marketGreen : Colors.alert}
                  />
                  <View style={{ flex: 1 }}>
                    <Text style={styles.marginLabel}>
                      {beneficeUnitaire >= 0 ? 'BÉNÉFICE ESTIMÉ PAR UNITÉ' : 'ATTENTION : VENTE À PERTE'}
                    </Text>
                    <Text style={[styles.marginValue, beneficeUnitaire < 0 && { color: Colors.alert }]}>
                      {beneficeUnitaire >= 0 ? '+' : ''}{formatMontant(beneficeUnitaire, devise)}
                      {tauxMarge > 0 && ` (${tauxMarge}% de marge)`}
                    </Text>
                  </View>
                </View>
              </View>
            )}

            {/* Stock Initial & Seuil d'Alerte */}
            <View style={{ flexDirection: 'row', gap: 12 }}>
              {form.hasConditionnement ? (
                <View style={[styles.field, { flex: 1 }]}>
                  <Text style={styles.label}>STOCK INITIAL (EN CARTONS)</Text>
                  <TextInput
                    style={styles.input}
                    value={form.stock_carton}
                    onChangeText={handleStockCartonChange}
                    placeholder="ex: 10 (cartons)"
                    placeholderTextColor={Colors.muted}
                    keyboardType="numeric"
                  />
                  {!!form.stock && parseFloat(form.stock) > 0 && (
                    <Text style={{ fontFamily: 'Inter_600SemiBold', fontSize: 11, color: Colors.marketGreen, marginTop: 4 }}>
                      = {form.stock} {form.unite}s au total
                    </Text>
                  )}
                </View>
              ) : (
                <View style={[styles.field, { flex: 1 }]}>
                  <Text style={styles.label}>STOCK INITIAL ({form.unite.toUpperCase()}S)</Text>
                  <TextInput style={styles.input} value={form.stock} onChangeText={set('stock')} placeholder="0" placeholderTextColor={Colors.muted} keyboardType="numeric" />
                </View>
              )}

              <View style={[styles.field, { flex: 1 }]}>
                <Text style={styles.label}>SEUIL D'ALERTE ({form.unite.toUpperCase()}S)</Text>
                <TextInput style={styles.input} value={form.seuil_alerte} onChangeText={set('seuil_alerte')} placeholder="5" placeholderTextColor={Colors.muted} keyboardType="numeric" />
              </View>
            </View>
          </View>

          {/* Code-barre / Code interne avec scanner direct */}
          <View style={styles.card}>
            <View style={styles.codeBannerRow}>
              <Ionicons name="barcode-outline" size={24} color={Colors.inkSoft} />
              <View style={{ flex: 1 }}>
                <Text style={styles.codeBannerTitle}>Code-barre ou QR Code</Text>
                <Text style={styles.codeBannerSub}>Scannez l'emballage pour enregistrer automatiquement le code-barres.</Text>
              </View>
            </View>

            <TouchableOpacity style={styles.scanBtn} onPress={() => setScanActive(true)}>
              <Ionicons name="scan-outline" size={20} color={Colors.ink} />
              <Text style={styles.scanBtnText}>
                {form.code_barre ? 'Re-scanner le code-barres' : 'Scannez avec l\'appareil photo'}
              </Text>
            </TouchableOpacity>

            <Modal visible={scanActive} animationType="slide" onRequestClose={() => setScanActive(false)}>
              <SafeAreaView style={{ flex: 1, backgroundColor: '#000' }}>
                <ScannerView onScan={handleBarcodeScan} onClose={() => setScanActive(false)} />
              </SafeAreaView>
            </Modal>

            <View style={styles.field}>
              <Text style={styles.label}>CODE-BARRE SAISI OU SCANNÉ</Text>
              <TextInput style={styles.input} value={form.code_barre} onChangeText={set('code_barre')} placeholder="Scanner ou saisir manuellement" placeholderTextColor={Colors.muted} keyboardType="numeric" />
            </View>

            <View style={styles.field}>
              <Text style={styles.label}>CODE INTERNE (généré si vide)</Text>
              <View style={styles.codeRow}>
                <TextInput style={[styles.input, { flex: 1 }]} value={form.code_interne} placeholder="Aucun code" placeholderTextColor={Colors.muted} editable={false} />
                <TouchableOpacity style={styles.genBtn} onPress={genererCodeInterne}>
                  <Ionicons name="refresh" size={16} color={Colors.ink} />
                  <Text style={styles.genBtnText}>Générer</Text>
                </TouchableOpacity>
              </View>
            </View>
          </View>

          <TouchableOpacity style={styles.btnSave} onPress={handleSave} disabled={saving}>
            {saving ? <ActivityIndicator color={Colors.ink} /> : (
              <>
                <Ionicons name="checkmark" size={22} color={Colors.ink} />
                <Text style={styles.btnSaveText}>Enregistrer le produit</Text>
              </>
            )}
          </TouchableOpacity>
        </ScrollView>
      </SafeAreaView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.paper },
  navBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: Spacing.marginPage, paddingBottom: 12, borderBottomWidth: 1, borderBottomColor: Colors.line, backgroundColor: Colors.surfaceContainerLowest },
  backBtn: { width: 36, height: 36, borderRadius: Radius.full, alignItems: 'center', justifyContent: 'center' },
  navTitle: { fontFamily: 'Inter_700Bold', fontSize: 18, color: Colors.ink },
  scroll: { padding: Spacing.marginPage, gap: 16, paddingBottom: 80 },
  card: { backgroundColor: Colors.surfaceContainerLowest, borderWidth: 1, borderColor: Colors.line, borderRadius: Radius.lg, padding: 16, gap: 14 },
  cardHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  cardSectionTitle: { fontFamily: 'Inter_700Bold', fontSize: 15, color: Colors.ink },
  field: { gap: 6 },
  label: { fontFamily: 'IBMPlexMono_600SemiBold', fontSize: 10, letterSpacing: 0.8, color: Colors.muted, textTransform: 'uppercase' },
  input: { height: 46, borderWidth: 1, borderColor: Colors.line, borderRadius: Radius.md, paddingHorizontal: 12, fontFamily: 'Inter_400Regular', fontSize: 14, color: Colors.ink, backgroundColor: Colors.paper },
  suggestions: { flexDirection: 'row', gap: 6 },
  suggPill: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: Radius.full, backgroundColor: Colors.surfaceContainerHigh, borderWidth: 1, borderColor: Colors.line },
  suggPillActive: { backgroundColor: Colors.ink, borderColor: Colors.ink },
  suggText: { fontFamily: 'Inter_400Regular', fontSize: 12, color: Colors.inkSoft },
  suggTextActive: { color: Colors.marigold, fontFamily: 'Inter_600SemiBold' },
  priceRow: { flexDirection: 'row', alignItems: 'center' },
  deviseTag: { height: 46, backgroundColor: Colors.surfaceContainerHigh, borderTopRightRadius: Radius.md, borderBottomRightRadius: Radius.md, borderWidth: 1, borderColor: Colors.line, borderLeftWidth: 0, justifyContent: 'center', alignItems: 'center', paddingHorizontal: 8, minWidth: 34 },
  deviseText: { fontFamily: 'Inter_700Bold', fontSize: 13, color: Colors.inkSoft },
  marginCard: { backgroundColor: 'rgba(47, 125, 92, 0.08)', borderRadius: Radius.md, padding: 12, borderWidth: 1, borderColor: 'rgba(47, 125, 92, 0.2)' },
  marginCardNegative: { backgroundColor: 'rgba(193, 68, 60, 0.08)', borderColor: 'rgba(193, 68, 60, 0.2)' },
  marginRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  marginLabel: { fontFamily: 'IBMPlexMono_600SemiBold', fontSize: 10, letterSpacing: 0.5, color: Colors.muted, textTransform: 'uppercase' },
  marginValue: { fontFamily: 'IBMPlexMono_700Bold', fontSize: 14, color: Colors.marketGreen, marginTop: 2 },
  unitePillContainer: { flexDirection: 'row', gap: 8, paddingVertical: 2 },
  uniteBadge: { paddingHorizontal: 16, paddingVertical: 10, borderRadius: Radius.md, borderWidth: 1, borderColor: Colors.line, backgroundColor: Colors.paper, minWidth: 70, alignItems: 'center' },
  uniteBadgeActive: { backgroundColor: Colors.ink, borderColor: Colors.ink },
  uniteBadgeText: { fontFamily: 'Inter_600SemiBold', fontSize: 13, color: Colors.inkSoft },
  uniteBadgeTextActive: { color: Colors.marigold, fontFamily: 'Inter_700Bold' },
  codeBannerRow: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: Colors.surfaceContainerHigh, padding: 12, borderRadius: Radius.md },
  codeBannerTitle: { fontFamily: 'Inter_600SemiBold', fontSize: 13, color: Colors.ink },
  codeBannerSub: { fontFamily: 'Inter_400Regular', fontSize: 11, color: Colors.muted, marginTop: 2 },
  scanBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, height: 46, backgroundColor: Colors.marigold, borderRadius: Radius.md, marginVertical: 4 },
  scanBtnText: { fontFamily: 'Inter_700Bold', fontSize: 13, color: Colors.ink },
  codeRow: { flexDirection: 'row', gap: 8, alignItems: 'center' },
  genBtn: { height: 46, flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: Colors.surfaceContainerHigh, borderRadius: Radius.md, paddingHorizontal: 14, borderWidth: 1, borderColor: Colors.line },
  genBtnText: { fontFamily: 'Inter_600SemiBold', fontSize: 12, color: Colors.ink },
  btnSave: { height: 52, backgroundColor: Colors.marigold, borderRadius: Radius.lg, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, marginTop: 8 },
  btnSaveText: { fontFamily: 'Inter_700Bold', fontSize: 16, color: Colors.ink },
});
