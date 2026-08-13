import React, { useEffect, useState, useCallback } from 'react';
import {
  View, Text, ScrollView, TouchableOpacity, StyleSheet,
  SafeAreaView, Platform, Alert, ActivityIndicator, Modal, TextInput, KeyboardAvoidingView,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useLocalSearchParams, router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { supabase } from '@/lib/supabase';
import { APP_NAME, formatQuantiteAvecUnite, formatLigneVenteTicket } from '@/lib/config';
import { Colors, Spacing, Radius, formatMontant, formatTicketRef } from '@/lib/colors';
import { useAuth } from '@/src/context/AuthContext';
import { useRealtime } from '@/src/context/RealtimeContext';
import { printOrShareReceipt } from '@/src/lib/pdfReceipt';
import type { VenteAvecLignes, Produit, ReliquatClient } from '@/lib/database.types';
import { getOfflineSalesQueue } from '@/src/lib/dbOffline';

interface VenteEnrichie extends VenteAvecLignes {
  vendeur?: { nom: string | null; role: string } | null;
}

export default function TicketScreen() {
  const insets = useSafeAreaInsets();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { profile, boutique } = useAuth();
  const [vente, setVente] = useState<VenteEnrichie | null>(null);
  const [reliquatLinked, setReliquatLinked] = useState<ReliquatClient | null>(null);
  const [loading, setLoading] = useState(true);
  const [modalCreditVisible, setModalCreditVisible] = useState(false);
  const [montantModalCredit, setMontantModalCredit] = useState('');
  const [modeModalCredit, setModeModalCredit] = useState<'especes' | 'momo'>('especes');
  const [savingReglement, setSavingReglement] = useState(false);

  const devise = boutique?.devise === 'XOF' ? 'FCFA' : (boutique?.devise ?? 'FCFA');
  const isGerantOrProprietaire = profile?.role === 'proprietaire' || profile?.role === 'gerant' || profile?.role === 'admin';

  const load = useCallback(async () => {
    if (!id) return;

    if (id.startsWith('offline_')) {
      const salesQueue = await getOfflineSalesQueue();
      const offlineSale = salesQueue.find(s => s.id === id);
      if (offlineSale) {
        setVente({
          id: offlineSale.id,
          boutique_id: offlineSale.boutique_id,
          vendeur_id: offlineSale.vendeur_id,
          total: offlineSale.total,
          mode_paiement: offlineSale.mode_paiement,
          statut_credit: offlineSale.mode_paiement === 'credit' ? 'en_attente' : 'non_applicable',
          client_nom: offlineSale.client_nom || null,
          client_telephone: offlineSale.client_telephone || null,
          montant_recu: offlineSale.total,
          monnaie_rendue: 0,
          annulee: false,
          created_at: offlineSale.created_at,
          lignes_vente: offlineSale.items.map(item => ({
            id: `line_${Math.random()}`,
            vente_id: offlineSale.id,
            produit_id: item.produit_id,
            quantite: item.quantite,
            prix_unitaire: item.prix_unitaire,
            prix_achat_unitaire: item.prix_achat_unitaire ?? 0,
            produits: { nom: item.nom, unite: 'piece', contenance: 1, categorie: 'Hors-Ligne' },
          })),
          vendeur: { nom: profile?.nom ?? 'Caissier', role: profile?.role ?? 'employe' },
        } as any);
      }
      setLoading(false);
      return;
    }
    const { data } = await supabase
      .from('ventes')
      .select('*, lignes_vente(*, produits(nom, unite, contenance, categorie)), vendeur:profils!ventes_vendeur_id_fkey(nom, role)')
      .eq('id', id)
      .single();

    if (data) {
      if (profile?.role !== 'admin' && data.boutique_id !== profile?.boutique_id) {
        Alert.alert(
          '⛔ Reçu non valide pour cette boutique',
          'Ce reçu appartient à une autre boutique et ne peut pas être consulté.',
          [{ text: 'Retour', onPress: () => router.back() }]
        );
        setVente(null);
        return;
      }
      setVente(data as VenteEnrichie);

      const { data: relData } = await supabase
        .from('reliquats_clients')
        .select('*')
        .eq('vente_id', id)
        .maybeSingle();

      if (relData) {
        setReliquatLinked(relData as ReliquatClient);
      }
    }
  }, [id, profile?.boutique_id, profile?.role]);

  const openCreditModal = () => {
    const maxRestant = reliquatLinked ? reliquatLinked.montant_restant : vente?.total ?? 0;
    setMontantModalCredit(String(maxRestant));
    setModeModalCredit('especes');
    setModalCreditVisible(true);
  };

  const handleReglerDetteCredit = async () => {
    if (!vente || !profile?.id) return;

    const maxRestant = reliquatLinked ? reliquatLinked.montant_restant : vente.total;
    const valNum = parseFloat(montantModalCredit);

    if (isNaN(valNum) || valNum <= 0) {
      Alert.alert('Montant invalide', 'Veuillez saisir un montant supérieur à 0.');
      return;
    }

    if (valNum > maxRestant) {
      Alert.alert('Montant trop élevé', `Le restant dû est de ${formatMontant(maxRestant, devise)}.`);
      return;
    }

    setSavingReglement(true);
    try {
      if (reliquatLinked) {
        const nouveauRestant = reliquatLinked.montant_restant - valNum;
        const nouveauStatut = nouveauRestant <= 0 ? 'regle' : 'partiel';

        await supabase.from('paiements_reliquats').insert({
          reliquat_id: reliquatLinked.id,
          montant: valNum,
          mode_paiement: modeModalCredit,
          effectue_par: profile.id,
        });

        await supabase.from('reliquats_clients').update({
          montant_restant: nouveauRestant,
          statut: nouveauStatut,
          updated_at: new Date().toISOString(),
        }).eq('id', reliquatLinked.id);

        if (nouveauStatut === 'regle') {
          await supabase.from('ventes').update({
            statut_credit: 'paye',
            mode_remboursement: modeModalCredit,
            date_remboursement: new Date().toISOString(),
          }).eq('id', vente.id);
        } else if (nouveauStatut === 'partiel') {
          await supabase.from('ventes').update({
            statut_credit: 'partiel',
            mode_remboursement: modeModalCredit,
            date_remboursement: new Date().toISOString(),
          }).eq('id', vente.id);
        }
      } else {
        if (valNum >= vente.total) {
          const { error } = await supabase.rpc('regler_dette_credit', {
            p_vente_id: vente.id,
            p_mode_remboursement: modeModalCredit,
          });
          if (error) throw error;
        } else {
          const { data: relNew, error: errRel } = await supabase.from('reliquats_clients').insert({
            boutique_id: vente.boutique_id,
            vente_id: vente.id,
            client_nom: vente.client_nom ?? 'Client',
            client_telephone: vente.client_telephone ?? null,
            type: 'dette_client',
            montant_initial: vente.total,
            montant_restant: vente.total - valNum,
            statut: 'partiel',
            enregistre_par: profile.id,
          }).select().single();

          if (errRel) throw errRel;

          await supabase.from('paiements_reliquats').insert({
            reliquat_id: relNew.id,
            montant: valNum,
            mode_paiement: modeModalCredit,
            effectue_par: profile.id,
          });

          await supabase.from('ventes').update({
            statut_credit: 'partiel',
            mode_remboursement: modeModalCredit,
            date_remboursement: new Date().toISOString(),
          }).eq('id', vente.id);
        }
      }

      setModalCreditVisible(false);
      Alert.alert('Succès', 'Règlement enregistré ! Le ticket a été mis à jour.');
      await load();
    } catch (err: any) {
      Alert.alert('Erreur', err.message ?? 'Impossible d\'enregistrer le règlement');
    } finally {
      setSavingReglement(false);
    }
  };

  const { ventesRefreshSignal, reliquatsRefreshSignal } = useRealtime();

  useEffect(() => { load().finally(() => setLoading(false)); }, [load, ventesRefreshSignal, reliquatsRefreshSignal]);

  const handleAnnuler = () => {
    Alert.alert(
      'Annuler cette vente ?',
      'Cette action est traçable. La vente restera dans l\'historique comme annulée et le stock sera restitué.',
      [
        { text: 'Retour', style: 'cancel' },
        {
          text: 'Confirmer l\'annulation',
          style: 'destructive',
          onPress: async () => {
            try {
              const { error } = await supabase.rpc('annuler_vente_et_restituer_stock', {
                p_vente_id: id,
                p_annule_par: profile!.id,
              });

              if (error) {
                // Fallback manuel si la RPC n'est pas encore déployée
                await supabase.from('ventes').update({
                  annulee: true,
                  annulee_par: profile!.id,
                  annulee_le: new Date().toISOString(),
                }).eq('id', id);

                for (const ligne of vente?.lignes_vente ?? []) {
                  const { data: prod } = await supabase.from('produits').select('stock').eq('id', ligne.produit_id).single();
                  if (prod) {
                    await supabase.from('produits').update({ stock: prod.stock + ligne.quantite }).eq('id', ligne.produit_id);
                    await supabase.from('mouvements_stock').insert({
                      boutique_id: vente!.boutique_id,
                      produit_id: ligne.produit_id,
                      type: 'ajustement_inventaire',
                      quantite: ligne.quantite,
                      motif: `Annulation ${formatTicketRef(id!, vente!.created_at)}`,
                      effectue_par: profile!.id,
                    });
                  }
                }
              }

              Alert.alert('Vente annulée', 'La vente a été annulée et le stock a été restitué.');
              await load();
            } catch (err: any) {
              Alert.alert('Erreur', err.message ?? 'Impossible d\'annuler la vente');
            }
          },
        },
      ]
    );
  };

  const handleImprimerPDF = async () => {
    if (!vente || !boutique) return;
    const items = (vente.lignes_vente ?? []).map((l: any) => ({
      produit: {
        id: l.produit_id,
        nom: l.produits?.nom ?? l.produit?.nom ?? 'Article',
        prix: l.prix_unitaire,
        prix_achat: l.prix_achat_unitaire ?? 0,
        stock: 0,
        seuil_alerte: 5,
        boutique_id: vente.boutique_id,
        created_at: '',
        code_barre: l.produits?.code_barre ?? null,
        code_interne: l.produits?.code_interne ?? null,
        categorie: l.produits?.categorie ?? null,
        unite: l.produits?.unite ?? 'piece',
        contenance: l.produits?.contenance ?? null,
      } as unknown as Produit,
      quantite: l.quantite,
      remise: l.remise ?? 0,
    }));

    const monnaiePDF = (vente.montant_recu && vente.montant_recu > vente.total)
      ? (vente.montant_recu - vente.total)
      : (vente.monnaie_rendue ?? 0);

    await printOrShareReceipt({
      ticketId: formatTicketRef(vente.id, vente.created_at),
      realVenteId: vente.id,
      boutiqueNom: boutique.nom,
      devise: boutique.devise,
      caissierNom: vente.vendeur?.nom || profile?.nom || 'Caissier',
      date: new Date(vente.created_at),
      modePaiement: vente.mode_paiement,
      statutCredit: vente.statut_credit,
      clientNom: vente.client_nom,
      clientTelephone: vente.client_telephone,
      modeRemboursement: vente.mode_remboursement,
      dateRemboursement: vente.date_remboursement,
      montantRecu: vente.mode_paiement === 'credit' ? 0 : vente.montant_recu,
      monnaieRendue: vente.mode_paiement === 'credit' ? 0 : monnaiePDF,
      remiseGlobale: vente.remise ?? 0,
      items,
      total: vente.total,
    });
  };

  if (loading) return <ActivityIndicator size="large" color={Colors.marigold} style={{ flex: 1 }} />;
  if (!vente) return <View style={styles.container}><Text>Ticket introuvable</Text></View>;

  const dateVente = new Date(vente.created_at);
  const dateFormatee = dateVente.toLocaleDateString('fr-FR', { day: '2-digit', month: 'long', year: 'numeric' });
  const heureFormatee = dateVente.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
  const ticketRefExplicit = formatTicketRef(vente.id, vente.created_at);
  const nomVendeur = vente.vendeur?.nom || profile?.nom || 'Caissier';
  const roleVendeur = (vente.vendeur?.role || profile?.role || 'employe').toUpperCase();

  return (
    <SafeAreaView style={styles.container}>
      <View style={[styles.navBar, { paddingTop: Platform.OS === 'ios' ? 8 : (insets.top > 0 ? insets.top + 4 : 12) }]}>
        <TouchableOpacity style={styles.backBtn} onPress={() => router.back()}>
          <Ionicons name="arrow-back" size={20} color={Colors.ink} />
        </TouchableOpacity>
        <Text style={styles.navTitle}>Ticket de caisse</Text>
        <View style={{ width: 36 }} />
      </View>

      <ScrollView contentContainerStyle={styles.scroll}>
        {/* Reçu Papier Style Card */}
        <View style={styles.ticketPaperCard}>
          {/* Header */}
          <View style={styles.ticketHeader}>
            <View style={styles.storeIconCircle}>
              <Ionicons name="storefront" size={24} color={Colors.marigold} />
            </View>
            <Text style={styles.boutiqueName}>{boutique?.nom ?? '—'}</Text>
            <Text style={styles.ticketRef}>{ticketRefExplicit}</Text>
            <Text style={styles.ticketDate}>
              Le {dateFormatee} à {heureFormatee}
            </Text>
          </View>

          {/* Vendeur / Caissier Card */}
          <View style={styles.vendeurBadgeRow}>
            <View style={styles.vendeurLeft}>
              <Ionicons name="person-circle-outline" size={20} color={Colors.inkSoft} />
              <View>
                <Text style={styles.vendeurTitle}>Enregistré par</Text>
                <Text style={styles.vendeurNom}>{nomVendeur}</Text>
              </View>
            </View>
            <View style={styles.rolePill}>
              <Text style={styles.rolePillText}>{roleVendeur}</Text>
            </View>
          </View>

          {/* Statut Payé / Crédit / Annulé */}
          <View style={[
            styles.statutBanner,
            {
              backgroundColor: vente.annulee
                ? '#FEE2E2'
                : (vente.mode_paiement === 'credit' && vente.statut_credit !== 'paye' ? '#FEF3C7' : '#DCFCE7')
            }
          ]}>
            <Ionicons
              name={
                vente.annulee
                  ? 'close-circle'
                  : (vente.mode_paiement === 'credit' && vente.statut_credit !== 'paye' ? 'time-outline' : 'checkmark-circle')
              }
              size={18}
              color={
                vente.annulee
                  ? Colors.alert
                  : (vente.mode_paiement === 'credit' && vente.statut_credit !== 'paye' ? '#D97706' : Colors.marketGreen)
              }
            />
            <Text style={[
              styles.statutBannerText,
              {
                color: vente.annulee
                  ? Colors.alert
                  : (vente.mode_paiement === 'credit' && vente.statut_credit !== 'paye' ? '#92400E' : Colors.marketGreen)
              }
            ]}>
              {vente.annulee
                ? 'Vente Annulée'
                : (vente.mode_paiement === 'credit'
                    ? (vente.statut_credit === 'paye' ? 'Vente à Crédit Réglée' : 'Vente à Crédit (En attente)')
                    : 'Vente Payée & Validée')}
            </Text>
          </View>

          {/* Reliquat monnaie (Affiché SEULEMENT si type monnaie_due) */}
          {reliquatLinked && reliquatLinked.type === 'monnaie_due' && (
            <View style={{
              backgroundColor: reliquatLinked.statut === 'regle' ? '#F0FDF4' : '#FFFBEB',
              borderWidth: 1,
              borderColor: reliquatLinked.statut === 'regle' ? '#DCFCE7' : '#FCD34D',
              borderRadius: Radius.md,
              padding: 14,
              gap: 8,
            }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                <Ionicons name={reliquatLinked.statut === 'regle' ? "checkmark-circle" : "time-outline"} size={18} color={reliquatLinked.statut === 'regle' ? '#15803D' : '#D97706'} />
                <Text style={{ fontFamily: 'SpaceGrotesk_700Bold', fontSize: 14, color: reliquatLinked.statut === 'regle' ? '#15803D' : '#D97706' }}>
                  {reliquatLinked.statut === 'regle' ? 'Monnaie totalement remise' : `Reliquat monnaie : ${reliquatLinked.client_nom}`}
                </Text>
              </View>
              <Text style={{ fontFamily: 'Inter_400Regular', fontSize: 12, color: Colors.inkSoft }}>
                {reliquatLinked.statut === 'regle'
                  ? `La monnaie de ${formatMontant(reliquatLinked.montant_initial, devise)} a été entièrement remise au client.`
                  : `Monnaie restante à rembourser : ${formatMontant(reliquatLinked.montant_restant, devise)} sur ${formatMontant(reliquatLinked.montant_initial, devise)} initial.`}
              </Text>
              {reliquatLinked.statut !== 'regle' && (
                <TouchableOpacity
                  style={{ backgroundColor: Colors.marigold, paddingHorizontal: 14, paddingVertical: 8, borderRadius: Radius.full, alignSelf: 'flex-start', marginTop: 2 }}
                  onPress={() => router.push('/reliquats')}
                >
                  <Text style={{ fontFamily: 'Inter_700Bold', fontSize: 12, color: Colors.ink }}>Rembourser la monnaie ➔</Text>
                </TouchableOpacity>
              )}
            </View>
          )}

          {/* Vente à Crédit Client */}
          {vente.mode_paiement === 'credit' && (
            <View style={{
              backgroundColor: vente.statut_credit === 'paye' ? '#F0FDF4' : (reliquatLinked && reliquatLinked.statut === 'partiel' ? '#FEF3C7' : '#FFFBEB'),
              borderWidth: 1,
              borderColor: vente.statut_credit === 'paye' ? '#10B981' : '#FCD34D',
              borderRadius: Radius.md,
              padding: 14,
              gap: 8,
            }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                <Ionicons
                  name={vente.statut_credit === 'paye' ? "checkmark-circle" : (reliquatLinked && reliquatLinked.statut === 'partiel' ? "pie-chart-outline" : "card-outline")}
                  size={18}
                  color={vente.statut_credit === 'paye' ? '#059669' : '#D97706'}
                />
                <Text style={{ fontFamily: 'SpaceGrotesk_700Bold', fontSize: 14, color: vente.statut_credit === 'paye' ? '#065F46' : '#92400E' }}>
                  {vente.statut_credit === 'paye'
                    ? 'Vente à Crédit Réglée'
                    : (reliquatLinked && reliquatLinked.statut === 'partiel' ? 'Vente à Crédit (Règlement Partiel)' : 'Vente à Crédit Client')}
                </Text>
              </View>
              
              <Text style={{ fontFamily: 'Inter_600SemiBold', fontSize: 13, color: Colors.ink }}>
                Client : <Text style={{ fontFamily: 'Inter_700Bold' }}>{vente.client_nom ?? 'Client non spécifié'}</Text>
                {vente.client_telephone ? ` (${vente.client_telephone})` : ''}
              </Text>

              {vente.statut_credit === 'paye' ? (
                <View style={{ backgroundColor: '#DCFCE7', padding: 8, borderRadius: Radius.sm }}>
                  <Text style={{ fontFamily: 'Inter_600SemiBold', fontSize: 12, color: '#15803D' }}>
                    Réglé par {vente.mode_remboursement === 'momo' ? 'Mobile Money' : 'Espèces'} 
                    {vente.date_remboursement ? ` le ${new Date(vente.date_remboursement).toLocaleDateString('fr-FR')}` : ''}
                  </Text>
                </View>
              ) : (
                <View style={{ gap: 8 }}>
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                    <Text style={{ fontFamily: 'Inter_500Medium', fontSize: 12, color: '#B45309' }}>Achat initial :</Text>
                    <Text style={{ fontFamily: 'IBMPlexMono_600SemiBold', fontSize: 13, color: Colors.ink }}>{formatMontant(vente.total, devise)}</Text>
                  </View>

                  {reliquatLinked && reliquatLinked.statut === 'partiel' && (
                    <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                      <Text style={{ fontFamily: 'Inter_500Medium', fontSize: 12, color: '#15803D' }}>Déjà réglé par le client :</Text>
                      <Text style={{ fontFamily: 'IBMPlexMono_600SemiBold', fontSize: 13, color: '#15803D' }}>
                        {formatMontant(reliquatLinked.montant_initial - reliquatLinked.montant_restant, devise)}
                      </Text>
                    </View>
                  )}

                  <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingTop: 4, borderTopWidth: 1, borderTopColor: '#FDE68A' }}>
                    <Text style={{ fontFamily: 'Inter_700Bold', fontSize: 12, color: '#92400E' }}>Dette restante :</Text>
                    <Text style={{ fontFamily: 'IBMPlexMono_700Bold', fontSize: 16, color: '#7C3AED' }}>
                      {formatMontant(reliquatLinked ? reliquatLinked.montant_restant : vente.total, devise)}
                    </Text>
                  </View>

                  <TouchableOpacity
                    style={{ backgroundColor: '#7C3AED', paddingHorizontal: 14, paddingVertical: 10, borderRadius: Radius.md, alignItems: 'center', marginTop: 4 }}
                    onPress={openCreditModal}
                  >
                    <Text style={{ fontFamily: 'Inter_700Bold', fontSize: 13, color: '#FFFFFF' }}>Encaisser le règlement de la dette ➔</Text>
                  </TouchableOpacity>
                </View>
              )}
            </View>
          )}

          <View style={styles.paymentMethodRow}>
            <Text style={styles.paymentMethodLabel}>Règlement :</Text>
            <View style={styles.paymentMethodPill}>
              <Ionicons
                name={vente.mode_paiement === 'credit' ? 'card-outline' : (vente.mode_paiement === 'momo' ? 'phone-portrait-outline' : 'cash-outline')}
                size={14}
                color={Colors.ink}
              />
              <Text style={styles.paymentMethodText}>
                {vente.mode_paiement === 'credit'
                  ? (vente.statut_credit === 'paye' ? 'Crédit (Payé)' : 'Vente à Crédit')
                  : (vente.mode_paiement === 'momo' ? 'Mobile Money (MoMo)' : 'Espèces')}
              </Text>
            </View>
          </View>

          <View style={styles.dashedDivider} />

          {/* Lignes d'articles */}
          <View style={styles.lignesContainer}>
            <Text style={styles.lignesHeaderLabel}>ARTICLES COMMANDÉS</Text>
            {(vente.lignes_vente ?? []).map((ligne: any) => {
              const ligneSubtotal = Math.max(0, (ligne.quantite * ligne.prix_unitaire) - (ligne.remise ?? 0));
              const qtyFormatted = formatLigneVenteTicket(
                ligne.quantite,
                ligne.produits?.unite ?? ligne.produit?.unite ?? 'piece',
                ligne.produits?.contenance ?? ligne.produit?.contenance
              );

              return (
                <View key={ligne.id} style={styles.ligneRowCard}>
                  <View style={styles.ligneRowHeader}>
                    <Text style={styles.ligneNom}>{ligne.produits?.nom ?? ligne.produit?.nom ?? '—'}</Text>
                    <Text style={styles.ligneSousTotal}>{formatMontant(ligneSubtotal, devise)}</Text>
                  </View>

                  <View style={styles.ligneMetaContainer}>
                    <Text style={styles.ligneDetail}>
                      {qtyFormatted} × {formatMontant(ligne.prix_unitaire, devise)}
                    </Text>

                    {ligne.remise > 0 && (
                      <View style={styles.remiseLigneBadge}>
                        <Text style={styles.remiseLigneBadgeText}>
                          Remise article : -{formatMontant(ligne.remise, devise)}
                        </Text>
                      </View>
                    )}
                  </View>
                </View>
              );
            })}
          </View>

          <View style={styles.dashedDivider} />

          {/* Total & Remises & Paiement */}
          {(() => {
            const totalRemisesLignes = (vente.lignes_vente ?? []).reduce((acc: number, l: any) => acc + (l.remise ?? 0), 0);
            const remiseTicket = vente.remise ?? 0;
            const totalRemises = totalRemisesLignes + remiseTicket;
            const sousTotalBrut = vente.total + totalRemises;

            return (
              <View style={styles.totalBlock}>
                {totalRemises > 0 && (
                  <View style={{ gap: 6, backgroundColor: '#F0FDF4', padding: 12, borderRadius: Radius.md, borderWidth: 1, borderColor: '#DCFCE7' }}>
                    <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                      <Text style={{ fontFamily: 'Inter_500Medium', fontSize: 12, color: Colors.muted }}>Sous-total brut</Text>
                      <Text style={{ fontFamily: 'IBMPlexMono_600SemiBold', fontSize: 13, color: Colors.inkSoft }}>{formatMontant(sousTotalBrut, devise)}</Text>
                    </View>

                    {totalRemisesLignes > 0 && (
                      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                        <Text style={{ fontFamily: 'Inter_500Medium', fontSize: 11, color: '#15803D' }}>· Remises sur articles</Text>
                        <Text style={{ fontFamily: 'IBMPlexMono_600SemiBold', fontSize: 12, color: '#15803D' }}>-{formatMontant(totalRemisesLignes, devise)}</Text>
                      </View>
                    )}

                    {remiseTicket > 0 && (
                      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                        <Text style={{ fontFamily: 'Inter_500Medium', fontSize: 11, color: '#15803D' }}>· Remise globale ticket</Text>
                        <Text style={{ fontFamily: 'IBMPlexMono_600SemiBold', fontSize: 12, color: '#15803D' }}>-{formatMontant(remiseTicket, devise)}</Text>
                      </View>
                    )}

                    <View style={{ height: 1, backgroundColor: '#86EFAC', marginVertical: 2 }} />

                    <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                      <Text style={{ fontFamily: 'Inter_700Bold', fontSize: 12, color: '#15803D' }}>Total remises accordées</Text>
                      <Text style={{ fontFamily: 'IBMPlexMono_700Bold', fontSize: 13, color: '#15803D' }}>-{formatMontant(totalRemises, devise)}</Text>
                    </View>
                  </View>
                )}

                <View style={styles.totalRow}>
                  <Text style={styles.totalLabel}>TOTAL NET</Text>
                  <Text style={styles.totalValue}>{formatMontant(vente.total, devise)}</Text>
                </View>

                {vente.mode_paiement === 'credit' ? (
                  vente.statut_credit === 'paye' ? (
                    <View style={[styles.paiementRow, { backgroundColor: '#F0FDF4', borderRadius: Radius.sm, paddingHorizontal: 8, paddingVertical: 4 }]}>
                      <Ionicons name="checkmark-circle-outline" size={16} color="#16A34A" />
                      <Text style={[styles.paiementLabel, { color: '#16A34A', fontFamily: 'Inter_700Bold' }]}>
                        Réglé ({vente.mode_remboursement === 'momo' ? 'Mobile Money' : 'Espèces'})
                      </Text>
                      <Text style={[styles.paiementMontant, { color: '#16A34A' }]}>
                        {formatMontant(vente.total, devise)}
                      </Text>
                    </View>
                  ) : (
                    <View style={[styles.paiementRow, { backgroundColor: '#FFFBEB', borderRadius: Radius.sm, paddingHorizontal: 8, paddingVertical: 4 }]}>
                      <Ionicons name="time-outline" size={16} color="#D97706" />
                      <Text style={[styles.paiementLabel, { color: '#D97706', fontFamily: 'Inter_700Bold' }]}>
                        {reliquatLinked && reliquatLinked.statut === 'partiel' ? 'Règlement partiel' : 'Règlement en attente'}
                      </Text>
                      <Text style={[styles.paiementMontant, { color: '#D97706' }]}>
                        Restant : {formatMontant(reliquatLinked ? reliquatLinked.montant_restant : vente.total, devise)}
                      </Text>
                    </View>
                  )
                ) : (
                  <>
                    {vente.montant_recu != null && vente.montant_recu > 0 && (
                      <View style={styles.paiementRow}>
                        <Ionicons name="wallet-outline" size={16} color={Colors.inkSoft} />
                        <Text style={styles.paiementLabel}>Montant reçu</Text>
                        <Text style={styles.paiementMontant}>{formatMontant(vente.montant_recu, devise)}</Text>
                      </View>
                    )}

                    {vente.monnaie_rendue != null && vente.monnaie_rendue >= 0 && vente.mode_paiement !== 'momo' && (
                      <View style={[styles.paiementRow, reliquatLinked && reliquatLinked.montant_restant > 0 ? { backgroundColor: '#FFFBEB', borderRadius: Radius.sm, paddingHorizontal: 8, paddingVertical: 4 } : { backgroundColor: '#F0FDF4', borderRadius: Radius.sm, paddingHorizontal: 8, paddingVertical: 4 }]}>
                        <Ionicons name="swap-horizontal-outline" size={16} color={reliquatLinked && reliquatLinked.montant_restant > 0 ? '#D97706' : '#16A34A'} />
                        <Text style={[styles.paiementLabel, { color: reliquatLinked && reliquatLinked.montant_restant > 0 ? '#D97706' : '#16A34A', fontFamily: 'Inter_700Bold' }]}>
                          {reliquatLinked && reliquatLinked.montant_restant > 0 ? 'Monnaie remise en espèces' : 'Monnaie rendue'}
                        </Text>
                        <Text style={[styles.paiementMontant, { color: reliquatLinked && reliquatLinked.montant_restant > 0 ? '#D97706' : '#16A34A' }]}>
                          {formatMontant(vente.monnaie_rendue, devise)}
                        </Text>
                      </View>
                    )}
                  </>
                )}
              </View>
            );
          })()}
        </View>

        {/* Action Buttons */}
        <View style={styles.actions}>
          <TouchableOpacity style={styles.btnPartager} onPress={handleImprimerPDF}>
            <Ionicons name="print-outline" size={20} color={Colors.ink} />
            <Text style={styles.btnPartagerText}>Imprimer / Exporter le reçu (PDF)</Text>
          </TouchableOpacity>

          {isGerantOrProprietaire && !vente.annulee && (
            <TouchableOpacity style={styles.btnAnnuler} onPress={handleAnnuler}>
              <Ionicons name="close-circle-outline" size={18} color={Colors.alert} />
              <Text style={styles.btnAnnulerText}>Annuler cette vente</Text>
            </TouchableOpacity>
          )}
        </View>
      </ScrollView>

      {/* Modal de règlement de la dette */}
      {modalCreditVisible && (
        <Modal visible={modalCreditVisible} transparent animationType="slide" onRequestClose={() => setModalCreditVisible(false)}>
          <KeyboardAvoidingView
            style={{ flex: 1, backgroundColor: 'rgba(15, 23, 42, 0.6)', justifyContent: 'flex-end' }}
            behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          >
            <View style={{ backgroundColor: Colors.surface, borderTopLeftRadius: Radius.xl, borderTopRightRadius: Radius.xl, padding: 20, gap: 12, maxHeight: '85%' }}>
              <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                  <Text style={{ fontFamily: 'SpaceGrotesk_700Bold', fontSize: 17, color: Colors.ink }}>Encaisser le Règlement</Text>
                  <TouchableOpacity onPress={() => setModalCreditVisible(false)}>
                    <Ionicons name="close" size={24} color={Colors.ink} />
                  </TouchableOpacity>
                </View>

                {(() => {
                  const maxRestant = reliquatLinked ? reliquatLinked.montant_restant : vente.total;
                  return (
                    <View style={{ gap: 12 }}>
                      <Text style={{ fontFamily: 'Inter_500Medium', fontSize: 13, color: Colors.inkSoft }}>
                        Règlement pour le client <Text style={{ fontFamily: 'Inter_700Bold', color: Colors.ink }}>{vente.client_nom}</Text>.
                      </Text>

                      <Text style={{ fontFamily: 'Inter_600SemiBold', fontSize: 12, color: Colors.inkSoft }}>Moyen de paiement reçu *</Text>
                      <View style={{ flexDirection: 'row', gap: 8 }}>
                        <TouchableOpacity
                          style={{
                            flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, height: 46, borderRadius: Radius.md,
                            backgroundColor: modeModalCredit === 'especes' ? '#0F172A' : Colors.surfaceContainerLow,
                            borderWidth: 1.5, borderColor: modeModalCredit === 'especes' ? '#0F172A' : Colors.line
                          }}
                          onPress={() => setModeModalCredit('especes')}
                        >
                          <Ionicons name="cash-outline" size={18} color={modeModalCredit === 'especes' ? '#F59E0B' : Colors.muted} />
                          <Text style={{ fontFamily: 'Inter_700Bold', fontSize: 13, color: modeModalCredit === 'especes' ? '#FFF' : Colors.inkSoft }}>Espèces</Text>
                        </TouchableOpacity>

                        <TouchableOpacity
                          style={{
                            flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, height: 46, borderRadius: Radius.md,
                            backgroundColor: modeModalCredit === 'momo' ? '#0F172A' : Colors.surfaceContainerLow,
                            borderWidth: 1.5, borderColor: modeModalCredit === 'momo' ? '#0F172A' : Colors.line
                          }}
                          onPress={() => setModeModalCredit('momo')}
                        >
                          <Ionicons name="phone-portrait-outline" size={18} color={modeModalCredit === 'momo' ? '#38BDF8' : Colors.muted} />
                          <Text style={{ fontFamily: 'Inter_700Bold', fontSize: 13, color: modeModalCredit === 'momo' ? '#FFF' : Colors.inkSoft }}>MoMo</Text>
                        </TouchableOpacity>
                      </View>

                      <Text style={{ fontFamily: 'Inter_600SemiBold', fontSize: 12, color: Colors.inkSoft }}>
                        Montant versé par le client ({devise}) *
                      </Text>

                      <View style={{ flexDirection: 'row', gap: 8 }}>
                        <TextInput
                          style={{
                            flex: 1, height: 46, backgroundColor: Colors.surfaceContainerLow, borderWidth: 1, borderColor: Colors.line, borderRadius: Radius.md, paddingHorizontal: 12,
                            fontFamily: 'IBMPlexMono_700Bold', fontSize: 18, color: Colors.ink
                          }}
                          placeholder={`max ${formatMontant(maxRestant, devise)}`}
                          value={montantModalCredit}
                          onChangeText={(text) => {
                            const cleaned = text.replace(/[^0-9.]/g, '');
                            if (!cleaned) {
                              setMontantModalCredit('');
                              return;
                            }
                            const val = parseFloat(cleaned);
                            if (!isNaN(val) && val > maxRestant) {
                              setMontantModalCredit(String(maxRestant));
                            } else {
                              setMontantModalCredit(cleaned);
                            }
                          }}
                          keyboardType="numeric"
                        />
                        <TouchableOpacity
                          style={{ backgroundColor: '#0F172A', paddingHorizontal: 12, justifyContent: 'center', borderRadius: Radius.md }}
                          onPress={() => setMontantModalCredit(String(maxRestant))}
                        >
                          <Text style={{ fontFamily: 'Inter_700Bold', fontSize: 11, color: '#FFF' }}>Tout solder</Text>
                        </TouchableOpacity>
                      </View>

                      <TouchableOpacity
                        style={{ backgroundColor: '#7C3AED', height: 48, borderRadius: Radius.md, alignItems: 'center', justifyContent: 'center', marginTop: 8 }}
                        onPress={handleReglerDetteCredit}
                        disabled={savingReglement}
                      >
                        {savingReglement ? (
                          <ActivityIndicator color="#FFF" />
                        ) : (
                          <Text style={{ fontFamily: 'Inter_700Bold', fontSize: 14, color: '#FFFFFF' }}>
                            Valider l'encaissement de {formatMontant(parseFloat(montantModalCredit) || 0, devise)}
                          </Text>
                        )}
                      </TouchableOpacity>
                    </View>
                  );
                })()}
              </ScrollView>
            </View>
          </KeyboardAvoidingView>
        </Modal>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.paper },
  navBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: Spacing.marginPage, paddingTop: Platform.OS === 'android' ? Spacing.stackMd : 8, paddingBottom: 12, borderBottomWidth: 1, borderBottomColor: Colors.line, backgroundColor: Colors.surfaceContainerLowest },
  backBtn: { width: 36, height: 36, borderRadius: Radius.full, backgroundColor: Colors.surfaceContainerHigh, alignItems: 'center', justifyContent: 'center' },
  navTitle: { fontFamily: 'SpaceGrotesk_700Bold', fontSize: 17, color: Colors.ink },
  scroll: { padding: Spacing.marginPage, gap: 16, paddingBottom: 80 },
  ticketPaperCard: { backgroundColor: Colors.surfaceContainerLowest, borderWidth: 1, borderColor: Colors.line, borderRadius: Radius.lg, padding: Spacing.stackMd, gap: 14 },
  ticketHeader: { alignItems: 'center', gap: 4 },
  storeIconCircle: { width: 52, height: 52, borderRadius: 26, backgroundColor: Colors.primaryContainer, alignItems: 'center', justifyContent: 'center', marginBottom: 4 },
  boutiqueName: { fontFamily: 'SpaceGrotesk_700Bold', fontSize: 22, color: Colors.ink, textAlign: 'center' },
  ticketRef: { fontFamily: 'IBMPlexMono_700Bold', fontSize: 15, color: Colors.marigold, letterSpacing: 0.5 },
  ticketDate: { fontFamily: 'IBMPlexMono_400Regular', fontSize: 12, color: Colors.muted },
  vendeurBadgeRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', backgroundColor: Colors.surfaceContainerHigh, borderRadius: Radius.md, padding: 12 },
  vendeurLeft: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  vendeurTitle: { fontFamily: 'IBMPlexMono_400Regular', fontSize: 10, color: Colors.muted, textTransform: 'uppercase' },
  vendeurNom: { fontFamily: 'Inter_600SemiBold', fontSize: 14, color: Colors.ink },
  rolePill: { backgroundColor: Colors.paper, borderRadius: Radius.full, paddingHorizontal: 10, paddingVertical: 4, borderWidth: 1, borderColor: Colors.line },
  rolePillText: { fontFamily: 'IBMPlexMono_600SemiBold', fontSize: 10, color: Colors.inkSoft },
  statutBanner: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, borderRadius: Radius.md, paddingVertical: 8 },
  statutBannerText: { fontFamily: 'IBMPlexMono_700Bold', fontSize: 13 },
  paymentMethodRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', backgroundColor: Colors.surfaceContainerLow, paddingHorizontal: 12, paddingVertical: 8, borderRadius: Radius.md },
  paymentMethodLabel: { fontFamily: 'Inter_500Medium', fontSize: 12, color: Colors.muted },
  paymentMethodPill: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: Colors.surface, paddingHorizontal: 10, paddingVertical: 4, borderRadius: Radius.full, borderWidth: 1, borderColor: Colors.line },
  paymentMethodText: { fontFamily: 'Inter_700Bold', fontSize: 12, color: Colors.ink },
  dashedDivider: { height: 1, borderTopWidth: 1, borderTopColor: Colors.line, borderStyle: 'dashed' },
  lignesContainer: { gap: 12 },
  lignesHeaderLabel: { fontFamily: 'IBMPlexMono_600SemiBold', fontSize: 10, letterSpacing: 1, color: Colors.muted, textTransform: 'uppercase', marginBottom: 2 },
  ligneRowCard: { paddingBottom: 10, borderBottomWidth: 1, borderBottomColor: Colors.line, gap: 4 },
  ligneRowHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12 },
  ligneNom: { flex: 1, fontFamily: 'Inter_700Bold', fontSize: 15, color: Colors.ink },
  ligneSousTotal: { fontFamily: 'IBMPlexMono_700Bold', fontSize: 15, color: Colors.ink },
  ligneMetaContainer: { gap: 4 },
  ligneDetail: { fontFamily: 'IBMPlexMono_500Medium', fontSize: 13, color: Colors.inkSoft },
  remiseLigneBadge: { backgroundColor: '#DCFCE7', paddingHorizontal: 8, paddingVertical: 3, borderRadius: Radius.sm, alignSelf: 'flex-start', borderWidth: 1, borderColor: '#86EFAC' },
  remiseLigneBadgeText: { fontFamily: 'IBMPlexMono_700Bold', fontSize: 11, color: '#15803D' },
  totalBlock: { gap: 10 },
  totalRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  totalLabel: { fontFamily: 'SpaceGrotesk_700Bold', fontSize: 16, color: Colors.ink },
  totalValue: { fontFamily: 'IBMPlexMono_700Bold', fontSize: 24, color: Colors.ink },
  paiementRow: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: Colors.surface, borderRadius: Radius.md, padding: 10, borderWidth: 1, borderColor: Colors.line },
  paiementLabel: { flex: 1, fontFamily: 'Inter_600SemiBold', fontSize: 13, color: Colors.inkSoft },
  paiementMontant: { fontFamily: 'IBMPlexMono_700Bold', fontSize: 13, color: Colors.ink },
  actions: { gap: 10 },
  btnPartager: { backgroundColor: Colors.marigold, borderRadius: Radius.lg, height: 54, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10, shadowColor: Colors.marigold, shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.4, shadowRadius: 8, elevation: 6 },
  btnPartagerText: { fontFamily: 'SpaceGrotesk_700Bold', fontSize: 16, color: Colors.ink },
  btnAnnuler: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, backgroundColor: Colors.surfaceContainerLowest, borderRadius: Radius.lg, height: 46, borderWidth: 1, borderColor: Colors.errorContainer },
  btnAnnulerText: { fontFamily: 'Inter_600SemiBold', fontSize: 14, color: Colors.alert },
});
