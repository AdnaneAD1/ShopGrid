import React, { useState, useEffect } from 'react';
import {
  View, Text, TextInput, TouchableOpacity, ScrollView,
  StyleSheet, Alert, ActivityIndicator, SafeAreaView, Platform, KeyboardAvoidingView, Switch,
  Image
} from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as ImagePicker from 'expo-image-picker';
import * as DocumentPicker from 'expo-document-picker';
import { supabase } from '@/lib/supabase';
import { Colors, Spacing, Radius, formatMontant } from '@/lib/colors';
import { useAuth } from '@/src/context/AuthContext';
import { useRealtime } from '@/src/context/RealtimeContext';
import type { Produit } from '@/lib/database.types';

export default function EntreeStockScreen() {
  const insets = useSafeAreaInsets();
  const { produitId } = useLocalSearchParams<{ produitId?: string }>();
  const { profile, boutique } = useAuth();
  const { stockRefreshSignal } = useRealtime();
  const [produit, setProduit] = useState<Produit | null>(null);

  useEffect(() => {
    if (produit?.id) {
      supabase.from('produits').select('*').eq('id', produit.id).single().then(({ data }) => {
        if (data) setProduit(data);
      });
    }
  }, [stockRefreshSignal]);
  const [quantite, setQuantite] = useState('');
  const [modeEntree, setModeEntree] = useState<'unite' | 'carton'>('unite');
  const [motif, setMotif] = useState('Réapprovisionnement');
  const [prixAchat, setPrixAchat] = useState('');
  const [prixVente, setPrixVente] = useState('');
  const [changerPrix, setChangerPrix] = useState(false);
  const [search, setSearch] = useState('');
  const [searchResults, setSearchResults] = useState<Produit[]>([]);
  const [saving, setSaving] = useState(false);

  // Sortie de caisse automatique & Preuve
  const [deduireCaisse, setDeduireCaisse] = useState(false);
  const [coutTotalCaisse, setCoutTotalCaisse] = useState('');
  const [modePaiementCaisse, setModePaiementCaisse] = useState<'especes' | 'momo'>('especes');
  const [preuveRestockUri, setPreuveRestockUri] = useState<string | null>(null);
  const [preuveRestockName, setPreuveRestockName] = useState<string | null>(null);
  const [preuveRestockType, setPreuveRestockType] = useState<'image' | 'pdf' | null>(null);

  const devise = boutique?.devise === 'XOF' ? 'FCFA' : (boutique?.devise ?? 'FCFA');

  const selectProduit = (p: Produit) => {
    setProduit(p);
    setPrixAchat(p.prix_achat ? String(p.prix_achat) : '');
    setPrixVente(p.prix ? String(p.prix) : '');
    setSearch('');
    setSearchResults([]);
  };

  useEffect(() => {
    if (produitId && profile?.boutique_id) {
      supabase.from('produits').select('*').eq('id', produitId).single().then(({ data }) => {
        if (data) selectProduit(data);
      });
    }
  }, [produitId, profile?.boutique_id]);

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

  const handlePrixAchatChange = (val: string) => {
    setPrixAchat(val);
    const newCout = parseFloat(val);
    if (!isNaN(newCout) && newCout > 0 && produit && produit.prix_achat && produit.prix_achat > 0 && produit.prix > produit.prix_achat) {
      const ratioMarge = produit.prix / produit.prix_achat;
      const nouveauPrixVenteSuggere = Math.round(newCout * ratioMarge);
      setPrixVente(String(nouveauPrixVenteSuggere));
    }
  };

  // Calcul automatique du coût total du réapprovisionnement
  useEffect(() => {
    if (!produit || !quantite || parseFloat(quantite) <= 0) return;
    const inputQty = parseFloat(quantite);
    const costUnit = changerPrix && prixAchat ? parseFloat(prixAchat) : (produit.prix_achat ?? 0);
    
    if (costUnit > 0) {
      const hasCarton = produit.contenance && produit.contenance > 1;
      const totalUnits = (hasCarton && modeEntree === 'carton') ? inputQty * produit.contenance! : inputQty;
      const totalCalculatedCost = Math.round(totalUnits * costUnit);
      setCoutTotalCaisse(String(totalCalculatedCost));
    }
  }, [quantite, modeEntree, prixAchat, changerPrix, produit]);

  const handlePickPreuveRestock = () => {
    Alert.alert(
      'Joindre un bon / reçu de livraison',
      'Choisissez le mode d\'ajout de la preuve :',
      [
        {
          text: '📷 Prendre une photo du bon',
          onPress: async () => {
            try {
              const perm = await ImagePicker.requestCameraPermissionsAsync();
              if (!perm.granted) {
                Alert.alert('Permission requise', 'Accès appareil photo nécessaire.');
                return;
              }
              const res = await ImagePicker.launchCameraAsync({ quality: 0.7, base64: true });
              if (!res.canceled && res.assets[0]) {
                const asset = res.assets[0];
                const b64 = asset.base64 ? `data:image/jpeg;base64,${asset.base64}` : asset.uri;
                setPreuveRestockUri(b64);
                setPreuveRestockName('Bon_Livraison.jpg');
                setPreuveRestockType('image');
              }
            } catch (err) { console.error(err); }
          },
        },
        {
          text: '🖼️ Choisir une image',
          onPress: async () => {
            try {
              const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.7, base64: true });
              if (!res.canceled && res.assets[0]) {
                const asset = res.assets[0];
                const b64 = asset.base64 ? `data:${asset.mimeType || 'image/jpeg'};base64,${asset.base64}` : asset.uri;
                setPreuveRestockUri(b64);
                setPreuveRestockName(asset.fileName || 'Facture_Fournisseur.jpg');
                setPreuveRestockType('image');
              }
            } catch (err) { console.error(err); }
          },
        },
        {
          text: '📄 Choisir un PDF',
          onPress: async () => {
            try {
              const res = await DocumentPicker.getDocumentAsync({ type: ['application/pdf', 'image/*'], copyToCacheDirectory: true });
              if (!res.canceled && res.assets[0]) {
                const asset = res.assets[0];
                setPreuveRestockUri(asset.uri);
                setPreuveRestockName(asset.name || 'Facture.pdf');
                setPreuveRestockType(asset.mimeType?.includes('pdf') || asset.name.endsWith('.pdf') ? 'pdf' : 'image');
              }
            } catch (err) { console.error(err); }
          },
        },
        { text: 'Annuler', style: 'cancel' },
      ]
    );
  };

  const handleSave = async () => {
    if (!produit || !quantite || parseFloat(quantite) <= 0) { Alert.alert('Erreur', 'Sélectionnez un produit et une quantité valide'); return; }
    if (!profile?.boutique_id) return;
    setSaving(true);
    const inputQty = parseFloat(quantite);
    const hasCarton = produit.contenance && produit.contenance > 1;
    const qtyUnits = (hasCarton && modeEntree === 'carton') ? inputQty * produit.contenance! : inputQty;

    const newPrixAchat = changerPrix && prixAchat !== '' ? parseFloat(prixAchat) : (produit.prix_achat ?? 0);
    const newPrixVente = changerPrix && prixVente !== '' ? parseFloat(prixVente) : produit.prix;

    const motifFinal = (hasCarton && modeEntree === 'carton')
      ? `${motif} (${inputQty} carton${inputQty > 1 ? 's' : ''} = ${qtyUnits} ${produit.unite}s)`
      : motif;

    const coutTotalNum = parseFloat(coutTotalCaisse);

    // 0. VÉRIFICATION DU SOLDE DE CAISSE EN PREMIER (AVANT TOUTE MODIFICATION DE STOCK)
    if (deduireCaisse && coutTotalNum > 0) {
      const [ventesRes, depensesRes, paiementsRes] = await Promise.all([
        supabase.from('ventes').select('total').eq('boutique_id', profile.boutique_id).eq('annulee', false).eq('mode_paiement', modePaiementCaisse),
        supabase.from('depenses').select('montant').eq('boutique_id', profile.boutique_id).eq('mode_paiement', modePaiementCaisse),
        supabase.from('paiements_reliquats').select('montant, mode_paiement, reliquat:reliquats_clients!inner(boutique_id, type)').eq('reliquat.boutique_id', profile.boutique_id),
      ]);
      const totalCaMode = (ventesRes.data ?? []).reduce((s, v) => s + v.total, 0);
      const totalDepMode = (depensesRes.data ?? []).reduce((s, d) => s + d.montant, 0);
      
      const acomptesMode = (paiementsRes.data ?? []).filter((pr: any) => {
        if (pr.reliquat?.type !== 'dette_client') return false;
        if (modePaiementCaisse === 'momo') return pr.mode_paiement === 'momo';
        return pr.mode_paiement !== 'momo';
      }).reduce((s, pr) => s + (pr.montant || 0), 0);

      const soldeModeDispo = (totalCaMode + acomptesMode) - totalDepMode;

      if (coutTotalNum > soldeModeDispo) {
        const labelMode = modePaiementCaisse === 'especes' ? 'caisse Espèces' : 'caisse Mobile Money';
        Alert.alert(
          '⛔ Fonds insuffisants en caisse',
          `Le solde disponible sur la ${labelMode} est de ${formatMontant(soldeModeDispo, devise)}.\n\nLe réapprovisionnement a été ANNULÉ car la caisse ne contient pas les ${formatMontant(coutTotalNum, devise)} nécessaires.`
        );
        setSaving(false);
        return;
      }
    }

    // 1. Enregistrer le mouvement de stock avec l'historique du prix d'achat
    const { error: errorMvt } = await supabase.from('mouvements_stock').insert({
      boutique_id: profile.boutique_id,
      produit_id: produit.id,
      type: 'entree',
      quantite: qtyUnits,
      motif: changerPrix ? `${motifFinal} (Prix mis à jour)` : motifFinal,
      effectue_par: profile.id,
      prix_achat_unitaire: newPrixAchat,
    });

    if (errorMvt) {
      setSaving(false);
      Alert.alert('Erreur', errorMvt.message);
      return;
    }

    // 2. Mettre à jour le stock et éventuellement les prix du produit
    const updatePayload: Partial<Produit> = {
      stock: produit.stock + qtyUnits,
    };
    if (changerPrix) {
      if (parseFloat(prixAchat) >= 0) updatePayload.prix_achat = parseFloat(prixAchat);
      if (parseFloat(prixVente) > 0) updatePayload.prix = parseFloat(prixVente);
    }

    const { error: errorProd } = await supabase.from('produits').update(updatePayload).eq('id', produit.id);

    if (errorProd) { setSaving(false); Alert.alert('Erreur', errorProd.message); return; }

    // 3. Si l'option "Déduire de la caisse" est cochée, créer la dépense associée
    if (deduireCaisse && coutTotalNum > 0) {
      await supabase.from('depenses').insert({
        boutique_id: profile.boutique_id,
        montant: coutTotalNum,
        categorie: 'Réapprovisionnement',
        description: `Achat stock : ${produit.nom} (${motifFinal})`,
        mode_paiement: modePaiementCaisse,
        preuve_url: preuveRestockUri,
        enregistre_par: profile.id,
      });
    }

    setSaving(false);
    Alert.alert('Succès', `Stock mis à jour : +${qtyUnits} ${produit.unite}s (${produit.stock + qtyUnits} en tout)${deduireCaisse ? `\nSortie de caisse de ${formatMontant(parseFloat(coutTotalCaisse), devise)} enregistrée.` : ''}`, [{ text: 'OK', onPress: () => router.back() }]);
  };

  const topPadding = Platform.OS === 'ios' ? 8 : (insets.top > 0 ? insets.top + 4 : 12);

  return (
    <SafeAreaView style={styles.container}>
      <View style={[styles.navBar, { paddingTop: topPadding }]}>
        <TouchableOpacity style={styles.backBtn} onPress={() => router.back()}>
          <Ionicons name="arrow-back" size={20} color={Colors.ink} />
        </TouchableOpacity>
        <Text style={styles.navTitle}>Entrée de stock (Réappro visionnement)</Text>
        <View style={{ width: 36 }} />
      </View>

      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1 }}>
        <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
          {/* Sélection produit */}
          <View style={styles.card}>
            <Text style={styles.sectionTitle}>Produit à réapprovisionner</Text>
            {produit ? (
              <View style={styles.produitSelected}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.produitNom}>{produit.nom}</Text>
                  <Text style={styles.produitStock}>
                    Stock actuel : <Text style={{ fontFamily: 'IBMPlexMono_700Bold' }}>{produit.stock} {produit.unite}</Text>
                  </Text>
                  <Text style={styles.produitPrixCurrent}>
                    Coût actuel : {formatMontant(produit.prix_achat ?? 0, devise)} · Vente : {formatMontant(produit.prix, devise)}
                  </Text>
                </View>
                <TouchableOpacity onPress={() => setProduit(null)}>
                  <Ionicons name="close-circle" size={24} color={Colors.muted} />
                </TouchableOpacity>
              </View>
            ) : (
              <>
                <View style={styles.searchRow}>
                  <Ionicons name="search-outline" size={18} color={Colors.muted} />
                  <TextInput
                    style={styles.searchInput}
                    value={search}
                    onChangeText={handleSearch}
                    placeholder="Rechercher un produit..."
                    placeholderTextColor={Colors.muted}
                    autoFocus
                  />
                </View>
                {searchResults.map(p => (
                  <TouchableOpacity key={p.id} style={styles.searchResult} onPress={() => selectProduit(p)}>
                    <Text style={styles.searchResultNom}>{p.nom}</Text>
                    <Text style={styles.searchResultStock}>{p.stock} {p.unite} · {formatMontant(p.prix, devise)}</Text>
                  </TouchableOpacity>
                ))}
              </>
            )}
          </View>

          {produit && (
            <>
              {/* Quantité & Motif */}
              <View style={styles.card}>
                {produit.contenance && produit.contenance > 1 && (
                  <View style={{ marginBottom: 12 }}>
                    <Text style={styles.label}>UNITÉ DE SAISIE DE RÉAPPROVISIONNEMENT</Text>
                    <View style={{ flexDirection: 'row', gap: 8, marginTop: 6 }}>
                      <TouchableOpacity
                        style={[{ flex: 1, paddingVertical: 10, borderRadius: Radius.md, borderWidth: 1, borderColor: Colors.line, alignItems: 'center', backgroundColor: Colors.surfaceContainerHigh }, modeEntree === 'unite' && { backgroundColor: Colors.ink, borderColor: Colors.ink }]}
                        onPress={() => setModeEntree('unite')}
                      >
                        <Text style={[{ fontFamily: 'Inter_600SemiBold', fontSize: 13, color: Colors.ink }, modeEntree === 'unite' && { color: '#FFF' }]}>
                          🍾 {produit.unite.toUpperCase()}S
                        </Text>
                      </TouchableOpacity>
                      <TouchableOpacity
                        style={[{ flex: 1, paddingVertical: 10, borderRadius: Radius.md, borderWidth: 1, borderColor: Colors.line, alignItems: 'center', backgroundColor: Colors.surfaceContainerHigh }, modeEntree === 'carton' && { backgroundColor: Colors.ink, borderColor: Colors.ink }]}
                        onPress={() => setModeEntree('carton')}
                      >
                        <Text style={[{ fontFamily: 'Inter_600SemiBold', fontSize: 13, color: Colors.ink }, modeEntree === 'carton' && { color: '#FFF' }]}>
                          📦 CARTONS ({produit.contenance})
                        </Text>
                      </TouchableOpacity>
                    </View>
                  </View>
                )}

                <View style={styles.field}>
                  <Text style={styles.label}>
                    {modeEntree === 'carton' ? 'NOMBRE DE CARTONS À AJOUTER *' : `QUANTITÉ À AJOUTER EN STOCK (${produit.unite.toUpperCase()}S) *`}
                  </Text>
                  <TextInput
                    style={styles.input}
                    value={quantite}
                    onChangeText={setQuantite}
                    placeholder={modeEntree === 'carton' ? 'ex: 5' : 'ex: 50'}
                    placeholderTextColor={Colors.muted}
                    keyboardType="numeric"
                    autoFocus
                  />
                </View>
                <View style={styles.field}>
                  <Text style={styles.label}>MOTIF DE L'ENTRÉE</Text>
                  <TextInput
                    style={styles.input}
                    value={motif}
                    onChangeText={setMotif}
                    placeholder="ex: Arrivage fournisseur Akwa"
                    placeholderTextColor={Colors.muted}
                  />
                </View>
                {!!quantite && parseFloat(quantite) > 0 && (
                  <View style={styles.preview}>
                    {(() => {
                      const inputQty = parseFloat(quantite);
                      const addedUnits = modeEntree === 'carton' && produit.contenance ? inputQty * produit.contenance : inputQty;
                      const nouveauTotalUnits = produit.stock + addedUnits;
                      return (
                        <View style={{ gap: 2 }}>
                          {modeEntree === 'carton' && (
                            <Text style={{ fontFamily: 'Inter_600SemiBold', fontSize: 12, color: Colors.marigold }}>
                              💡 {inputQty} carton{inputQty > 1 ? 's' : ''} = +{addedUnits} {produit.unite}s ajoutées au stock
                            </Text>
                          )}
                          <Text style={styles.previewText}>
                            Nouveau stock : {produit.stock} → <Text style={styles.previewNew}>{nouveauTotalUnits} {produit.unite}s</Text>
                          </Text>
                        </View>
                      );
                    })()}
                  </View>
                )}
              </View>

              {/* Modification éventuelle du prix d'achat / vente */}
              <View style={styles.card}>
                <View style={styles.priceToggleRow}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.priceToggleTitle}>Le prix fournisseur a-t-il changé ?</Text>
                    <Text style={styles.priceToggleSub}>Activez si le coût d'achat ou le prix de vente varie pour cet arrivage.</Text>
                  </View>
                  <Switch
                    value={changerPrix}
                    onValueChange={setChangerPrix}
                    trackColor={{ false: Colors.line, true: Colors.marigold }}
                    thumbColor={Platform.OS === 'ios' ? '#FFF' : (changerPrix ? Colors.ink : '#F4F3F4')}
                  />
                </View>

                {changerPrix && (
                  <View style={styles.priceEditSection}>
                    <View style={{ flexDirection: 'row', gap: 12 }}>
                      <View style={[styles.field, { flex: 1 }]}>
                        <Text style={styles.label}>NOUVEAU PRIX D'ACHAT</Text>
                        <TextInput
                          style={styles.input}
                          value={prixAchat}
                          onChangeText={handlePrixAchatChange}
                          placeholder="0"
                          placeholderTextColor={Colors.muted}
                          keyboardType="numeric"
                        />
                      </View>
                      <View style={[styles.field, { flex: 1 }]}>
                        <Text style={styles.label}>NOUVEAU PRIX DE VENTE</Text>
                        <TextInput
                          style={styles.input}
                          value={prixVente}
                          onChangeText={setPrixVente}
                          placeholder="0"
                          placeholderTextColor={Colors.muted}
                          keyboardType="numeric"
                        />
                      </View>
                    </View>

                    {!!prixAchat && !!prixVente && parseFloat(prixVente) > parseFloat(prixAchat) && (
                      <View style={styles.marginUpdateBadge}>
                        <Ionicons name="sparkles" size={16} color={Colors.marketGreen} />
                        <Text style={styles.marginUpdateText}>
                          Nouvelle marge : +{formatMontant(parseFloat(prixVente) - parseFloat(prixAchat), devise)} par unité ({Math.round(((parseFloat(prixVente) - parseFloat(prixAchat)) / parseFloat(prixVente)) * 100)}%)
                        </Text>
                      </View>
                    )}
                  </View>
                )}
              </View>

              {/* Option Sortie de caisse */}
              <View style={[styles.card, deduireCaisse && { borderColor: Colors.marigold, backgroundColor: '#FFFBEB' }]}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                  <View style={{ flex: 1, paddingRight: 10 }}>
                    <Text style={{ fontFamily: 'Inter_700Bold', fontSize: 14, color: Colors.ink }}>
                      💸 Régler cet achat depuis la caisse
                    </Text>
                    <Text style={{ fontFamily: 'Inter_400Regular', fontSize: 12, color: Colors.muted, marginTop: 2 }}>
                      Enregistre automatiquement une sortie de caisse
                    </Text>
                  </View>
                  <Switch
                    value={deduireCaisse}
                    onValueChange={setDeduireCaisse}
                    trackColor={{ false: Colors.line, true: Colors.marigold }}
                    thumbColor={Platform.OS === 'ios' ? '#FFF' : (deduireCaisse ? Colors.ink : '#F4F3F4')}
                  />
                </View>

                {deduireCaisse && (
                  <View style={{ marginTop: 12, gap: 8 }}>
                    <Text style={{ fontFamily: 'Inter_600SemiBold', fontSize: 12, color: Colors.ink }}>
                      Mode de règlement *
                    </Text>
                    <View style={{ flexDirection: 'row', gap: 10 }}>
                      <TouchableOpacity
                        style={[
                          { flex: 1, paddingVertical: 10, borderRadius: Radius.md, borderWidth: 1, borderColor: Colors.line, alignItems: 'center', backgroundColor: '#FFF' },
                          modePaiementCaisse === 'especes' && { backgroundColor: '#0F172A', borderColor: '#0F172A' }
                        ]}
                        onPress={() => setModePaiementCaisse('especes')}
                      >
                        <Text style={[{ fontFamily: 'Inter_600SemiBold', fontSize: 13, color: Colors.ink }, modePaiementCaisse === 'especes' && { color: '#FFF' }]}>
                          💵 Caisse Espèces
                        </Text>
                      </TouchableOpacity>

                      <TouchableOpacity
                        style={[
                          { flex: 1, paddingVertical: 10, borderRadius: Radius.md, borderWidth: 1, borderColor: Colors.line, alignItems: 'center', backgroundColor: '#FFF' },
                          modePaiementCaisse === 'momo' && { backgroundColor: '#0F172A', borderColor: '#0F172A' }
                        ]}
                        onPress={() => setModePaiementCaisse('momo')}
                      >
                        <Text style={[{ fontFamily: 'Inter_600SemiBold', fontSize: 13, color: Colors.ink }, modePaiementCaisse === 'momo' && { color: '#FFF' }]}>
                          📱 Mobile Money
                        </Text>
                      </TouchableOpacity>
                    </View>

                    <Text style={{ fontFamily: 'Inter_600SemiBold', fontSize: 12, color: Colors.ink, marginTop: 4 }}>
                      Montant total retiré ({devise}) *
                    </Text>
                    <TextInput
                      style={[styles.input, { fontFamily: 'IBMPlexMono_700Bold', fontSize: 16, backgroundColor: '#FFF' }]}
                      value={coutTotalCaisse}
                      onChangeText={setCoutTotalCaisse}
                      placeholder="ex: 120 000"
                      placeholderTextColor={Colors.muted}
                      keyboardType="numeric"
                    />

                    {/* Preuve / Bon de livraison / Facture fournisseur */}
                    <Text style={{ fontFamily: 'Inter_600SemiBold', fontSize: 12, color: Colors.ink, marginTop: 4 }}>
                      Facture fournisseur / Bon de livraison (Optionnel)
                    </Text>
                    {preuveRestockUri ? (
                      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', backgroundColor: '#EFF6FF', borderWidth: 1, borderColor: '#93C5FD', borderRadius: Radius.md, paddingHorizontal: 12, height: 42 }}>
                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flex: 1 }}>
                          <Ionicons name={preuveRestockType === 'pdf' ? 'document-text-outline' : 'image-outline'} size={20} color="#2563EB" />
                          <Text style={{ fontFamily: 'Inter_600SemiBold', fontSize: 12, color: '#1E40AF', flex: 1 }} numberOfLines={1}>
                            {preuveRestockName || 'Facture jointe'}
                          </Text>
                        </View>
                        <TouchableOpacity onPress={() => { setPreuveRestockUri(null); setPreuveRestockName(null); setPreuveRestockType(null); }}>
                          <Ionicons name="close-circle" size={20} color="#EF4444" />
                        </TouchableOpacity>
                      </View>
                    ) : (
                      <TouchableOpacity style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, height: 42, borderRadius: Radius.md, borderWidth: 1, borderColor: '#CBD5E1', borderStyle: 'dashed', backgroundColor: '#FFF' }} onPress={handlePickPreuveRestock}>
                        <Ionicons name="attach-outline" size={18} color={Colors.ink} />
                        <Text style={{ fontFamily: 'Inter_600SemiBold', fontSize: 12, color: Colors.inkSoft }}>Joindre la photo du bon ou la facture PDF</Text>
                      </TouchableOpacity>
                    )}
                  </View>
                )}
              </View>
            </>
          )}

          <TouchableOpacity
            style={[styles.btnSave, (!produit || !quantite) && styles.btnDisabled]}
            onPress={handleSave}
            disabled={saving || !produit || !quantite}
          >
            {saving ? (
              <ActivityIndicator color={Colors.ink} />
            ) : (
              <>
                <Ionicons name="arrow-down-circle" size={22} color={Colors.ink} />
                <Text style={styles.btnSaveText}>Enregistrer l'entrée de stock</Text>
              </>
            )}
          </TouchableOpacity>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.paper },
  navBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: Spacing.marginPage, paddingBottom: 12, borderBottomWidth: 1, borderBottomColor: Colors.line, backgroundColor: Colors.surfaceContainerLowest },
  backBtn: { width: 36, height: 36, borderRadius: Radius.full, backgroundColor: Colors.surfaceContainerHigh, alignItems: 'center', justifyContent: 'center' },
  navTitle: { fontFamily: 'Inter_700Bold', fontSize: 16, color: Colors.ink },
  scroll: { padding: Spacing.marginPage, gap: 16, paddingBottom: 80 },
  card: { backgroundColor: Colors.surfaceContainerLowest, borderWidth: 1, borderColor: Colors.line, borderRadius: Radius.lg, padding: 16, gap: 14 },
  sectionTitle: { fontFamily: 'Inter_700Bold', fontSize: 15, color: Colors.ink },
  produitSelected: { flexDirection: 'row', alignItems: 'center', backgroundColor: Colors.surfaceContainerHigh, borderRadius: Radius.md, padding: 12 },
  produitNom: { fontFamily: 'Inter_700Bold', fontSize: 15, color: Colors.ink },
  produitStock: { fontFamily: 'IBMPlexMono_400Regular', fontSize: 12, color: Colors.inkSoft, marginTop: 2 },
  produitPrixCurrent: { fontFamily: 'IBMPlexMono_400Regular', fontSize: 11, color: Colors.muted, marginTop: 2 },
  searchRow: { flexDirection: 'row', alignItems: 'center', backgroundColor: Colors.surface, borderWidth: 1, borderColor: Colors.line, borderRadius: Radius.md, paddingHorizontal: 12, height: 44, gap: 8 },
  searchInput: { flex: 1, fontFamily: 'Inter_400Regular', fontSize: 14, color: Colors.ink },
  searchResult: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: Colors.line },
  searchResultNom: { fontFamily: 'Inter_600SemiBold', fontSize: 14, color: Colors.ink },
  searchResultStock: { fontFamily: 'IBMPlexMono_400Regular', fontSize: 12, color: Colors.muted },
  field: { gap: 6 },
  label: { fontFamily: 'IBMPlexMono_600SemiBold', fontSize: 10, letterSpacing: 0.8, color: Colors.muted, textTransform: 'uppercase' },
  input: { backgroundColor: Colors.surface, borderWidth: 1, borderColor: Colors.line, borderRadius: Radius.md, paddingHorizontal: 12, height: 46, fontFamily: 'Inter_400Regular', fontSize: 14, color: Colors.ink },
  preview: { backgroundColor: 'rgba(47, 125, 92, 0.08)', borderRadius: Radius.md, padding: 12, alignItems: 'center' },
  previewText: { fontFamily: 'IBMPlexMono_400Regular', fontSize: 14, color: Colors.inkSoft },
  previewNew: { fontFamily: 'IBMPlexMono_700Bold', color: Colors.marketGreen },
  priceToggleRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  priceToggleTitle: { fontFamily: 'Inter_600SemiBold', fontSize: 14, color: Colors.ink },
  priceToggleSub: { fontFamily: 'Inter_400Regular', fontSize: 11, color: Colors.muted, marginTop: 2 },
  priceEditSection: { paddingTop: 10, borderTopWidth: 1, borderTopColor: Colors.line, gap: 12 },
  marginUpdateBadge: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: 'rgba(47, 125, 92, 0.08)', padding: 10, borderRadius: Radius.md },
  marginUpdateText: { fontFamily: 'Inter_600SemiBold', fontSize: 12, color: Colors.marketGreen, flex: 1 },
  btnSave: { backgroundColor: Colors.marigold, borderRadius: Radius.lg, height: 52, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, marginTop: 4 },
  btnDisabled: { opacity: 0.5 },
  btnSaveText: { fontFamily: 'Inter_700Bold', fontSize: 16, color: Colors.ink },
});
