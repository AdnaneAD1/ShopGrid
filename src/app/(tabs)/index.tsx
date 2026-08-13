import React, { useState, useEffect, useCallback } from 'react';
import {
  View, Text, TextInput, TouchableOpacity, FlatList,
  StyleSheet, Alert, Modal, ActivityIndicator, SafeAreaView, Platform,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { supabase } from '@/lib/supabase';
import { Colors, Spacing, Radius, formatMontant } from '@/lib/colors';
import { useAuth } from '@/src/context/AuthContext';
import { useRealtime } from '@/src/context/RealtimeContext';
import type { Produit } from '@/lib/database.types';
import { useBarcodeScanner } from '@/src/hooks/useBarcodeScanner';
import { isUniteDecimale, formatQuantiteAvecUnite, formatQuantiteFraction, formatStockCombine, formatNomProduit } from '@/lib/config';
import ScannerView from '@/src/components/ScannerView';
import QuickProductModal from '@/src/components/QuickProductModal';
import { useOffline } from '@/src/context/OfflineContext';
import { enqueueOfflineSale, cacheProducts } from '@/src/lib/dbOffline';

interface LigneCart {
  produit: Produit;
  quantite: number;
  modeVente: 'unite' | 'carton';
  remise: number; // Montant de réduction sur cette ligne
}

export default function VenteScreen() {
  const insets = useSafeAreaInsets();
  const { profile, boutique } = useAuth();
  const { stockRefreshSignal, ventesRefreshSignal } = useRealtime();
  const [cartItems, setCartItems] = useState<LigneCart[]>([]);
  const [loading, setLoading] = useState(false);
  const [validating, setValidating] = useState(false);
  const [scanActive, setScanActive] = useState(false);
  const [search, setSearch] = useState('');
  const [searchResults, setSearchResults] = useState<Produit[]>([]);
  const [quickModal, setQuickModal] = useState<{ visible: boolean; codeBarre?: string }>({ visible: false });
  const [modePaiement, setModePaiement] = useState<'especes' | 'momo' | 'credit'>('especes');
  const [montantRecu, setMontantRecu] = useState('');
  const [clientNomCredit, setClientNomCredit] = useState('');
  const [clientTelCredit, setClientTelCredit] = useState('');
  const [editingQty, setEditingQty] = useState<{ id: string; value: string } | null>(null);

  const [remiseGlobale, setRemiseGlobale] = useState(0);
  
  // Reliquat client
  const [isReliquatMode, setIsReliquatMode] = useState(false);
  const [monnaieImmediat, setMonnaieImmediat] = useState('');
  const [clientNomReliquat, setClientNomReliquat] = useState('');
  const [clientTelReliquat, setClientTelReliquat] = useState('');

  const [remiseModal, setRemiseModal] = useState<{ visible: boolean; target: 'ticket' | string; initialValue: number }>({ visible: false, target: 'ticket', initialValue: 0 });
  const [remiseValInput, setRemiseValInput] = useState('');
  const [remiseType, setRemiseType] = useState<'montant' | 'pourcent'>('montant');

  const getItemSubtotal = useCallback((item: LigneCart): number => {
    const { quantite, produit, modeVente, remise } = item;
    let brut = 0;
    if (modeVente === 'carton' && produit.contenance && produit.contenance > 1) {
      const prixCarton = produit.prix_carton ?? (produit.prix * produit.contenance);
      brut = quantite * prixCarton;
    } else {
      brut = produit.prix * quantite;
    }
    return Math.max(0, brut - (remise ?? 0));
  }, []);

  const getItemUnitsNeeded = useCallback((item: LigneCart): number => {
    const { quantite, produit, modeVente } = item;
    if (modeVente === 'carton' && produit.contenance && produit.contenance > 1) {
      return quantite * produit.contenance;
    }
    if (item.produit.quantite_minima && item.produit.quantite_minima > 1) {
      return quantite * item.produit.quantite_minima;
    }
    return quantite;
  }, []);

  const getTotalUnitsInCartForProduct = useCallback((produitId: string): number => {
    return cartItems
      .filter(l => l.produit.id === produitId)
      .reduce((acc, l) => acc + getItemUnitsNeeded(l), 0);
  }, [cartItems, getItemUnitsNeeded]);

  const sousTotalCart = cartItems.reduce((acc, item) => acc + getItemSubtotal(item), 0);
  const total = Math.max(0, sousTotalCart - remiseGlobale);
  const devise = boutique?.devise === 'XOF' ? 'FCFA' : (boutique?.devise ?? 'FCFA');

  const openRemiseModal = (target: 'ticket' | string) => {
    let initVal = 0;
    if (target === 'ticket') {
      initVal = remiseGlobale;
    } else {
      const [pid, mode] = target.split(':');
      initVal = cartItems.find(l => l.produit.id === pid && l.modeVente === mode)?.remise ?? 0;
    }
    setRemiseModal({ visible: true, target, initialValue: initVal });
    setRemiseValInput(initVal > 0 ? String(initVal) : '');
    setRemiseType('montant');
  };

  const removeRemise = (target: 'ticket' | string) => {
    if (target === 'ticket') {
      setRemiseGlobale(0);
    } else {
      const [pid, mode] = target.split(':');
      setCartItems(prev => prev.map(l => (l.produit.id === pid && l.modeVente === mode) ? { ...l, remise: 0 } : l));
    }
    setRemiseModal({ visible: false, target: 'ticket', initialValue: 0 });
  };

  const applyRemise = (overrideVal?: number) => {
    const val = overrideVal !== undefined ? overrideVal : parseFloat(remiseValInput.replace(',', '.'));
    if (isNaN(val) || val <= 0) {
      removeRemise(remiseModal.target);
      return;
    }

    let calculatedRemise = val;
    if (remiseType === 'pourcent') {
      if (remiseModal.target === 'ticket') {
        calculatedRemise = Math.round((sousTotalCart * val) / 100);
      } else {
        const [pid, mode] = remiseModal.target.split(':');
        const item = cartItems.find(l => l.produit.id === pid && l.modeVente === mode);
        if (item) {
          const brut = item.modeVente === 'carton' && item.produit.contenance
            ? item.quantite * (item.produit.prix_carton ?? (item.produit.prix * item.produit.contenance))
            : item.quantite * item.produit.prix;
          calculatedRemise = Math.round((brut * val) / 100);
        }
      }
    }

    if (remiseModal.target === 'ticket') {
      setRemiseGlobale(calculatedRemise);
    } else {
      const [pid, mode] = remiseModal.target.split(':');
      setCartItems(prev => prev.map(l => (l.produit.id === pid && l.modeVente === mode) ? { ...l, remise: calculatedRemise } : l));
    }
    setRemiseModal({ visible: false, target: 'ticket', initialValue: 0 });
  };

  // ── Recherche produit ──────────────────────────────────────────
  const searchProduits = useCallback(async (query: string) => {
    if (!query.trim() || !profile?.boutique_id) { setSearchResults([]); return; }
    const { data } = await supabase
      .from('produits')
      .select('*')
      .eq('boutique_id', profile.boutique_id)
      .or('actif.eq.true,actif.is.null')
      .or(`nom.ilike.%${query}%,code_barre.eq.${query},code_interne.ilike.%${query}%`)
      .limit(10);
    // Dédupliquer par ID
    const unique = (data ?? []).filter((p, i, self) => i === self.findIndex(t => t.id === p.id));
    setSearchResults(unique);
  }, [profile?.boutique_id]);

  useEffect(() => {
    if (search.trim()) {
      searchProduits(search);
    }
    if (cartItems.length > 0 && profile?.boutique_id) {
      const ids = cartItems.map(item => item.produit.id);
      supabase
        .from('produits')
        .select('*')
        .in('id', ids)
        .then(({ data }) => {
          if (data) {
            setCartItems(prev => prev.map(item => {
              const fresh = data.find(p => p.id === item.produit.id);
              return fresh ? { ...item, produit: fresh } : item;
            }));
          }
        });
    }
  }, [stockRefreshSignal, ventesRefreshSignal, search, searchProduits, profile?.boutique_id]);

  const handleSearchChange = (text: string) => {
    setSearch(text);
    searchProduits(text);
  };
  const handleBarcodeScan = useCallback(async (code: string) => {
    setScanActive(false);
    if (!profile?.boutique_id) return;

    // Détection du QR Code Anti-Falsification de Reçu de Caisse
    if (code.startsWith('BTQSEC:v1:')) {
      const parts = code.split(':');
      const ticketId = parts[2];
      if (ticketId) {
        const { data: v } = await supabase.from('ventes').select('boutique_id').eq('id', ticketId).single();
        if (v && v.boutique_id !== profile?.boutique_id && profile?.role !== 'admin') {
          Alert.alert('⛔ Reçu non valide', 'Ce reçu appartient à une autre boutique et ne peut pas être consulté.');
          return;
        }
        router.push(`/ticket/${ticketId}`);
        return;
      }
    }

    setLoading(true);
    const { data } = await supabase
      .from('produits')
      .select('*')
      .eq('boutique_id', profile.boutique_id)
      .or('actif.eq.true,actif.is.null')
      .or(`code_barre.eq.${code},code_interne.eq.${code}`)
      .maybeSingle();
    setLoading(false);

    if (data) {
      addToCart(data);
    } else {
      // Produit inconnu → modal de création rapide
      setQuickModal({ visible: true, codeBarre: code });
    }
  }, [profile?.boutique_id]);

  // Active l'écouteur automatique pour douchette physique (USB / Bluetooth)
  useBarcodeScanner(handleBarcodeScan);

  // ── Panier ─────────────────────────────────────────────────────
  const addToCart = (produit: Produit) => {
    setSearch('');
    setSearchResults([]);
    const defaultMode: 'unite' | 'carton' = (produit.contenance && produit.contenance > 1 && produit.vendu_au_detail === false) ? 'carton' : 'unite';
    setCartItems(prev => {
      const existing = prev.find(l => l.produit.id === produit.id && l.modeVente === defaultMode);
      if (existing) {
        return prev.map(l => (l.produit.id === produit.id && l.modeVente === defaultMode) ? { ...l, quantite: l.quantite + 1 } : l);
      }
      return [...prev, { produit, quantite: 1, modeVente: defaultMode, remise: 0 }];
    });
  };

  const updateQty = (produitId: string, modeVente: 'unite' | 'carton', delta: number) => {
    setCartItems(prev => {
      return prev
        .map(l => {
          if (l.produit.id !== produitId || l.modeVente !== modeVente) return l;
          const newQty = Math.round((l.quantite + delta) * 100) / 100;
          return { ...l, quantite: Math.max(0, newQty) };
        })
        .filter(l => l.quantite >= 0.01);
    });
  };

  const removeFromCart = (produitId: string, modeVente: 'unite' | 'carton') => {
    setCartItems(prev => prev.filter(l => !(l.produit.id === produitId && l.modeVente === modeVente)));
  };

  const toggleModeVente = (produitId: string, currentMode: 'unite' | 'carton', targetMode: 'unite' | 'carton') => {
    if (currentMode === targetMode) return;
    setCartItems(prev => {
      const currentItem = prev.find(l => l.produit.id === produitId && l.modeVente === currentMode);
      if (!currentItem) return prev;

      const existingTarget = prev.find(l => l.produit.id === produitId && l.modeVente === targetMode);
      if (existingTarget) {
        return prev
          .filter(l => l !== currentItem)
          .map(l => l === existingTarget ? { ...l, quantite: l.quantite + currentItem.quantite } : l);
      }

      return prev.map(l => (l.produit.id === produitId && l.modeVente === currentMode) ? { ...l, modeVente: targetMode } : l);
    });
  };

  const setQtyDirect = (produitId: string, modeVente: 'unite' | 'carton', raw: string) => {
    const val = parseFloat(raw.replace(',', '.'));
    if (!isNaN(val) && val > 0) {
      setCartItems(prev => prev.map(l => (l.produit.id === produitId && l.modeVente === modeVente) ? { ...l, quantite: Math.round(val * 100) / 100 } : l));
    } else if (raw === '' || raw === '0') {
      setCartItems(prev => prev.filter(l => !(l.produit.id === produitId && l.modeVente === modeVente)));
    }
    setEditingQty(null);
  };

  // ── Validation de vente ────────────────────────────────────────
  const validerVente = async () => {
    if (cartItems.length === 0) { Alert.alert('Panier vide', 'Ajoutez des produits avant de valider'); return; }
    if (!profile?.boutique_id) return;

    // Vérifications stock en unités de référence (agrégées par produit)
    const unitsMap = new Map<string, { produit: Produit; totalUnits: number }>();
    for (const l of cartItems) {
      const u = getItemUnitsNeeded(l);
      const existing = unitsMap.get(l.produit.id);
      if (existing) existing.totalUnits += u;
      else unitsMap.set(l.produit.id, { produit: l.produit, totalUnits: u });
    }

    const stockInsuffisant = Array.from(unitsMap.values()).filter(({ produit, totalUnits }) => totalUnits > produit.stock);
    if (stockInsuffisant.length > 0) {
      const noms = stockInsuffisant.map(({ produit, totalUnits }) => `${produit.nom} (${totalUnits} ${produit.unite}s requises, ${produit.stock} en stock)`).join('\n');
      Alert.alert(
        '⚠️ Stock insuffisant',
        `${noms}\n\nContinuer quand même la vente ?`,
        [
          { text: 'Annuler', style: 'cancel' },
          { text: 'Valider quand même', onPress: () => executeVente() },
        ]
      );
      return;
    }
    if (modePaiement === 'credit' && !clientNomCredit.trim()) {
      Alert.alert('Requis', 'Le nom du client est obligatoire pour enregistrer une vente à crédit');
      return;
    }
    await executeVente();
  };

  const { isOffline, refreshPendingCounts } = useOffline();

  const executeOfflineVente = async () => {
    if (!profile?.boutique_id) return;
    const offlineId = `offline_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
    
    const itemsForOffline = cartItems.map(l => ({
      produit_id: l.produit.id,
      nom: l.produit.nom,
      quantite: getItemUnitsNeeded(l),
      prix_unitaire: l.modeVente === 'carton' && l.produit.contenance
        ? (l.produit.prix_carton ?? (l.produit.prix * l.produit.contenance)) / l.produit.contenance
        : l.produit.prix,
      prix_achat_unitaire: l.produit.prix_achat ?? 0,
    }));

    await enqueueOfflineSale({
      id: offlineId,
      boutique_id: profile.boutique_id,
      vendeur_id: profile.id,
      total,
      mode_paiement: modePaiement,
      client_nom: modePaiement === 'credit' ? clientNomCredit.trim() : undefined,
      client_telephone: modePaiement === 'credit' ? clientTelCredit.trim() : undefined,
      items: itemsForOffline,
      created_at: new Date().toISOString(),
    });

    await refreshPendingCounts();

    setCartItems([]);
    setMontantRecu('');
    setClientNomCredit('');
    setClientTelCredit('');
    setRemiseGlobale(0);
    setIsReliquatMode(false);
    setMonnaieImmediat('');
    setClientNomReliquat('');
    setClientTelReliquat('');

    Alert.alert(
      '📡 Vente enregistrée (Hors-Ligne)',
      'La vente a été enregistrée en mode hors-ligne. Le ticket a été créé et la vente sera synchronisée dès le retour d\'internet.',
      [
        {
          text: 'Voir Ticket Local',
          onPress: () => router.push({ pathname: '/ticket/[id]', params: { id: offlineId } }),
        },
        { text: 'OK' }
      ]
    );
  };

  const executeVente = async () => {
    if (isOffline) {
      await executeOfflineVente();
      return;
    }
    setValidating(true);
    try {
      const recuVal = modePaiement === 'especes' && montantRecu ? Number(montantRecu) : total;
      const monnaieTotal = Math.max(0, recuVal - total);
      const monnaieRemiseVal = isReliquatMode ? (parseFloat(monnaieImmediat) || 0) : monnaieTotal;
      const reliquatAConserver = isReliquatMode ? Math.max(0, monnaieTotal - monnaieRemiseVal) : 0;

      const pVente = {
        boutique_id: profile!.boutique_id!,
        vendeur_id: profile!.id,
        total,
        mode_paiement: modePaiement,
        statut_credit: modePaiement === 'credit' ? 'en_attente' : 'non_applicable',
        client_nom: modePaiement === 'credit' ? clientNomCredit.trim() : null,
        client_telephone: modePaiement === 'credit' ? (clientTelCredit.trim() || null) : null,
        montant_recu: modePaiement === 'credit' ? 0 : recuVal,
        monnaie_rendue: modePaiement === 'credit' ? 0 : monnaieRemiseVal,
        remise: remiseGlobale,
      };

      const pLignes = cartItems.map(l => {
        const units = getItemUnitsNeeded(l);
        const prixUnitaireEff = l.modeVente === 'carton' && l.produit.contenance
          ? (l.produit.prix_carton ?? (l.produit.prix * l.produit.contenance)) / l.produit.contenance
          : l.produit.prix;
        return {
          produit_id: l.produit.id,
          quantite: units,
          prix_unitaire: prixUnitaireEff,
          prix_achat_unitaire: l.produit.prix_achat ?? 0,
          remise: l.remise ?? 0,
        };
      });

      const pDette = (modePaiement === 'credit' && clientNomCredit.trim()) ? {
        boutique_id: profile!.boutique_id!,
        client_nom: clientNomCredit.trim(),
        client_telephone: clientTelCredit.trim() || null,
        montant_initial: total,
        montant_restant: total,
        enregistre_par: profile!.id,
      } : null;

      const pReliquat = (reliquatAConserver > 0 && clientNomReliquat.trim() && modePaiement !== 'credit') ? {
        boutique_id: profile!.boutique_id!,
        client_nom: clientNomReliquat.trim(),
        client_telephone: clientTelReliquat.trim() || null,
        montant_initial: reliquatAConserver,
        montant_restant: reliquatAConserver,
        enregistre_par: profile!.id,
      } : null;

      // 1. Exécution atomique via RPC Supabase
      const { data: rpcRes, error: rpcErr } = await supabase.rpc('enregistrer_vente_atomique', {
        p_vente: pVente,
        p_lignes: pLignes,
        p_dette: pDette,
        p_reliquat: pReliquat,
      });

      if (rpcErr || !rpcRes) {
        throw new Error(rpcErr?.message ?? 'Échec du traitement de la vente atomique.');
      }

      const venteFinal = rpcRes;
      if (!venteFinal || !venteFinal.id) {
        throw new Error('La vente a été traitée mais aucun identifiant valide n\'a été retourné.');
      }

      // 4. Vider le panier et réinitialiser
      setCartItems([]);
      setMontantRecu('');
      setClientNomCredit('');
      setClientTelCredit('');
      setRemiseGlobale(0);
      setIsReliquatMode(false);
      setMonnaieImmediat('');
      setClientNomReliquat('');
      setClientTelReliquat('');
      router.push(`/ticket/${venteFinal.id}`);
    } catch (err: any) {
      if (err?.message?.includes('Network') || err?.message?.includes('fetch')) {
        await executeOfflineVente();
      } else {
        Alert.alert('Erreur', err.message ?? 'Impossible de valider la vente');
      }
    } finally {
      setValidating(false);
    }
  };

  // ── Rendu ──────────────────────────────────────────────────────
  return (
    <SafeAreaView style={styles.container}>
      {/* Liquid Glass Header */}
      <View style={[styles.header, { paddingTop: Platform.OS === 'ios' ? 8 : (insets.top > 0 ? insets.top + 4 : 12) }]}>
        <TouchableOpacity style={styles.storeSelectorPill} onPress={() => router.push('/profil')}>
          <Ionicons name="storefront" size={16} color="#F59E0B" />
          <Text style={styles.storePillText}>{boutique?.nom ?? 'Ma Boutique'}</Text>
          <Ionicons name="chevron-down" size={14} color={Colors.muted} />
        </TouchableOpacity>

        <View style={styles.headerRightActions}>
          <TouchableOpacity style={styles.glassHeaderBtn} onPress={() => router.push('/historique')}>
            <Ionicons name="time-outline" size={20} color={Colors.ink} />
          </TouchableOpacity>
        </View>
      </View>

      {/* Zone Scanner */}
      {scanActive ? (
        <ScannerView onScan={handleBarcodeScan} onClose={() => setScanActive(false)} />
      ) : (
        <TouchableOpacity style={styles.scannerPlaceholder} onPress={() => setScanActive(true)}>
          <View style={styles.scanBracketTL} />
          <View style={styles.scanBracketTR} />
          <View style={styles.scanBracketBL} />
          <View style={styles.scanBracketBR} />
          <Ionicons name="scan-outline" size={36} color={Colors.marigold} />
          <Text style={styles.scanText}>Appuyer pour scanner</Text>
        </TouchableOpacity>
      )}

      {/* Barre de recherche */}
      <View style={styles.searchContainer}>
        <View style={styles.searchRow}>
          <Ionicons name="search-outline" size={20} color={Colors.muted} style={styles.searchIcon} />
          <TextInput
            style={styles.searchInput}
            value={search}
            onChangeText={handleSearchChange}
            placeholder="Rechercher un produit..."
            placeholderTextColor={Colors.muted}
          />
          {loading && <ActivityIndicator size="small" color={Colors.muted} style={{ marginRight: 8 }} />}
        </View>
        {/* Résultats de recherche */}
        {searchResults.length > 0 && (
          <View style={styles.searchDropdown}>
            {searchResults.map(p => (
              <TouchableOpacity key={p.id} style={styles.searchResult} onPress={() => addToCart(p)}>
                <View style={{ flex: 1, marginRight: 8 }}>
                  <Text style={styles.searchResultName}>{formatNomProduit(p.nom, p.format_unite)}</Text>
                  <Text style={styles.searchResultCode}>
                    {p.code_barre ?? p.code_interne ?? '—'} · Stock dispo : {formatStockCombine(p.stock, p.unite, p.contenance)}
                  </Text>
                </View>
                <Text style={styles.searchResultPrice}>{formatMontant(p.prix, devise)}</Text>
              </TouchableOpacity>
            ))}
          </View>
        )}
      </View>

      {/* Panier — Digital Receipt */}
      <FlatList
        data={cartItems}
        keyExtractor={(item, index) => `${item.produit.id}-${item.modeVente}-${index}`}
        style={styles.cart}
        contentContainerStyle={styles.cartContent}
        ListEmptyComponent={
          <View style={styles.emptyCart}>
            <Ionicons name="receipt-outline" size={40} color={Colors.muted} />
            <Text style={styles.emptyCartText}>Le panier est vide</Text>
          </View>
        }
        renderItem={({ item }) => {
          const totalUnitsInCart = getTotalUnitsInCartForProduct(item.produit.id);
          const stockInsuffisant = totalUnitsInCart > item.produit.stock;
          const remainingStock = item.produit.stock - totalUnitsInCart;
          const hasCarton = item.produit.contenance && item.produit.contenance > 1;

          const prixAffiche = item.modeVente === 'carton' && hasCarton
            ? (item.produit.prix_carton ?? (item.produit.prix * item.produit.contenance!))
            : item.produit.prix;

          const labelUniteAffiche = item.modeVente === 'carton' && hasCarton
            ? `carton (${item.produit.contenance} ${item.produit.unite}s)`
            : (item.produit.quantite_minima && item.produit.quantite_minima > 1
                ? `portion de ${item.produit.quantite_minima} ${item.produit.unite}`
                : item.produit.unite);

          const hasMinimaPortion = item.modeVente === 'unite' && item.produit.quantite_minima != null && item.produit.quantite_minima > 1;

          return (
            <View style={[styles.cartRow, stockInsuffisant && styles.cartRowWarning]}>
              {/* LIGNE 1 : Nom (Format) + Sous-total */}
              <View style={styles.cartRowHeader}>
                <Text style={styles.cartProduit} numberOfLines={2}>{formatNomProduit(item.produit.nom, item.produit.format_unite)}</Text>
                <Text style={styles.sousTotal}>{formatMontant(getItemSubtotal(item), devise)}</Text>
              </View>

              {/* LIGNE 2 : Prix unitaire de vente */}
              <Text style={styles.cartPrix}>
                💰 {formatMontant(prixAffiche, devise)} / {labelUniteAffiche}
              </Text>

              {/* LIGNE 3 : Stock dispo en magasin */}
              <Text style={[styles.cartStockMeta, stockInsuffisant && { color: '#DC2626' }]}>
                📦 Stock dispo : {formatStockCombine(item.produit.stock, item.produit.unite, item.produit.contenance)}
              </Text>

              {/* Raccourcis fractions pour portions (½ Demi, ¼ Quart) */}
              {hasMinimaPortion && (
                <View style={{ flexDirection: 'row', gap: 6, marginVertical: 4 }}>
                  <TouchableOpacity
                    style={{ backgroundColor: item.quantite === 0.5 ? '#0F172A' : '#F1F5F9', paddingHorizontal: 10, paddingVertical: 4, borderRadius: Radius.full, borderWidth: 1, borderColor: item.quantite === 0.5 ? '#0F172A' : '#CBD5E1' }}
                    onPress={() => setCartItems(prev => prev.map(l => l === item ? { ...l, quantite: 0.5 } : l))}
                  >
                    <Text style={{ fontFamily: 'Inter_700Bold', fontSize: 11, color: item.quantite === 0.5 ? '#FFF' : Colors.ink }}>½ Demi portion</Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    style={{ backgroundColor: item.quantite === 0.25 ? '#0F172A' : '#F1F5F9', paddingHorizontal: 10, paddingVertical: 4, borderRadius: Radius.full, borderWidth: 1, borderColor: item.quantite === 0.25 ? '#0F172A' : '#CBD5E1' }}
                    onPress={() => setCartItems(prev => prev.map(l => l === item ? { ...l, quantite: 0.25 } : l))}
                  >
                    <Text style={{ fontFamily: 'Inter_700Bold', fontSize: 11, color: item.quantite === 0.25 ? '#FFF' : Colors.ink }}>¼ Quart portion</Text>
                  </TouchableOpacity>
                </View>
              )}

              {/* LIGNE 3 : Sélecteur Mode de vente (Unité VS Carton) */}
              {hasCarton && item.produit.vendu_au_detail !== false && (
                <View style={styles.modePillsRow}>
                  <TouchableOpacity
                    style={[styles.modePillSelect, item.modeVente === 'unite' && styles.modePillSelectActive]}
                    onPress={() => toggleModeVente(item.produit.id, item.modeVente, 'unite')}
                  >
                    <Text style={[styles.modePillSelectText, item.modeVente === 'unite' && styles.modePillSelectTextActive]}>
                      🍾 À l'unité
                    </Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    style={[styles.modePillSelect, item.modeVente === 'carton' && styles.modePillSelectActive]}
                    onPress={() => toggleModeVente(item.produit.id, item.modeVente, 'carton')}
                  >
                    <Text style={[styles.modePillSelectText, item.modeVente === 'carton' && styles.modePillSelectTextActive]}>
                      📦 En Carton ({item.produit.contenance})
                    </Text>
                  </TouchableOpacity>
                </View>
              )}

              {/* LIGNE 4 : Barre de bas (Steppers [- 1 +] à gauche, Remise & Poubelle à droite) */}
              <View style={styles.cartRowFooter}>
                {(() => {
                  const step = (item.modeVente === 'unite' && (isUniteDecimale(item.produit.unite) || hasMinimaPortion)) ? 0.5 : 1;
                  const itemKey = `${item.produit.id}:${item.modeVente}`;
                  return (
                    <View style={styles.qtyControl}>
                      <TouchableOpacity style={styles.qtyBtn} onPress={() => updateQty(item.produit.id, item.modeVente, -step)}>
                        <Ionicons name="remove" size={16} color={Colors.ink} />
                      </TouchableOpacity>
                      {editingQty?.id === itemKey ? (
                        <TextInput
                          style={styles.qtyInput}
                          value={editingQty.value}
                          onChangeText={v => setEditingQty({ id: itemKey, value: v })}
                          onBlur={() => setQtyDirect(item.produit.id, item.modeVente, editingQty.value)}
                          onSubmitEditing={() => setQtyDirect(item.produit.id, item.modeVente, editingQty?.value ?? '')}
                          keyboardType="decimal-pad"
                          autoFocus
                          selectTextOnFocus
                        />
                      ) : (
                        <TouchableOpacity onPress={() => setEditingQty({ id: itemKey, value: String(item.quantite) })}>
                          <Text style={styles.qtyText}>{formatQuantiteFraction(item.quantite)}</Text>
                        </TouchableOpacity>
                      )}
                      <TouchableOpacity style={styles.qtyBtn} onPress={() => updateQty(item.produit.id, item.modeVente, step)}>
                        <Ionicons name="add" size={16} color={Colors.ink} />
                      </TouchableOpacity>
                    </View>
                  );
                })()}

                <View style={styles.cartRowActions}>
                  {item.remise > 0 ? (
                    <View style={styles.remiseBadgeActive}>
                      <Text style={styles.remiseBadgeText}>-{formatMontant(item.remise, devise)}</Text>
                      <TouchableOpacity onPress={() => removeRemise(`${item.produit.id}:${item.modeVente}`)}>
                        <Ionicons name="close-circle" size={14} color="#DC2626" />
                      </TouchableOpacity>
                    </View>
                  ) : (
                    <TouchableOpacity style={styles.actionBtnSmall} onPress={() => openRemiseModal(`${item.produit.id}:${item.modeVente}`)}>
                      <Ionicons name="pricetag-outline" size={16} color={Colors.muted} />
                    </TouchableOpacity>
                  )}

                  <TouchableOpacity style={styles.actionBtnDangerSmall} onPress={() => removeFromCart(item.produit.id, item.modeVente)}>
                    <Ionicons name="trash-outline" size={16} color={Colors.alert} />
                  </TouchableOpacity>
                </View>
              </View>

              {/* Alerte stock cumulé en temps réel */}
              {stockInsuffisant ? (
                <View style={styles.stockAlertBanner}>
                  <Ionicons name="warning" size={14} color="#B91C1C" />
                  <Text style={styles.stockAlertText}>
                    ⚠️ Dépassement stock : {totalUnitsInCart} {item.produit.unite}s demandées pour {item.produit.stock} dispo.
                  </Text>
                </View>
              ) : (
                <View style={styles.stockStatusContainer}>
                  <View style={styles.stockStatusPillGreen}>
                    <View style={styles.stockDotGreen} />
                    <Text style={styles.stockStatusPillGreenText}>
                      Restant après vente : <Text style={{ fontFamily: 'IBMPlexMono_700Bold' }}>{formatStockCombine(remainingStock, item.produit.unite, item.produit.contenance)}</Text>
                    </Text>
                  </View>
                </View>
              )}
            </View>
          );
        }}
        ListFooterComponent={
          cartItems.length > 0 ? (
            <View style={styles.totalSection}>
              {/* Sélecteur Mode de Règlement */}
              <Text style={styles.modePaiementLabel}>MODE DE RÈGLEMENT</Text>
              <View style={styles.modePaiementRow}>
                <TouchableOpacity
                  style={[
                    styles.modePill,
                    modePaiement === 'especes' && { backgroundColor: '#0F172A', borderColor: '#0F172A' }
                  ]}
                  onPress={() => setModePaiement('especes')}
                >
                  <Ionicons name="cash-outline" size={18} color={modePaiement === 'especes' ? '#F59E0B' : Colors.muted} />
                  <Text style={[styles.modePillText, modePaiement === 'especes' && { color: '#FFFFFF', fontFamily: 'Inter_700Bold' }]}>
                    Espèces
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={[
                    styles.modePill,
                    modePaiement === 'momo' && { backgroundColor: '#0F172A', borderColor: '#0F172A' }
                  ]}
                  onPress={() => setModePaiement('momo')}
                >
                  <Ionicons name="phone-portrait-outline" size={18} color={modePaiement === 'momo' ? '#38BDF8' : Colors.muted} />
                  <Text style={[styles.modePillText, modePaiement === 'momo' && { color: '#FFFFFF', fontFamily: 'Inter_700Bold' }]}>
                    MoMo
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={[
                    styles.modePill,
                    modePaiement === 'credit' && { backgroundColor: '#FEF3C7', borderColor: '#F59E0B' }
                  ]}
                  onPress={() => setModePaiement('credit')}
                >
                  <Ionicons name="card-outline" size={18} color={modePaiement === 'credit' ? '#D97706' : Colors.muted} />
                  <Text style={[styles.modePillText, modePaiement === 'credit' && { color: '#92400E', fontFamily: 'Inter_700Bold' }]}>
                    Crédit
                  </Text>
                </TouchableOpacity>
              </View>

              {/* Formulaire Vente à Crédit */}
              {modePaiement === 'credit' && (
                <View style={{ gap: 8, backgroundColor: '#FFFBEB', padding: 12, borderRadius: Radius.md, borderWidth: 1, borderColor: '#FCD34D', marginTop: 10 }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                    <Ionicons name="person-outline" size={16} color="#92400E" />
                    <Text style={{ fontFamily: 'Inter_700Bold', fontSize: 13, color: '#92400E' }}>Informations Client (Vente à Crédit)</Text>
                  </View>
                  
                  <Text style={{ fontFamily: 'Inter_600SemiBold', fontSize: 11, color: '#92400E' }}>Nom du client *</Text>
                  <TextInput
                    style={{ height: 42, backgroundColor: '#FFF', borderWidth: 1, borderColor: '#FCD34D', borderRadius: Radius.sm, paddingHorizontal: 12, fontFamily: 'Inter_600SemiBold', fontSize: 14, color: Colors.ink }}
                    placeholder="ex: Kouamé Jean"
                    placeholderTextColor={Colors.muted}
                    value={clientNomCredit}
                    onChangeText={setClientNomCredit}
                  />

                  <Text style={{ fontFamily: 'Inter_600SemiBold', fontSize: 11, color: '#92400E', marginTop: 4 }}>Téléphone du client (optionnel)</Text>
                  <TextInput
                    style={{ height: 42, backgroundColor: '#FFF', borderWidth: 1, borderColor: '#FCD34D', borderRadius: Radius.sm, paddingHorizontal: 12, fontFamily: 'Inter_600SemiBold', fontSize: 14, color: Colors.ink }}
                    placeholder="ex: 07 08 09 10 11"
                    placeholderTextColor={Colors.muted}
                    value={clientTelCredit}
                    onChangeText={setClientTelCredit}
                    keyboardType="phone-pad"
                  />
                </View>
              )}

              {/* Rendu de monnaie (Espèces uniquement) */}
              {modePaiement === 'especes' && (
                <View style={styles.rendueSection}>
                  <Text style={styles.modePaiementLabel}>MONTANT REÇU</Text>
                  <View style={styles.rendueInputRow}>
                    <TextInput
                      style={styles.rendueInput}
                      value={montantRecu}
                      onChangeText={setMontantRecu}
                      placeholder={`${total}`}
                      placeholderTextColor={Colors.muted}
                      keyboardType="numeric"
                    />
                    <Text style={styles.rendueDevise}>{devise}</Text>
                  </View>
                  {/* Raccourcis billets */}
                  <View style={styles.billetsRow}>
                    {[500, 1000, 2000, 5000, 10000].map(v => (
                      <TouchableOpacity key={v} style={styles.billetPill} onPress={() => setMontantRecu(String(v))}>
                        <Text style={styles.billetPillText}>{v >= 1000 ? `${v/1000}K` : `${v}`}</Text>
                      </TouchableOpacity>
                    ))}
                  </View>
                  {/* Monnaie à rendre & Gestion du reliquat */}
                  {montantRecu !== '' && Number(montantRecu) > total && (
                    <View style={{ gap: 8 }}>
                      <View style={styles.monnaieRow}>
                        <Text style={styles.monnaieLabel}>Monnaie théorique due</Text>
                        <Text style={styles.monnaieAmount}>{formatMontant(Number(montantRecu) - total, devise)}</Text>
                      </View>

                      {/* Option Reliquat Client */}
                      <TouchableOpacity
                        style={{ flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: isReliquatMode ? '#FEF3C7' : Colors.surfaceContainerLow, padding: 10, borderRadius: Radius.md, borderWidth: 1, borderColor: isReliquatMode ? '#F59E0B' : Colors.line }}
                        onPress={() => setIsReliquatMode(!isReliquatMode)}
                      >
                        <Ionicons name={isReliquatMode ? "checkbox" : "square-outline"} size={20} color={isReliquatMode ? '#D97706' : Colors.inkSoft} />
                        <Text style={{ fontFamily: 'Inter_600SemiBold', fontSize: 12, color: isReliquatMode ? '#92400E' : Colors.ink }}>
                          ⏳ Manque de monnaie ? Conserver un reliquat
                        </Text>
                      </TouchableOpacity>

                      {isReliquatMode && (
                        <View style={{ gap: 8, backgroundColor: '#FFFBEB', padding: 12, borderRadius: Radius.md, borderWidth: 1, borderColor: '#FCD34D' }}>
                          <Text style={{ fontFamily: 'Inter_600SemiBold', fontSize: 11, color: '#92400E' }}>
                            Monnaie remise tout de suite en espèces ({devise})
                          </Text>
                          <TextInput
                            style={{ height: 40, backgroundColor: '#FFF', borderWidth: 1, borderColor: '#FCD34D', borderRadius: Radius.sm, paddingHorizontal: 10, fontFamily: 'IBMPlexMono_600SemiBold', fontSize: 15, color: Colors.ink }}
                            placeholder="ex: 1500 (ou 0)"
                            placeholderTextColor={Colors.muted}
                            value={monnaieImmediat}
                            onChangeText={setMonnaieImmediat}
                            keyboardType="numeric"
                          />

                          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 2 }}>
                            <Text style={{ fontFamily: 'Inter_500Medium', fontSize: 11, color: '#92400E' }}>Reliquat conservé pour le client :</Text>
                            <Text style={{ fontFamily: 'IBMPlexMono_700Bold', fontSize: 14, color: '#D97706' }}>
                              {formatMontant(Math.max(0, (Number(montantRecu) - total) - (parseFloat(monnaieImmediat) || 0)), devise)}
                            </Text>
                          </View>

                          <Text style={{ fontFamily: 'Inter_600SemiBold', fontSize: 11, color: '#92400E', marginTop: 4 }}>
                            Nom du client *
                          </Text>
                          <TextInput
                            style={{ height: 40, backgroundColor: '#FFF', borderWidth: 1, borderColor: '#FCD34D', borderRadius: Radius.sm, paddingHorizontal: 10, fontFamily: 'Inter_600SemiBold', fontSize: 13, color: Colors.ink }}
                            placeholder="ex: Mme Clarisse"
                            placeholderTextColor={Colors.muted}
                            value={clientNomReliquat}
                            onChangeText={setClientNomReliquat}
                          />

                          <Text style={{ fontFamily: 'Inter_600SemiBold', fontSize: 11, color: '#92400E' }}>
                            Téléphone du client (Optionnel)
                          </Text>
                          <TextInput
                            style={{ height: 40, backgroundColor: '#FFF', borderWidth: 1, borderColor: '#FCD34D', borderRadius: Radius.sm, paddingHorizontal: 10, fontFamily: 'Inter_500Medium', fontSize: 13, color: Colors.ink }}
                            placeholder="ex: 699001122"
                            placeholderTextColor={Colors.muted}
                            value={clientTelReliquat}
                            onChangeText={setClientTelReliquat}
                            keyboardType="phone-pad"
                          />
                        </View>
                      )}
                    </View>
                  )}
                  {montantRecu !== '' && Number(montantRecu) < total && (
                    <Text style={styles.monnaieInsuff}>⚠ Montant insuffisant ({formatMontant(total - Number(montantRecu), devise)} manquant)</Text>
                  )}
                </View>
              )}

              <View style={styles.dashedDivider} />
              
              {/* Remise globale ticket */}
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', backgroundColor: remiseGlobale > 0 ? '#DCFCE7' : Colors.surfaceContainerHigh, padding: 10, borderRadius: Radius.md, marginVertical: 4 }}>
                <TouchableOpacity
                  style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 6 }}
                  onPress={() => openRemiseModal('ticket')}
                >
                  <Ionicons name="pricetag" size={16} color={remiseGlobale > 0 ? '#15803D' : Colors.ink} />
                  <Text style={{ fontFamily: 'Inter_600SemiBold', fontSize: 13, color: remiseGlobale > 0 ? '#15803D' : Colors.ink }}>
                    {remiseGlobale > 0 ? `Remise globale : -${formatMontant(remiseGlobale, devise)}` : '🏷️ Ajouter une remise sur le ticket'}
                  </Text>
                </TouchableOpacity>

                {remiseGlobale > 0 ? (
                  <TouchableOpacity onPress={() => removeRemise('ticket')} style={{ paddingHorizontal: 6 }}>
                    <Ionicons name="close-circle" size={18} color="#DC2626" />
                  </TouchableOpacity>
                ) : (
                  <Ionicons name="chevron-forward" size={14} color={Colors.muted} />
                )}
              </View>

              <View style={styles.totalRow}>
                <Text style={styles.totalLabel}>TOTAL FINAL</Text>
                <Text style={styles.totalAmount}>{formatMontant(total, devise)}</Text>
              </View>
            </View>
          ) : null
        }
      />

      {/* Bouton Valider */}
      <View style={[styles.footer, { paddingBottom: insets.bottom > 0 ? insets.bottom + 8 : (Platform.OS === 'ios' ? 20 : 12) }]}>
        <TouchableOpacity
          style={[styles.btnValider, cartItems.length === 0 && styles.btnDisabled]}
          onPress={validerVente}
          disabled={validating || cartItems.length === 0}
        >
          {validating ? (
            <ActivityIndicator color={Colors.ink} />
          ) : (
            <>
              <Ionicons name="checkmark-circle" size={22} color={Colors.ink} />
              <Text style={styles.btnValiderText}>Valider la vente — {formatMontant(total, devise)}</Text>
            </>
          )}
        </TouchableOpacity>
      </View>

      {/* Modal Réduction / Remise */}
      <Modal visible={remiseModal.visible} transparent animationType="fade" onRequestClose={() => setRemiseModal({ visible: false, target: 'ticket', initialValue: 0 })}>
        <View style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'center', alignItems: 'center', padding: 20 }}>
          <View style={{ width: '100%', maxWidth: 340, backgroundColor: Colors.surface, borderRadius: Radius.lg, padding: 20, gap: 16 }}>
            <Text style={{ fontFamily: 'SpaceGrotesk_700Bold', fontSize: 17, color: Colors.ink, textAlign: 'center' }}>
              {remiseModal.target === 'ticket' ? '🏷️ Remise Globale Ticket' : '🏷️ Remise sur l\'article'}
            </Text>

            <View style={{ flexDirection: 'row', backgroundColor: Colors.surfaceContainerHigh, borderRadius: Radius.md, padding: 3 }}>
              <TouchableOpacity
                style={{ flex: 1, paddingVertical: 8, alignItems: 'center', borderRadius: Radius.sm, backgroundColor: remiseType === 'montant' ? Colors.ink : 'transparent' }}
                onPress={() => setRemiseType('montant')}
              >
                <Text style={{ fontFamily: 'Inter_600SemiBold', fontSize: 13, color: remiseType === 'montant' ? '#FFF' : Colors.inkSoft }}>Montant ({devise})</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={{ flex: 1, paddingVertical: 8, alignItems: 'center', borderRadius: Radius.sm, backgroundColor: remiseType === 'pourcent' ? Colors.ink : 'transparent' }}
                onPress={() => setRemiseType('pourcent')}
              >
                <Text style={{ fontFamily: 'Inter_600SemiBold', fontSize: 13, color: remiseType === 'pourcent' ? '#FFF' : Colors.inkSoft }}>Pourcentage (%)</Text>
              </TouchableOpacity>
            </View>

            <TextInput
              style={{ height: 48, borderWidth: 1, borderColor: Colors.line, borderRadius: Radius.md, paddingHorizontal: 14, fontFamily: 'IBMPlexMono_600SemiBold', fontSize: 16, color: Colors.ink, textAlign: 'center' }}
              value={remiseValInput}
              onChangeText={setRemiseValInput}
              placeholder={remiseType === 'montant' ? `ex: 500 (${devise})` : 'ex: 10 (%)'}
              placeholderTextColor={Colors.muted}
              keyboardType="numeric"
              autoFocus
            />

            <View style={{ gap: 8 }}>
              <TouchableOpacity
                style={{ height: 46, backgroundColor: Colors.marigold, borderRadius: Radius.md, alignItems: 'center', justifyContent: 'center' }}
                onPress={() => applyRemise()}
              >
                <Text style={{ fontFamily: 'Inter_700Bold', fontSize: 14, color: Colors.ink }}>Appliquer la remise</Text>
              </TouchableOpacity>

              {remiseModal.initialValue > 0 && (
                <TouchableOpacity
                  style={{ height: 40, backgroundColor: '#FEE2E2', borderRadius: Radius.md, alignItems: 'center', justifyContent: 'center' }}
                  onPress={() => removeRemise(remiseModal.target)}
                >
                  <Text style={{ fontFamily: 'Inter_600SemiBold', fontSize: 13, color: '#DC2626' }}>Supprimer la remise</Text>
                </TouchableOpacity>
              )}

              <TouchableOpacity
                style={{ height: 40, alignItems: 'center', justifyContent: 'center' }}
                onPress={() => setRemiseModal({ visible: false, target: 'ticket', initialValue: 0 })}
              >
                <Text style={{ fontFamily: 'Inter_500Medium', fontSize: 13, color: Colors.muted }}>Annuler</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* Modal création rapide produit */}
      <QuickProductModal
        visible={quickModal.visible}
        codeBarre={quickModal.codeBarre}
        boutiqueId={profile?.boutique_id ?? ''}
        onClose={() => setQuickModal({ visible: false })}
        onCreated={produit => {
          setQuickModal({ visible: false });
          addToCart(produit);
        }}
      />
    </SafeAreaView>
  );
}

const BRACKET = 20;
const BRACKET_W = 3;

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.paper },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: Spacing.marginPage,
    paddingTop: 8,
    paddingBottom: 10,
    borderBottomWidth: 1,
    borderBottomColor: Colors.line,
    backgroundColor: Colors.surface,
  },
  storeSelectorPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: Colors.surfaceContainerLow,
    borderWidth: 1,
    borderColor: Colors.line,
    borderRadius: Radius.full,
    paddingHorizontal: 14,
    paddingVertical: 7,
  },
  storePillText: { fontFamily: 'SpaceGrotesk_700Bold', fontSize: 14, color: Colors.ink },
  headerRightActions: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  glassHeaderBtn: {
    width: 38,
    height: 38,
    borderRadius: Radius.full,
    backgroundColor: Colors.surfaceContainerLow,
    borderWidth: 1,
    borderColor: Colors.line,
    alignItems: 'center',
    justifyContent: 'center',
  },

  // Scanner
  scannerPlaceholder: {
    margin: Spacing.marginPage,
    height: 140,
    backgroundColor: '#0F172A',
    borderRadius: Radius.xl,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.15,
    shadowRadius: 10,
    elevation: 4,
  },
  scanText: { fontFamily: 'IBMPlexMono_600SemiBold', fontSize: 12, color: '#94A3B8' },
  // Brackets
  scanBracketTL: { position: 'absolute', top: 16, left: 16, width: BRACKET, height: BRACKET, borderTopWidth: BRACKET_W, borderLeftWidth: BRACKET_W, borderColor: '#F59E0B' },
  scanBracketTR: { position: 'absolute', top: 16, right: 16, width: BRACKET, height: BRACKET, borderTopWidth: BRACKET_W, borderRightWidth: BRACKET_W, borderColor: '#F59E0B' },
  scanBracketBL: { position: 'absolute', bottom: 16, left: 16, width: BRACKET, height: BRACKET, borderBottomWidth: BRACKET_W, borderLeftWidth: BRACKET_W, borderColor: '#F59E0B' },
  scanBracketBR: { position: 'absolute', bottom: 16, right: 16, width: BRACKET, height: BRACKET, borderBottomWidth: BRACKET_W, borderRightWidth: BRACKET_W, borderColor: '#F59E0B' },

  // Recherche
  searchContainer: { paddingHorizontal: Spacing.marginPage, marginBottom: 8, zIndex: 10 },
  searchRow: {
    flexDirection: 'row', alignItems: 'center',
    backgroundColor: Colors.surface,
    borderWidth: 1, borderColor: Colors.line,
    borderRadius: Radius.lg, paddingHorizontal: 14, height: 48,
    shadowColor: '#0F172A', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.04, shadowRadius: 6, elevation: 2,
  },
  searchIcon: { marginRight: 10 },
  searchInput: { flex: 1, fontFamily: 'Inter_500Medium', fontSize: 14, color: Colors.ink },
  searchDropdown: {
    backgroundColor: Colors.surface,
    borderWidth: 1, borderColor: Colors.line,
    borderRadius: Radius.lg, marginTop: 6,
    shadowColor: '#0F172A', shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.1, shadowRadius: 8, elevation: 6,
  },
  searchResult: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
    paddingHorizontal: 16, paddingVertical: 14,
    borderBottomWidth: 1, borderBottomColor: Colors.line,
  },
  searchResultName: { fontFamily: 'Inter_600SemiBold', fontSize: 14, color: Colors.ink },
  searchResultCode: { fontFamily: 'IBMPlexMono_400Regular', fontSize: 11, color: Colors.muted, marginTop: 2 },
  searchResultPrice: { fontFamily: 'IBMPlexMono_700Bold', fontSize: 14, color: Colors.ink },

  // Panier
  cart: { flex: 1 },
  cartContent: { paddingHorizontal: Spacing.marginPage, paddingBottom: 160 },
  emptyCart: { alignItems: 'center', justifyContent: 'center', paddingVertical: 50, gap: 10 },
  emptyCartText: { fontFamily: 'Inter_500Medium', fontSize: 14, color: Colors.muted },
  cartRow: {
    paddingVertical: 14, paddingHorizontal: 16,
    backgroundColor: Colors.surface,
    borderRadius: Radius.lg,
    borderWidth: 1, borderColor: Colors.line,
    marginBottom: 10, gap: 6,
    shadowColor: '#0F172A', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.03, shadowRadius: 4, elevation: 1,
  },
  cartRowHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 12 },
  cartProduit: { flex: 1, fontFamily: 'Inter_700Bold', fontSize: 16, color: Colors.ink },
  sousTotal: { fontFamily: 'IBMPlexMono_700Bold', fontSize: 16, color: Colors.ink },
  cartPrix: { fontFamily: 'IBMPlexMono_500Medium', fontSize: 12, color: Colors.muted, marginTop: 2 },
  cartStockMeta: { fontFamily: 'IBMPlexMono_600SemiBold', fontSize: 11, color: Colors.inkSoft, marginTop: 1 },
  modePillsRow: { flexDirection: 'row', gap: 8, marginTop: 4, marginBottom: 2 },
  modePillSelect: { paddingHorizontal: 10, paddingVertical: 5, borderRadius: Radius.full, backgroundColor: Colors.surfaceContainerHigh, borderWidth: 1, borderColor: Colors.line },
  modePillSelectActive: { backgroundColor: '#0F172A', borderColor: '#0F172A' },
  modePillSelectText: { fontFamily: 'Inter_600SemiBold', fontSize: 12, color: Colors.inkSoft },
  modePillSelectTextActive: { color: '#FFF' },
  cartRowFooter: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 8, paddingTop: 10, borderTopWidth: 1, borderTopColor: Colors.surfaceContainerLow },
  cartRowActions: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  remiseBadgeActive: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: '#DCFCE7', paddingHorizontal: 8, paddingVertical: 4, borderRadius: Radius.sm, borderWidth: 1, borderColor: '#86EFAC' },
  remiseBadgeText: { fontFamily: 'IBMPlexMono_700Bold', fontSize: 11, color: '#15803D' },
  actionBtnSmall: { width: 34, height: 34, borderRadius: Radius.full, backgroundColor: Colors.surfaceContainerLow, borderWidth: 1, borderColor: Colors.line, alignItems: 'center', justifyContent: 'center' },
  actionBtnDangerSmall: { width: 34, height: 34, borderRadius: Radius.full, backgroundColor: '#FEE2E2', borderWidth: 1, borderColor: '#FCA5A5', alignItems: 'center', justifyContent: 'center' },
  stockBadge: { backgroundColor: '#FEE2E2', borderRadius: Radius.full, paddingHorizontal: 8, paddingVertical: 2 },
  stockBadgeText: { fontFamily: 'IBMPlexMono_600SemiBold', fontSize: 10, color: '#EF4444' },
  cartRowWarning: { borderColor: '#EF4444', backgroundColor: '#FEF2F2', borderWidth: 1.5 },
  stockAlertBanner: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: '#FEE2E2', paddingHorizontal: 10, paddingVertical: 6, borderRadius: Radius.md, marginTop: 8, borderWidth: 1, borderColor: '#FCA5A5' },
  stockAlertText: { fontFamily: 'Inter_700Bold', fontSize: 11, color: '#B91C1C', flex: 1 },
  stockStatusContainer: { marginTop: 8, paddingTop: 6, borderTopWidth: 1, borderTopColor: Colors.line },
  stockStatusPillGreen: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: '#F0FDF4', paddingHorizontal: 10, paddingVertical: 5, borderRadius: Radius.full, alignSelf: 'flex-start', borderWidth: 1, borderColor: '#DCFCE7' },
  stockDotGreen: { width: 6, height: 6, borderRadius: 3, backgroundColor: '#16A34A' },
  stockStatusPillGreenText: { fontFamily: 'Inter_500Medium', fontSize: 11, color: '#15803D' },
  qtyControl: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  qtyBtn: {
    width: 32, height: 32, borderRadius: Radius.full,
    backgroundColor: Colors.surfaceContainerLow,
    alignItems: 'center', justifyContent: 'center',
    borderWidth: 1, borderColor: Colors.line,
  },
  qtyText: { fontFamily: 'IBMPlexMono_700Bold', fontSize: 16, color: Colors.ink, minWidth: 22, textAlign: 'center' },
  qtyInput: { fontFamily: 'IBMPlexMono_700Bold', fontSize: 16, color: Colors.ink, minWidth: 38, textAlign: 'center', borderBottomWidth: 1.5, borderBottomColor: Colors.marigold, paddingVertical: 2 },

  // Total & Mode de paiement
  totalSection: { marginTop: 12, backgroundColor: Colors.surface, padding: 16, borderRadius: Radius.lg, borderWidth: 1, borderColor: Colors.line },
  modePaiementLabel: { fontFamily: 'IBMPlexMono_600SemiBold', fontSize: 10, letterSpacing: 0.8, color: Colors.muted, marginBottom: 8, textTransform: 'uppercase' },
  modePaiementRow: { flexDirection: 'row', gap: 8, marginBottom: 12 },
  modePill: {
    flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6,
    paddingVertical: 10, paddingHorizontal: 12, borderRadius: Radius.md,
    backgroundColor: Colors.surfaceContainerLow, borderWidth: 1, borderColor: Colors.line,
  },
  modePillActive: { backgroundColor: '#FEF3C7', borderColor: '#F59E0B' },
  modePillText: { fontFamily: 'Inter_600SemiBold', fontSize: 12, color: Colors.inkSoft },
  modePillTextActive: { color: '#0F172A', fontFamily: 'Inter_700Bold' },
  dashedDivider: { height: 1, borderTopWidth: 1, borderTopColor: Colors.line, borderStyle: 'dashed', marginBottom: 12 },
  totalRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  totalLabel: { fontFamily: 'IBMPlexMono_600SemiBold', fontSize: 13, letterSpacing: 1, color: Colors.inkSoft, textTransform: 'uppercase' },
  totalAmount: { fontFamily: 'IBMPlexMono_700Bold', fontSize: 26, color: Colors.ink },

  // Rendu de monnaie
  rendueSection: { marginTop: 12, padding: 12, backgroundColor: Colors.surfaceContainerLow, borderRadius: Radius.md, gap: 8 },
  rendueInputRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  rendueInput: { flex: 1, height: 44, borderWidth: 1, borderColor: Colors.line, borderRadius: Radius.md, paddingHorizontal: 12, fontFamily: 'IBMPlexMono_700Bold', fontSize: 18, color: Colors.ink, backgroundColor: Colors.surface },
  rendueDevise: { fontFamily: 'Inter_600SemiBold', fontSize: 13, color: Colors.muted },
  billetsRow: { flexDirection: 'row', gap: 6, flexWrap: 'wrap' },
  billetPill: { paddingHorizontal: 12, paddingVertical: 6, backgroundColor: Colors.surface, borderRadius: Radius.full, borderWidth: 1, borderColor: Colors.line },
  billetPillText: { fontFamily: 'IBMPlexMono_600SemiBold', fontSize: 12, color: Colors.ink },
  monnaieRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', backgroundColor: '#D1FAE5', borderRadius: Radius.md, paddingHorizontal: 12, paddingVertical: 8 },
  monnaieLabel: { fontFamily: 'Inter_600SemiBold', fontSize: 13, color: '#065F46' },
  monnaieAmount: { fontFamily: 'IBMPlexMono_700Bold', fontSize: 18, color: '#065F46' },
  monnaieInsuff: { fontFamily: 'Inter_500Medium', fontSize: 12, color: Colors.alert, textAlign: 'center' },

  // Footer
  footer: {
    position: 'absolute', bottom: 0, left: 0, right: 0,
    padding: Spacing.marginPage,
    backgroundColor: Colors.surface,
    borderTopWidth: 1, borderTopColor: Colors.line,
    shadowColor: '#000', shadowOffset: { width: 0, height: -4 }, shadowOpacity: 0.05, shadowRadius: 8, elevation: 8,
  },
  btnValider: {
    backgroundColor: '#F59E0B',
    borderRadius: Radius.lg, height: 56,
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10,
    shadowColor: '#F59E0B', shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.35, shadowRadius: 10, elevation: 8,
  },
  btnDisabled: { opacity: 0.5 },
  btnValiderText: { fontFamily: 'SpaceGrotesk_700Bold', fontSize: 16, color: '#0F172A' },
});
