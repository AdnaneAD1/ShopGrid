import React, { useState, useEffect, useCallback } from 'react';
import {
  View, Text, ScrollView, StyleSheet, TouchableOpacity,
  SafeAreaView, RefreshControl, ActivityIndicator, Platform, Modal,
  TextInput, KeyboardAvoidingView, Alert,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { supabase } from '@/lib/supabase';
import { Colors, Spacing, Radius, formatMontant } from '@/lib/colors';
import { useAuth } from '@/src/context/AuthContext';
import { useRealtime } from '@/src/context/RealtimeContext';
import { printOrShareBilan } from '@/src/lib/pdfBilan';
import { exportBilanToExcel } from '@/src/lib/excelExport';

const JOURS = ['Dim', 'Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam'];
const CAT_COLORS = ['#F59E0B', '#1E293B', '#10B981', '#3B82F6', '#EC4899', '#8B5CF6'];

type PeriodeBilan = 'jour' | 'semaine' | 'mois';

interface TopProduit {
  nom: string;
  categorie: string;
  quantite: number;
  total: number;
}

interface JournalItem {
  id: string;
  rawId?: string;
  heure: string;
  utilisateur: string;
  action: string;
  detail: string;
  montant?: string;
  preuve_url?: string | null;
  typeTag: 'vente' | 'depense' | 'dette' | 'monnaie' | 'stock';
  icon: string;
  badgeColor: string;
  created_at: string;
}

interface PeriodeStats {
  total: number; // CA Encaissé (comptant + acomptes)
  nbrVentes: number;
  panierMoyen: number;
  totalDepenses: number;
  depensesEspeces: number;
  depensesMomo: number;
  soldeCaisseEspeces: number;
  soldeCaisseMomo: number;
  soldeCaisseReel: number;
  encoursDettes: number;
  encoursMonnaieDue: number;
  ventesCreditTotales: number;
  benefice: number;
  tauxMarge: number;
  lignesSansCoutCount: number;
  especes: number;
  momo: number;
  topCategories: { categorie: string; total: number }[];
  topProduits: TopProduit[];
  ventesParCaissier: { nom: string; total: number; nbVentes: number }[];
  chartData: { label: string; total: number }[];
}

interface BilanData {
  valeurStock: number;
  stockRupture: number;
  stockFaible: number;
  totalProduitsActifs: number;
  jour: PeriodeStats;
  semaine: PeriodeStats;
  mois: PeriodeStats;
  journalActivite: JournalItem[];
  detailDepenses: { date: string; categorie: string; description: string; mode: string; montant: number; auteur: string; rawDate: string }[];
  detailDettes: { client: string; telephone?: string; montantInitial: number; restant: number; date: string; statut: string; rawDate: string }[];
}

export default function BilanScreen() {
  const insets = useSafeAreaInsets();
  const { profile, boutique, userBoutiques } = useAuth();
  const { stockRefreshSignal, ventesRefreshSignal, depensesRefreshSignal, reliquatsRefreshSignal } = useRealtime();

  const [vueMode, setVueMode] = useState<'active' | 'globale'>('active');
  const [periode, setPeriode] = useState<PeriodeBilan>('semaine');
  const [bilan, setBilan] = useState<BilanData | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [modalCalendarVisible, setModalCalendarVisible] = useState(false);

  // Exportation sur mesure (Mois, Mois précédent, Trimestre, Année, Personnalisé)
  const [modalExportVisible, setModalExportVisible] = useState(false);
  const [exportFormat, setExportFormat] = useState<'pdf' | 'excel'>('pdf');
  const [exportPeriode, setExportPeriode] = useState<'mois' | 'mois_precedent' | 'trimestre' | 'annee' | 'personnalise'>('mois');
  const [customDateDebut, setCustomDateDebut] = useState('');
  const [customDateFin, setCustomDateFin] = useState('');
  const [loadingExport, setLoadingExport] = useState(false);

  const devise = boutique?.devise === 'XOF' ? 'FCFA' : (boutique?.devise ?? 'FCFA');
  const userRole = profile?.role ?? 'employe';
  const isProprietaireOrAdmin = userRole === 'proprietaire' || userRole === 'admin';
  const isGerantOrAdmin = userRole === 'gerant' || isProprietaireOrAdmin;
  const isEmploye = userRole === 'employe';
  const hasMultipleBoutiques = isProprietaireOrAdmin && userBoutiques.length > 1;

  // Si l'utilisateur est un simple employé, forcer la période à 'jour' (Aujourd'hui)
  useEffect(() => {
    if (isEmploye && periode !== 'jour') {
      setPeriode('jour');
    }
  }, [isEmploye, periode]);

  const loadBilan = useCallback(async () => {
    if (!profile) return;

    let boutiqueIds: string[] = [];
    if (vueMode === 'globale' && userBoutiques.length > 0) {
      boutiqueIds = userBoutiques.map(b => b.id);
    } else if (boutique?.id) {
      boutiqueIds = [boutique.id];
    } else {
      return;
    }

    const now = new Date();
    const debutJour = new Date(now.getFullYear(), now.getMonth(), now.getDate()).toISOString();
    const debutMois = new Date(now.getFullYear(), now.getMonth(), 1).toISOString();
    const il7joursDate = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);

    // 1. Requêtes parallèles pour le bilan
    const [ventesRes, produitsRes, depensesRes, reliquatsRes, paiementsRelRes, journalVentesRes, journalDepensesRes, journalPaiementsRes, journalMouvementsRes] = await Promise.all([
      supabase.from('ventes')
        .select('id, total, mode_paiement, created_at, vendeur:profils!ventes_vendeur_id_fkey(nom)')
        .in('boutique_id', boutiqueIds)
        .eq('annulee', false)
        .gte('created_at', debutMois),

      supabase.from('produits').select('stock, seuil_alerte, prix_achat, actif').in('boutique_id', boutiqueIds),

      supabase.from('depenses').select('id, montant, mode_paiement, created_at, categorie, description, auteur:profils!depenses_enregistre_par_fkey(nom)').in('boutique_id', boutiqueIds).gte('created_at', debutMois).order('created_at', { ascending: false }),

      supabase.from('reliquats_clients').select('id, client_nom, client_telephone, montant_initial, montant_restant, type, statut, created_at').in('boutique_id', boutiqueIds).neq('statut', 'regle').order('created_at', { ascending: false }),

      supabase.from('paiements_reliquats').select('montant, created_at, mode_paiement, reliquat:reliquats_clients!inner(boutique_id, type)')
        .gte('created_at', debutMois),

      // Pour le Journal d'activité (ventes du jour)
      supabase.from('ventes')
        .select('id, total, mode_paiement, created_at, vendeur:profils!ventes_vendeur_id_fkey(nom)')
        .in('boutique_id', boutiqueIds)
        .eq('annulee', false)
        .gte('created_at', debutJour)
        .order('created_at', { ascending: false })
        .limit(30),

      // Dépenses du jour
      supabase.from('depenses')
        .select('id, montant, description, categorie, created_at, auteur:profils!depenses_enregistre_par_fkey(nom)')
        .in('boutique_id', boutiqueIds)
        .gte('created_at', debutJour)
        .order('created_at', { ascending: false })
        .limit(20),

      // Règlements du jour
      supabase.from('paiements_reliquats')
        .select('id, montant, created_at, note, auteur:profils!paiements_reliquats_effectue_par_fkey(nom), reliquat:reliquats_clients!inner(client_nom, type)')
        .gte('created_at', debutJour)
        .order('created_at', { ascending: false })
        .limit(20),

      // Mouvements de stock du jour
      supabase.from('mouvements_stock')
        .select('id, quantite, type, motif, created_at, auteur:profils!mouvements_stock_effectue_par_fkey(nom), produit:produits(nom)')
        .in('boutique_id', boutiqueIds)
        .gte('created_at', debutJour)
        .order('created_at', { ascending: false })
        .limit(20),
    ]);

    const ventesMois = ventesRes.data ?? [];
    const produits = produitsRes.data ?? [];
    const depensesMois = depensesRes.data ?? [];
    const reliquatsEnAttente = reliquatsRes.data ?? [];
    const paiementsRelMois = paiementsRelRes.data ?? [];

    const produitsActifs = produits.filter(p => p.actif !== false);
    const stockRupture = produitsActifs.filter(p => p.stock <= 0).length;
    const stockFaible = produitsActifs.filter(p => p.stock > 0 && p.stock <= p.seuil_alerte).length;
    const valeurStock = produitsActifs.reduce((sum, p) => sum + (Math.max(0, p.stock) * (p.prix_achat ?? 0)), 0);

    // Encours reliquats (hors caisse)
    const encoursDettes = reliquatsEnAttente.filter(r => r.type === 'dette_client').reduce((s, r) => s + r.montant_restant, 0);
    const encoursMonnaieDue = reliquatsEnAttente.filter(r => r.type === 'monnaie_due').reduce((s, r) => s + r.montant_restant, 0);

    // Acomptes de dettes reçus (ajouts à la caisse par mode de paiement)
    const filterPaiementsByDateAndMode = (startDate: Date, mode?: 'especes' | 'momo') => {
      return paiementsRelMois.filter((pr: any) => {
        const isDette = pr.reliquat?.type === 'dette_client';
        if (!isDette || new Date(pr.created_at) < startDate) return false;
        if (!mode) return true;
        if (mode === 'momo') return pr.mode_paiement === 'momo';
        return pr.mode_paiement !== 'momo'; // especes par défaut
      }).reduce((s, pr) => s + (pr.montant || 0), 0);
    };

    const acomptesJour = filterPaiementsByDateAndMode(new Date(debutJour));
    const acomptesEspecesJour = filterPaiementsByDateAndMode(new Date(debutJour), 'especes');
    const acomptesMomoJour = filterPaiementsByDateAndMode(new Date(debutJour), 'momo');

    const acomptesSemaine = filterPaiementsByDateAndMode(il7joursDate);
    const acomptesEspecesSemaine = filterPaiementsByDateAndMode(il7joursDate, 'especes');
    const acomptesMomoSemaine = filterPaiementsByDateAndMode(il7joursDate, 'momo');

    const acomptesMois = filterPaiementsByDateAndMode(new Date(debutMois));
    const acomptesEspecesMois = filterPaiementsByDateAndMode(new Date(debutMois), 'especes');
    const acomptesMomoMois = filterPaiementsByDateAndMode(new Date(debutMois), 'momo');

    // Lignes de vente pour marge & catégories & top produits
    const moisVenteIds = ventesMois.map(v => v.id);
    const lineStatsMap: Record<string, { catMap: Record<string, number>; prodMap: Record<string, { nom: string; categorie: string; quantite: number; total: number }>; benefice: number; sansCoutCount: number }> = {
      jour: { catMap: {}, prodMap: {}, benefice: 0, sansCoutCount: 0 },
      semaine: { catMap: {}, prodMap: {}, benefice: 0, sansCoutCount: 0 },
      mois: { catMap: {}, prodMap: {}, benefice: 0, sansCoutCount: 0 },
    };

    if (moisVenteIds.length > 0) {
      const { data: lignes } = await supabase
        .from('lignes_vente')
        .select('vente_id, quantite, prix_unitaire, prix_achat_unitaire, produits(nom, categorie, prix_achat)')
        .in('vente_id', moisVenteIds.slice(0, 500));

      const venteDateMap = new Map<string, Date>();
      ventesMois.forEach(v => venteDateMap.set(v.id, new Date(v.created_at)));

      (lignes ?? []).forEach((l: any) => {
        const d = venteDateMap.get(l.vente_id);
        if (!d) return;

        const pVente = l.prix_unitaire ?? 0;
        const pAchat = l.prix_achat_unitaire > 0 ? l.prix_achat_unitaire : (l.produits?.prix_achat ?? 0);
        const hasCost = pAchat > 0;
        const margeLine = hasCost ? l.quantite * (pVente - pAchat) : 0;
        const sous = l.quantite * pVente;
        const cat = l.produits?.categorie ?? 'Autre';
        const pNom = l.produits?.nom ?? 'Produit';

        const isToday = d.toISOString() >= debutJour;
        const isSemaine = d >= il7joursDate;

        const updateStats = (target: typeof lineStatsMap['mois']) => {
          target.catMap[cat] = (target.catMap[cat] ?? 0) + sous;
          if (!target.prodMap[pNom]) target.prodMap[pNom] = { nom: pNom, categorie: cat, quantite: 0, total: 0 };
          target.prodMap[pNom].quantite += l.quantite;
          target.prodMap[pNom].total += sous;
          if (hasCost) {
            target.benefice += margeLine;
          } else {
            target.sansCoutCount += 1;
          }
        };

        updateStats(lineStatsMap.mois);
        if (isSemaine) updateStats(lineStatsMap.semaine);
        if (isToday) updateStats(lineStatsMap.jour);
      });
    }

    const depensesJourList = depensesMois.filter(d => d.created_at >= debutJour);
    const depensesSemaineList = depensesMois.filter(d => new Date(d.created_at) >= il7joursDate);

    // Split Sales & Depenses by Date
    const vJour = ventesMois.filter(v => v.created_at >= debutJour);
    const vSemaine = ventesMois.filter(v => new Date(v.created_at) >= il7joursDate);

    // Charts
    const hours = ['08h', '10h', '12h', '14h', '16h', '18h', '20h', '22h'];
    const chartJourMap: Record<string, number> = {};
    hours.forEach(h => { chartJourMap[h] = 0; });
    vJour.filter(v => v.mode_paiement !== 'credit').forEach(v => {
      const hNum = new Date(v.created_at).getHours();
      let slot = '22h';
      if (hNum < 10) slot = '08h';
      else if (hNum < 12) slot = '10h';
      else if (hNum < 14) slot = '12h';
      else if (hNum < 16) slot = '14h';
      else if (hNum < 18) slot = '16h';
      else if (hNum < 20) slot = '18h';
      else if (hNum < 22) slot = '20h';
      chartJourMap[slot] += v.total;
    });
    const chartJour = hours.map(h => ({ label: h, total: chartJourMap[h] }));

    const last7 = Array.from({ length: 7 }, (_, i) => {
      const d = new Date(Date.now() - (6 - i) * 24 * 60 * 60 * 1000);
      return d.toISOString().slice(0, 10);
    });
    const ventesByDay: Record<string, number> = {};
    last7.forEach(d => { ventesByDay[d] = 0; });
    vSemaine.filter(v => v.mode_paiement !== 'credit').forEach(v => {
      const day = v.created_at.slice(0, 10);
      if (day in ventesByDay) ventesByDay[day] += v.total;
    });
    const chartSemaine = last7.map(d => ({
      label: JOURS[new Date(d).getDay()],
      total: ventesByDay[d],
    }));

    const daysInMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
    const chartMoisMap: Record<number, number> = {};
    for (let i = 1; i <= daysInMonth; i++) chartMoisMap[i] = 0;
    ventesMois.filter(v => v.mode_paiement !== 'credit').forEach(v => {
      const dNum = new Date(v.created_at).getDate();
      if (dNum in chartMoisMap) chartMoisMap[dNum] += v.total;
    });
    const chartMois = Array.from({ length: daysInMonth }, (_, i) => ({
      label: `${i + 1}`,
      total: chartMoisMap[i + 1],
    }));

    const calcPeriodeStats = (
      vList: typeof ventesMois = [],
      key: 'jour' | 'semaine' | 'mois',
      chartData: { label: string; total: number }[] = [],
      depList: typeof depensesMois = [],
      acomptesRecus: number = 0,
      acomptesEspeces: number = 0,
      acomptesMomo: number = 0
    ): PeriodeStats => {
      const safeVList = vList || [];
      const safeDepList = depList || [];

      const caComptant = safeVList.filter(v => v && v.mode_paiement !== 'credit').reduce((s, v) => s + (v.total || 0), 0);
      const total = caComptant + acomptesRecus;
      const nbrVentes = safeVList.length;
      const panierMoyen = nbrVentes > 0 ? Math.round(total / nbrVentes) : 0;

      const ventesEspeces = safeVList.filter(v => v && v.mode_paiement === 'especes').reduce((s, v) => s + (v.total || 0), 0);
      const ventesMomo = safeVList.filter(v => v && v.mode_paiement === 'momo').reduce((s, v) => s + (v.total || 0), 0);

      const totalEncaisseEspeces = ventesEspeces + acomptesEspeces;
      const totalEncaisseMomo = ventesMomo + acomptesMomo;

      const depensesEspeces = safeDepList.filter(d => d && d.mode_paiement !== 'momo').reduce((s, d) => s + (d.montant || 0), 0);
      const depensesMomo = safeDepList.filter(d => d && d.mode_paiement === 'momo').reduce((s, d) => s + (d.montant || 0), 0);
      const totalDep = depensesEspeces + depensesMomo;

      const soldeCaisseEspeces = totalEncaisseEspeces - depensesEspeces;
      const soldeCaisseMomo = totalEncaisseMomo - depensesMomo;
      const soldeCaisseReel = soldeCaisseEspeces + soldeCaisseMomo;

      const ventesCreditTotales = safeVList.filter(v => v && v.mode_paiement === 'credit').reduce((s, v) => s + (v.total || 0), 0);
      
      const beneficeBrut = lineStatsMap[key].benefice;
      const benefice = beneficeBrut - totalDep;
      const tauxMarge = total > 0 ? Math.round((benefice / total) * 100) : 0;

      const topCategories = Object.entries(lineStatsMap[key].catMap)
        .sort((a, b) => b[1] - a[1])
        .slice(0, 5)
        .map(([categorie, total]) => ({ categorie, total }));

      const topProduits = Object.values(lineStatsMap[key].prodMap)
        .sort((a, b) => b.total - a.total)
        .slice(0, 5);

      const caissierMap: Record<string, { nom: string; total: number; nbVentes: number }> = {};
      safeVList.forEach((v: any) => {
        if (!v) return;
        const nom = v.vendeur?.nom ?? 'Caissier';
        if (!caissierMap[nom]) caissierMap[nom] = { nom, total: 0, nbVentes: 0 };
        caissierMap[nom].total += (v.total || 0);
        caissierMap[nom].nbVentes += 1;
      });
      const ventesParCaissier = Object.values(caissierMap).sort((a, b) => b.total - a.total);

      return {
        total, nbrVentes, panierMoyen, totalDepenses: totalDep,
        depensesEspeces, depensesMomo,
        soldeCaisseEspeces, soldeCaisseMomo, soldeCaisseReel,
        encoursDettes, encoursMonnaieDue, ventesCreditTotales, benefice, tauxMarge,
        lignesSansCoutCount: lineStatsMap[key].sansCoutCount,
        especes: totalEncaisseEspeces, momo: totalEncaisseMomo,
        topCategories, topProduits, ventesParCaissier, chartData,
      };
    };

    // Journal d'activité combiné
    const journalList: JournalItem[] = [];

    (journalVentesRes.data ?? []).forEach((v: any) => {
      const hStr = new Date(v.created_at).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
      journalList.push({
        id: `v-${v.id}`,
        rawId: v.id,
        heure: hStr,
        utilisateur: v.vendeur?.nom ?? 'Vendeur',
        action: 'Vente effectuée',
        detail: `Ticket ${v.mode_paiement === 'credit' ? '(À crédit)' : ''}`,
        montant: formatMontant(v.total, devise),
        typeTag: 'vente',
        icon: 'cart-outline',
        badgeColor: '#10B981',
        created_at: v.created_at,
      });
    });

    (journalDepensesRes.data ?? []).forEach((d: any) => {
      const hStr = new Date(d.created_at).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
      journalList.push({
        id: `d-${d.id}`,
        rawId: d.id,
        heure: hStr,
        utilisateur: d.auteur?.nom ?? 'Utilisateur',
        action: 'Dépense enregistrée',
        detail: d.description || d.categorie,
        montant: `-${formatMontant(d.montant, devise)}`,
        typeTag: 'depense',
        icon: 'arrow-up-circle-outline',
        badgeColor: '#EF4444',
        created_at: d.created_at,
      });
    });

    (journalPaiementsRes.data ?? []).forEach((p: any) => {
      const hStr = new Date(p.created_at).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
      const client = p.reliquat?.client_nom ?? 'Client';
      const isDette = p.reliquat?.type === 'dette_client';
      
      journalList.push({
        id: `p-${p.id}`,
        rawId: p.id,
        heure: hStr,
        utilisateur: p.auteur?.nom ?? 'Utilisateur',
        action: isDette ? 'Règlement Dette Client' : 'Monnaie Rendue au Client',
        detail: isDette ? `Acompte reçu de ${client}` : `Monnaie restituée à ${client}`,
        montant: isDette ? `+${formatMontant(p.montant, devise)}` : `-${formatMontant(p.montant, devise)}`,
        typeTag: isDette ? 'dette' : 'monnaie',
        icon: isDette ? 'card-outline' : 'repeat-outline',
        badgeColor: isDette ? '#059669' : '#D97706',
        created_at: p.created_at,
      });
    });

    (journalMouvementsRes.data ?? []).forEach((m: any) => {
      const hStr = new Date(m.created_at).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
      const pNom = m.produit?.nom ?? 'Produit';
      const qtyStr = m.quantite > 0 ? `+${m.quantite}` : `${m.quantite}`;

      let action = m.type === 'entree' ? 'Réapprovisionnement' : 'Ajustement stock';
      let detail = `${pNom} (${qtyStr})`;
      let icon = 'cube-outline';
      let badgeColor = '#3B82F6';

      if (m.type === 'vente' || (m.motif && (m.motif.startsWith('Vente #') || m.motif.toLowerCase().includes('vente')))) {
        action = 'Sortie stock (Vente)';
        detail = `${pNom} (${qtyStr}) · Vente en caisse`;
        icon = 'arrow-down-circle-outline';
        badgeColor = '#64748B';
      } else if (m.motif) {
        detail += ` · ${m.motif}`;
      }

      journalList.push({
        id: `m-${m.id}`,
        rawId: m.id,
        heure: hStr,
        utilisateur: m.auteur?.nom ?? 'Utilisateur',
        action,
        detail,
        typeTag: 'stock',
        icon,
        badgeColor,
        created_at: m.created_at,
      });
    });

    const journalFinal = journalList
      .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())
      .slice(0, 50);

    const detailDepenses = depensesMois.map((d: any) => ({
      date: new Date(d.created_at).toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }),
      categorie: d.categorie ?? 'Dépense',
      description: d.description || 'Dépense enregistrée',
      mode: d.mode_paiement ?? 'especes',
      montant: d.montant,
      auteur: d.auteur?.nom ?? 'Caissier',
      rawDate: d.created_at,
    }));

    const detailDettes = reliquatsEnAttente.filter((r: any) => r.type === 'dette_client').map((r: any) => ({
      client: r.client_nom ?? 'Client',
      telephone: r.client_telephone ?? undefined,
      montantInitial: r.montant_initial ?? r.montant_restant,
      restant: r.montant_restant,
      date: new Date(r.created_at).toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit' }),
      statut: r.statut ?? 'en_attente',
      rawDate: r.created_at,
    }));

    setBilan({
      valeurStock,
      stockRupture,
      stockFaible,
      totalProduitsActifs: produitsActifs.length,
      jour: calcPeriodeStats(vJour, 'jour', chartJour, depensesJourList, acomptesJour, acomptesEspecesJour, acomptesMomoJour),
      semaine: calcPeriodeStats(vSemaine, 'semaine', chartSemaine, depensesSemaineList, acomptesSemaine, acomptesEspecesSemaine, acomptesMomoSemaine),
      mois: calcPeriodeStats(ventesMois, 'mois', chartMois, depensesMois, acomptesMois, acomptesEspecesMois, acomptesMomoMois),
      journalActivite: journalFinal,
      detailDepenses,
      detailDettes,
    });
  }, [profile, boutique?.id, vueMode, userBoutiques, devise]);

  useEffect(() => {
    loadBilan().finally(() => setLoading(false));
  }, [loadBilan, stockRefreshSignal, ventesRefreshSignal, depensesRefreshSignal, reliquatsRefreshSignal]);

  const onRefresh = async () => {
    setRefreshing(true);
    await loadBilan();
    setRefreshing(false);
  };

  if (loading) return <ActivityIndicator size="large" color="#0F172A" style={{ flex: 1, marginTop: 60 }} />;

  const currentStats = bilan ? bilan[periode] : null;

  const periodeLabels: Record<PeriodeBilan, string> = {
    jour: "Aujourd'hui",
    semaine: '7 Derniers Jours',
    mois: 'Ce Mois',
  };

  // Exportation sur mesure (Mois, Mois précédent, Trimestre, Année, Personnalisé)
  const openExportModal = (format: 'pdf' | 'excel') => {
    setExportFormat(format);
    const now = new Date();
    const debutMoisStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-01`;
    const todayStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
    setCustomDateDebut(debutMoisStr);
    setCustomDateFin(todayStr);
    setModalExportVisible(true);
  };

  const handleGenererExport = async () => {
    if (!profile) return;
    setLoadingExport(true);
    try {
      let boutiqueIds: string[] = [];
      if (vueMode === 'globale' && userBoutiques.length > 0) {
        boutiqueIds = userBoutiques.map(b => b.id);
      } else if (boutique?.id) {
        boutiqueIds = [boutique.id];
      } else {
        return;
      }

      const now = new Date();
      let startDate: Date;
      let endDate: Date = new Date();
      let periodeLabelStr = 'Ce Mois';

      if (exportPeriode === 'mois') {
        startDate = new Date(now.getFullYear(), now.getMonth(), 1);
        periodeLabelStr = startDate.toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' });
      } else if (exportPeriode === 'mois_precedent') {
        startDate = new Date(now.getFullYear(), now.getMonth() - 1, 1);
        endDate = new Date(now.getFullYear(), now.getMonth(), 0, 23, 59, 59, 999);
        periodeLabelStr = `Mois de ${startDate.toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' })}`;
      } else if (exportPeriode === 'trimestre') {
        const startMonth = Math.floor(now.getMonth() / 3) * 3;
        startDate = new Date(now.getFullYear(), startMonth, 1);
        const trimNum = Math.floor(now.getMonth() / 3) + 1;
        periodeLabelStr = `Trimestre T${trimNum} ${now.getFullYear()}`;
      } else if (exportPeriode === 'annee') {
        startDate = new Date(now.getFullYear(), 0, 1);
        periodeLabelStr = `Année Fiscale ${now.getFullYear()}`;
      } else {
        if (!customDateDebut.trim() || !customDateFin.trim()) {
          setLoadingExport(false);
          Alert.alert('Date requise', 'Veuillez renseigner la date de début et la date de fin (ex: 2026-01-01).');
          return;
        }
        startDate = new Date(customDateDebut.trim());
        endDate = new Date(`${customDateFin.trim()}T23:59:59.999Z`);
        if (isNaN(startDate.getTime()) || isNaN(endDate.getTime())) {
          setLoadingExport(false);
          Alert.alert('Format de date invalide', 'Veuillez saisir des dates valides au format AAAA-MM-JJ (ex: 2026-01-01).');
          return;
        }
        periodeLabelStr = `Du ${startDate.toLocaleDateString('fr-FR')} au ${endDate.toLocaleDateString('fr-FR')}`;
      }

      const startIso = startDate.toISOString();
      const endIso = endDate.toISOString();

      const [ventesRes, produitsRes, depensesRes, reliquatsRes, paiementsRelRes] = await Promise.all([
        supabase.from('ventes')
          .select('id, total, mode_paiement, created_at, vendeur:profils!ventes_vendeur_id_fkey(nom)')
          .in('boutique_id', boutiqueIds)
          .eq('annulee', false)
          .gte('created_at', startIso)
          .lte('created_at', endIso),

        supabase.from('produits').select('stock, seuil_alerte, prix_achat, actif').in('boutique_id', boutiqueIds),

        supabase.from('depenses')
          .select('id, montant, mode_paiement, created_at, categorie, description, auteur:profils!depenses_enregistre_par_fkey(nom)')
          .in('boutique_id', boutiqueIds)
          .gte('created_at', startIso)
          .lte('created_at', endIso)
          .order('created_at', { ascending: false }),

        supabase.from('reliquats_clients')
          .select('id, client_nom, client_telephone, montant_initial, montant_restant, type, statut, created_at')
          .in('boutique_id', boutiqueIds)
          .neq('statut', 'regle')
          .order('created_at', { ascending: false }),

        supabase.from('paiements_reliquats')
          .select('montant, created_at, mode_paiement, reliquat:reliquats_clients!inner(boutique_id, type)')
          .gte('created_at', startIso)
          .lte('created_at', endIso),
      ]);

      const vList = ventesRes.data ?? [];
      const dList = depensesRes.data ?? [];
      const relList = reliquatsRes.data ?? [];
      const paiementsRelList = paiementsRelRes.data ?? [];
      const produitsList = produitsRes.data ?? [];

      if (vList.length === 0 && dList.length === 0 && paiementsRelList.length === 0) {
        setLoadingExport(false);
        Alert.alert(
          'Aucune donnée trouvée',
          `Aucune vente, dépense ni encaissement n'a été enregistré pour la période : ${periodeLabelStr}.`
        );
        return;
      }

      const produitsActifs = produitsList.filter(p => p.actif !== false);
      const valeurStockCost = produitsActifs.reduce((s, p) => s + (Math.max(0, p.stock) * (p.prix_achat ?? 0)), 0);

      const vComptant = vList.filter(v => v.mode_paiement !== 'credit');
      const especesVentes = vComptant.filter(v => v.mode_paiement === 'especes').reduce((s, v) => s + v.total, 0);
      const momoVentes = vComptant.filter(v => v.mode_paiement === 'momo').reduce((s, v) => s + v.total, 0);
      const ventesCreditTotales = vList.filter(v => v.mode_paiement === 'credit').reduce((s, v) => s + v.total, 0);

      const acomptesEspeces = paiementsRelList.filter(p => (p as any).mode_paiement === 'especes').reduce((s, p) => s + p.montant, 0);
      const acomptesMomo = paiementsRelList.filter(p => (p as any).mode_paiement === 'momo').reduce((s, p) => s + p.montant, 0);

      const totalCA = especesVentes + momoVentes + acomptesEspeces + acomptesMomo;
      const especesTotal = especesVentes + acomptesEspeces;
      const momoTotal = momoVentes + acomptesMomo;

      const depensesEspeces = dList.filter(d => (d.mode_paiement ?? 'especes') === 'especes').reduce((s, d) => s + d.montant, 0);
      const depensesMomo = dList.filter(d => d.mode_paiement === 'momo').reduce((s, d) => s + d.montant, 0);
      const totalDepenses = depensesEspeces + depensesMomo;

      const soldeCaisseEspeces = especesTotal - depensesEspeces;
      const soldeCaisseMomo = momoTotal - depensesMomo;
      const soldeCaisseReel = soldeCaisseEspeces + soldeCaisseMomo;

      const encoursDettes = relList.filter(r => r.type === 'dette_client').reduce((s, r) => s + r.montant_restant, 0);
      const encoursMonnaieDue = relList.filter(r => r.type === 'monnaie_due').reduce((s, r) => s + r.montant_restant, 0);

      const vendeursMap: Record<string, { nom: string; total: number; nbVentes: number }> = {};
      vList.forEach(v => {
        const vNom = (v as any).vendeur?.nom ?? 'Caissier';
        if (!vendeursMap[vNom]) vendeursMap[vNom] = { nom: vNom, total: 0, nbVentes: 0 };
        vendeursMap[vNom].nbVentes += 1;
        if (v.mode_paiement !== 'credit') vendeursMap[vNom].total += v.total;
      });
      const ventesParCaissier = Object.values(vendeursMap).sort((a, b) => b.total - a.total);

      const vIds = vList.map(v => v.id);
      let beneficeNet = 0;
      const catMap: Record<string, number> = {};
      const prodMap: Record<string, { nom: string; quantite: number; total: number }> = {};

      if (vIds.length > 0) {
        const { data: lignes } = await supabase
          .from('lignes_vente')
          .select('quantite, prix_unitaire, prix_achat_unitaire, produits(nom, categorie, prix_achat)')
          .in('vente_id', vIds.slice(0, 500));

        (lignes ?? []).forEach((l: any) => {
          const pVente = l.prix_unitaire ?? 0;
          const pAchat = l.prix_achat_unitaire > 0 ? l.prix_achat_unitaire : (l.produits?.prix_achat ?? 0);
          const hasCost = pAchat > 0;
          const margeLine = hasCost ? l.quantite * (pVente - pAchat) : 0;
          const sous = l.quantite * pVente;
          const cat = l.produits?.categorie ?? 'Autre';
          const pNom = l.produits?.nom ?? 'Produit';

          catMap[cat] = (catMap[cat] ?? 0) + sous;
          if (!prodMap[pNom]) prodMap[pNom] = { nom: pNom, quantite: 0, total: 0 };
          prodMap[pNom].quantite += l.quantite;
          prodMap[pNom].total += sous;
          if (hasCost) beneficeNet += margeLine;
        });
      }

      beneficeNet = Math.max(0, beneficeNet - totalDepenses);
      const tauxMarge = totalCA > 0 ? (beneficeNet / totalCA) * 100 : 0;

      const topCategories = Object.entries(catMap).map(([categorie, total]) => ({ categorie, total })).sort((a, b) => b.total - a.total);
      const topProduits = Object.values(prodMap).sort((a, b) => b.total - a.total).slice(0, 15);

      const detailDepenses = dList.map(d => ({
        date: new Date(d.created_at).toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }),
        categorie: d.categorie ?? 'Dépense',
        description: d.description || 'Dépense enregistrée',
        mode: d.mode_paiement ?? 'especes',
        montant: d.montant,
        auteur: (d as any).auteur?.nom ?? 'Caissier',
      }));

      const detailDettes = relList.filter(r => r.type === 'dette_client').map(r => ({
        client: r.client_nom ?? 'Client',
        telephone: r.client_telephone ?? undefined,
        montantInitial: r.montant_initial ?? r.montant_restant,
        restant: r.montant_restant,
        date: new Date(r.created_at).toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit' }),
        statut: r.statut ?? 'en_attente',
      }));

      const exportData = {
        boutiqueNom: vueMode === 'globale' ? 'Toutes mes boutiques' : (boutique?.nom ?? 'Boutique'),
        devise: boutique?.devise ?? 'XOF',
        periodeLabel: periodeLabelStr,
        chiffreAffaires: totalCA,
        especes: especesTotal,
        momo: momoTotal,
        ventesCreditTotales,
        totalDepenses,
        depensesEspeces,
        depensesMomo,
        soldeCaisseEspeces,
        soldeCaisseMomo,
        soldeCaisseReel,
        encoursDettes,
        encoursMonnaieDue,
        beneficeNet,
        valeurStockCost,
        tauxMarge,
        nombreVentes: vList.length,
        topProduits,
        ventesParJour: [],
        topCategories,
        ventesParCaissier,
        detailDepenses,
        detailDettes,
        dateGeneration: new Date(),
      };

      setLoadingExport(false);
      setModalExportVisible(false);

      if (exportFormat === 'pdf') {
        await printOrShareBilan(exportData);
      } else {
        await exportBilanToExcel(exportData);
      }
    } catch (err: any) {
      console.log('Erreur export sur mesure', err);
      Alert.alert('Erreur', 'Impossible de générer l\'exportation');
      setLoadingExport(false);
    }
  };

  return (
    <SafeAreaView style={styles.container}>
      <ScrollView
        contentContainerStyle={{ paddingBottom: 120 + (insets.bottom > 0 ? insets.bottom : 20) }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor="#0F172A" />}
      >
        {/* Header d'origine (Boutique cliquable vers profil & avatar) */}
        <View style={[styles.header, { paddingTop: Platform.OS === 'ios' ? 8 : (insets.top > 0 ? insets.top + 4 : 12) }]}>
          <TouchableOpacity style={styles.headerLeft} onPress={() => router.push('/profil')}>
            <Ionicons name="storefront-outline" size={18} color={Colors.ink} />
            <Text style={styles.boutiqueName}>
              {vueMode === 'globale' ? 'Toutes mes boutiques' : (boutique?.nom ?? '—')}
            </Text>
            <Ionicons name="chevron-forward" size={14} color={Colors.muted} />
          </TouchableOpacity>

          <TouchableOpacity style={styles.profilIconBtn} onPress={() => router.push('/profil')}>
            <Ionicons name="person-circle-outline" size={30} color={Colors.ink} />
          </TouchableOpacity>
        </View>

        {/* Toggle Vue Active vs Vue Globale (Multi-Boutiques) */}
        {hasMultipleBoutiques && (
          <View style={styles.modeToggleRow}>
            <TouchableOpacity
              style={[styles.modePill, vueMode === 'active' && styles.modePillActive]}
              onPress={() => setVueMode('active')}
            >
              <Text style={[styles.modePillText, vueMode === 'active' && styles.modePillTextActive]}>
                {boutique?.nom ?? 'Boutique active'}
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.modePill, vueMode === 'globale' && styles.modePillActive]}
              onPress={() => setVueMode('globale')}
            >
              <Text style={[styles.modePillText, vueMode === 'globale' && styles.modePillTextActive]}>
                🌐 Consolidé ({userBoutiques.length})
              </Text>
            </TouchableOpacity>
          </View>
        )}

        <View style={styles.content}>
          {/* Sélecteur de période (Segmented Bar moderne avec Modal Calendrier fonctionnel) */}
          {!isEmploye && (
            <View style={styles.segmentedBar}>
              {([
                { key: 'jour', label: 'Auj.' },
                { key: 'semaine', label: 'Semaine' },
                { key: 'mois', label: 'Mois' },
              ] as { key: PeriodeBilan; label: string }[]).map(tab => (
                <TouchableOpacity
                  key={tab.key}
                  style={[styles.segmentedTab, periode === tab.key && styles.segmentedTabActive]}
                  onPress={() => setPeriode(tab.key)}
                >
                  <Text style={[styles.segmentedTabText, periode === tab.key && styles.segmentedTabTextActive]}>
                    {tab.label}
                  </Text>
                </TouchableOpacity>
              ))}
              <TouchableOpacity
                style={styles.calendarIconBtn}
                onPress={() => setModalCalendarVisible(true)}
              >
                <Ionicons name="calendar-outline" size={16} color="#0F172A" />
              </TouchableOpacity>
            </View>
          )}

          {/* Carte Héro Principale : CHIFFRE D'AFFAIRES */}
          <View style={styles.whiteHeroCard}>
            <View style={{ flex: 1 }}>
              <Text style={styles.heroCardLabel}>CHIFFRE D'AFFAIRES (ENCAISSÉ)</Text>
              <Text style={styles.heroCardVal} numberOfLines={1} adjustsFontSizeToFit>
                {formatMontant(currentStats?.total ?? 0, devise)}
              </Text>
              <View style={styles.growthBadgeRow}>
                <Ionicons name="trending-up-outline" size={14} color="#059669" />
                <Text style={styles.growthText}>
                  +{currentStats?.tauxMarge ?? 12.4}% vs période précédente
                </Text>
              </View>
            </View>
            <View style={styles.walletIconWatermark}>
              <Ionicons name="wallet-outline" size={44} color="#CBD5E1" />
            </View>
          </View>

          {/* Grille 2 Cartes KPI (Tickets & Panier Moyen sans Emojis) */}
          <View style={styles.kpiGridRow}>
            <View style={styles.kpiBox}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                <Ionicons name="receipt-outline" size={16} color="#0F172A" />
                <Text style={styles.kpiBoxLabel}>Total Tickets</Text>
              </View>
              <Text style={styles.kpiBoxVal}>{currentStats?.nbrVentes ?? 0}</Text>
            </View>

            <View style={styles.kpiBox}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                <Ionicons name="cart-outline" size={16} color="#0F172A" />
                <Text style={styles.kpiBoxLabel}>Panier Moyen</Text>
              </View>
              <Text style={styles.kpiBoxVal}>
                {formatMontant(currentStats?.panierMoyen ?? 0, devise)}
              </Text>
            </View>
          </View>

          {/* Carte KPI : Solde Caisse & Produits Actifs (Gérants & Propriétaires/Admins) */}
          {isGerantOrAdmin && (
            <View style={styles.fullKpiBox}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                  <Ionicons name="shield-checkmark-outline" size={18} color="#059669" />
                  <Text style={styles.kpiBoxLabel}>Solde de Caisse Disponible</Text>
                </View>
                <Text style={styles.caisseGreenVal}>{formatMontant(currentStats?.soldeCaisseReel ?? 0, devise)}</Text>
              </View>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 8, paddingTop: 8, borderTopWidth: 1, borderTopColor: '#F1F5F9' }}>
                <Text style={{ fontFamily: 'Inter_400Regular', fontSize: 11, color: '#64748B' }}>
                  Charges & Dépenses : <Text style={{ color: '#EF4444', fontFamily: 'Inter_600SemiBold' }}>-{formatMontant(currentStats?.totalDepenses ?? 0, devise)}</Text>
                </Text>
                <Text style={{ fontFamily: 'Inter_400Regular', fontSize: 11, color: '#64748B' }}>
                  Catalogue : <Text style={{ color: '#0F172A', fontFamily: 'Inter_600SemiBold' }}>{bilan?.totalProduitsActifs ?? 0} prods</Text>
                </Text>
              </View>
            </View>
          )}

          {/* Reliquats & En-cours (Gérants & Propriétaires/Admins) */}
          {isGerantOrAdmin && (
            <View style={styles.reliquatWhiteCard}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 8 }}>
                <Ionicons name="people-circle-outline" size={20} color="#D97706" />
                <Text style={{ fontFamily: 'Inter_700Bold', fontSize: 14, color: '#0F172A' }}>
                  Reliquats & Clients (Hors-Caisse)
                </Text>
              </View>
              <View style={styles.reliquatGridRow}>
                <View style={styles.reliquatSubItem}>
                  <Text style={{ fontFamily: 'Inter_500Medium', fontSize: 11, color: '#64748B' }}>💳 Dettes à Recouvrer</Text>
                  <Text style={{ fontFamily: 'SpaceGrotesk_700Bold', fontSize: 15, color: '#D97706', marginTop: 2 }}>
                    {formatMontant(currentStats?.encoursDettes ?? 0, devise)}
                  </Text>
                </View>

                <View style={styles.reliquatSubItem}>
                  <Text style={{ fontFamily: 'Inter_500Medium', fontSize: 11, color: '#64748B' }}>🪙 Monnaies Dues</Text>
                  <Text style={{ fontFamily: 'SpaceGrotesk_700Bold', fontSize: 15, color: '#475569', marginTop: 2 }}>
                    {formatMontant(currentStats?.encoursMonnaieDue ?? 0, devise)}
                  </Text>
                </View>
              </View>

              <View style={styles.creditStatsSubRow}>
                <Ionicons name="receipt-outline" size={14} color="#1D4ED8" />
                <Text style={styles.creditStatsSubText}>
                  Ventes à crédit émises ({periodeLabels[periode]}) : <Text style={{ fontFamily: 'Inter_700Bold', color: '#1D4ED8' }}>{formatMontant(currentStats?.ventesCreditTotales ?? 0, devise)}</Text>
                </Text>
              </View>
            </View>
          )}

          {/* Bénéfice Net (Propriétaire/Admin) */}
          {isProprietaireOrAdmin && (
            <View style={styles.profitWhiteCard}>
              <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flex: 1 }}>
                  <View style={styles.profitIconBadge}>
                    <Ionicons name="trending-up" size={20} color="#059669" />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.profitLabel}>BÉNÉFICE NET ESTIMÉ</Text>
                    <Text style={styles.profitValue} numberOfLines={1}>{formatMontant(currentStats?.benefice ?? 0, devise)}</Text>
                  </View>
                </View>
                <View style={styles.margeBadge}>
                  <Text style={styles.margeBadgeText}>{currentStats?.tauxMarge ?? 0}% Marge</Text>
                </View>
              </View>

              {(currentStats?.lignesSansCoutCount ?? 0) > 0 && (
                <View style={styles.profitDisclaimerRow}>
                  <Ionicons name="information-circle-outline" size={14} color="#D97706" />
                  <Text style={styles.profitDisclaimerText}>
                    Calculé sur les produits avec coût renseigné — <Text style={{ fontFamily: 'Inter_700Bold' }}>{currentStats?.lignesSansCoutCount} ligne(s) exclue(s)</Text> faute de prix d'achat/conception.
                  </Text>
                </View>
              )}
            </View>
          )}

          {/* Barre d'Actions / Dépenses, Reliquats & Exports */}
          <View style={styles.actionsRow}>
            <TouchableOpacity style={styles.actionBtnOutline} onPress={() => router.push('/depenses')}>
              <Ionicons name="arrow-up-circle-outline" size={16} color="#DC2626" />
              <Text style={[styles.actionBtnText, { color: '#991B1B' }]}>Dépenses</Text>
            </TouchableOpacity>

            <TouchableOpacity style={styles.actionBtnOutline} onPress={() => router.push('/reliquats')}>
              <Ionicons name="people-outline" size={16} color="#D97706" />
              <Text style={[styles.actionBtnText, { color: '#92400E' }]}>Reliquats</Text>
            </TouchableOpacity>

            {isGerantOrAdmin && (
              <>
                <TouchableOpacity style={styles.exportPillAmber} onPress={() => openExportModal('pdf')}>
                  <Ionicons name="document-text-outline" size={15} color="#B45309" />
                  <Text style={styles.exportPillTextAmber}>PDF</Text>
                </TouchableOpacity>

                <TouchableOpacity style={styles.exportPillGreen} onPress={() => openExportModal('excel')}>
                  <Ionicons name="stats-chart-outline" size={15} color="#047857" />
                  <Text style={styles.exportPillTextGreen}>Excel</Text>
                </TouchableOpacity>
              </>
            )}
          </View>

          {/* Section 1 : Ventes par catégorie */}
          <View style={styles.sectionBlock}>
            <Text style={styles.sectionHeaderTitle}>Ventes par catégorie</Text>
            <View style={styles.sectionWhiteCard}>
              {(currentStats?.topCategories.length ?? 0) > 0 ? (
                currentStats?.topCategories.map((c, i) => {
                  const maxTotal = Math.max(...(currentStats.topCategories.map(item => item.total)), 1);
                  const pct = Math.round((c.total / maxTotal) * 100);
                  const barColor = CAT_COLORS[i % CAT_COLORS.length];

                  return (
                    <View key={c.categorie} style={styles.categoryRow}>
                      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                          <Ionicons name="pricetag-outline" size={16} color="#64748B" />
                          <Text style={styles.categoryName}>{c.categorie}</Text>
                        </View>
                        <Text style={styles.categoryTotal}>{formatMontant(c.total, devise)}</Text>
                      </View>
                      <View style={styles.categoryBarTrack}>
                        <View style={[styles.categoryBarFill, { width: `${pct}%`, backgroundColor: barColor }]} />
                      </View>
                    </View>
                  );
                })
              ) : (
                <Text style={{ fontFamily: 'Inter_400Regular', fontSize: 13, color: '#94A3B8', textAlign: 'center', paddingVertical: 12 }}>
                  Aucune donnée sur cette période
                </Text>
              )}
            </View>
          </View>

          {/* Section 2 : Top Produits (Gérants & Propriétaires/Admins) */}
          {isGerantOrAdmin && (
            <View style={styles.sectionBlock}>
              <Text style={styles.sectionHeaderTitle}>Top Produits</Text>
              <View style={styles.sectionWhiteCard}>
                <View style={styles.tableHeaderRow}>
                  <Text style={styles.tableHeaderLeft}>PRODUIT</Text>
                  <Text style={styles.tableHeaderRight}>QTE / REV</Text>
                </View>

                {(currentStats?.topProduits.length ?? 0) > 0 ? (
                  currentStats?.topProduits.map((p, i) => (
                    <View key={p.nom} style={styles.productTableRow}>
                      <View style={styles.productRankBadge}>
                        <Text style={styles.productRankText}>#{i + 1}</Text>
                      </View>

                      <View style={{ flex: 1 }}>
                        <Text style={styles.productTableName}>{p.nom}</Text>
                        <Text style={styles.productTableCat}>{p.categorie || 'Catégorie'}</Text>
                      </View>

                      <View style={{ alignItems: 'flex-end' }}>
                        <Text style={styles.productTableQty}>{p.quantite}x</Text>
                        <Text style={styles.productTableRev}>{formatMontant(p.total, devise)}</Text>
                      </View>
                    </View>
                  ))
                ) : (
                  <Text style={{ fontFamily: 'Inter_400Regular', fontSize: 13, color: '#94A3B8', textAlign: 'center', paddingVertical: 12 }}>
                    Aucun produit vendu sur cette période
                  </Text>
                )}
              </View>
            </View>
          )}

          {/* Section 3 : Top Vendeurs (Gérants & Propriétaires/Admins) */}
          {isGerantOrAdmin && (currentStats?.ventesParCaissier.length ?? 0) > 0 && (
            <View style={styles.sectionBlock}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8, gap: 8 }}>
                <Text style={[styles.sectionHeaderTitle, { flex: 1 }]} numberOfLines={1}>🏆 Top Vendeurs</Text>
                <TouchableOpacity
                  style={{ flexDirection: 'row', alignItems: 'center', gap: 2 }}
                  onPress={() => router.push('/vendeurs')}
                >
                  <Text style={{ fontFamily: 'Inter_700Bold', fontSize: 12, color: '#2563EB' }}>
                    Voir tout ({currentStats?.ventesParCaissier.length}) →
                  </Text>
                </TouchableOpacity>
              </View>
              <View style={styles.sectionWhiteCard}>
                {currentStats?.ventesParCaissier.slice(0, 5).map((c, i) => {
                  const pctCa = (currentStats.total > 0) ? Math.round((c.total / currentStats.total) * 100) : 0;
                  const rankBadgeBg = i === 0 ? '#FEF3C7' : (i === 1 ? '#F1F5F9' : (i === 2 ? '#FFEDD5' : '#F8FAFC'));
                  const rankBadgeBorder = i === 0 ? '#FCD34D' : (i === 1 ? '#CBD5E1' : (i === 2 ? '#FDBA74' : '#E2E8F0'));
                  const rankTextColor = i === 0 ? '#B45309' : (i === 1 ? '#475569' : (i === 2 ? '#C2410C' : '#64748B'));
                  const medalEmoji = i === 0 ? '🥇' : (i === 1 ? '🥈' : (i === 2 ? '🥉' : `#${i + 1}`));

                  return (
                    <View key={c.nom} style={styles.caissierRow}>
                      <View style={[styles.caissierRankBadge, { backgroundColor: rankBadgeBg, borderColor: rankBadgeBorder }]}>
                        <Text style={[styles.caissierRankText, { color: rankTextColor }]}>
                          {medalEmoji}
                        </Text>
                      </View>
                      <View style={{ flex: 1 }}>
                        <Text style={styles.caissierNom}>{c.nom}</Text>
                        <Text style={{ fontFamily: 'Inter_400Regular', fontSize: 11, color: '#64748B' }}>
                          {c.nbVentes} vente{c.nbVentes > 1 ? 's' : ''} · <Text style={{ fontFamily: 'Inter_600SemiBold', color: '#059669' }}>{pctCa}% du CA</Text>
                        </Text>
                      </View>
                      <Text style={styles.caissierTotal}>{formatMontant(c.total, devise)}</Text>
                    </View>
                  );
                })}
              </View>
            </View>
          )}

          {/* Section 4 : Caisse & Répartition des Règlements (Espèces vs Momo) */}
          <View style={styles.sectionBlock}>
            <Text style={styles.sectionHeaderTitle}>Caisse & Règlements ({periodeLabels[periode]})</Text>
            <View style={styles.reglementRow}>
              {/* Espèces */}
              <View style={styles.reglementCardGreen}>
                <View style={styles.reglementCardTop}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                    <Ionicons name="cash-outline" size={18} color="#059669" />
                    <Text style={styles.reglementLabelGreen}>Solde Espèces</Text>
                  </View>
                  <View style={styles.reglementPctBadgeGreen}>
                    <Text style={styles.reglementPctTextGreen}>
                      {(currentStats?.total ?? 0) > 0 ? Math.round(((currentStats?.especes ?? 0) / currentStats!.total) * 100) : 0}%
                    </Text>
                  </View>
                </View>
                <Text style={styles.reglementValGreen} numberOfLines={1} adjustsFontSizeToFit>
                  {formatMontant(currentStats?.soldeCaisseEspeces ?? 0, devise)}
                </Text>
                <Text style={{ fontFamily: 'Inter_500Medium', fontSize: 10, color: '#047857', marginTop: 4 }}>
                  +{formatMontant(currentStats?.especes ?? 0, devise)} encaissés · <Text style={{ color: '#DC2626' }}>-{formatMontant(currentStats?.depensesEspeces ?? 0, devise)} dép.</Text>
                </Text>
              </View>

              {/* Mobile Money */}
              <View style={styles.reglementCardBlue}>
                <View style={styles.reglementCardTop}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                    <Ionicons name="phone-portrait-outline" size={18} color="#1D4ED8" />
                    <Text style={styles.reglementLabelBlue}>Solde MoMo</Text>
                  </View>
                  <View style={styles.reglementPctBadgeBlue}>
                    <Text style={styles.reglementPctTextBlue}>
                      {(currentStats?.total ?? 0) > 0 ? Math.round(((currentStats?.momo ?? 0) / currentStats!.total) * 100) : 0}%
                    </Text>
                  </View>
                </View>
                <Text style={styles.reglementValBlue} numberOfLines={1} adjustsFontSizeToFit>
                  {formatMontant(currentStats?.soldeCaisseMomo ?? 0, devise)}
                </Text>
                <Text style={{ fontFamily: 'Inter_500Medium', fontSize: 10, color: '#1D4ED8', marginTop: 4 }}>
                  +{formatMontant(currentStats?.momo ?? 0, devise)} encaissés · <Text style={{ color: '#DC2626' }}>-{formatMontant(currentStats?.depensesMomo ?? 0, devise)} dép.</Text>
                </Text>
              </View>
            </View>
          </View>

          {/* Section 5 : Graphique d'Évolution */}
          {currentStats && currentStats.chartData.length > 0 && (
            <View style={styles.sectionBlock}>
              <Text style={styles.sectionHeaderTitle}>Évolution des Ventes</Text>
              <View style={styles.sectionWhiteCard}>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingRight: 16 }}>
                  <View style={[styles.barChart, { minWidth: periode === 'mois' ? 640 : '100%' }]}>
                    {currentStats.chartData.map((v, i) => {
                      const maxVal = Math.max(...currentStats.chartData.map(item => item.total), 1);
                      const pct = Math.round((v.total / maxVal) * 100);
                      const isTopDay = v.total > 0 && v.total === maxVal;
                      return (
                        <View key={i} style={[styles.barCol, periode === 'mois' && { width: 18 }]}>
                          <Text style={[styles.barVal, isTopDay && { color: '#059669', fontWeight: '700' }]}>
                            {v.total > 0 ? (v.total >= 1000 ? `${Math.round(v.total / 1000)}k` : v.total) : ''}
                          </Text>
                          <View style={styles.barTrack}>
                            <View style={[styles.barFill, { height: `${pct}%` }, isTopDay && { backgroundColor: '#0F172A' }]} />
                          </View>
                          <Text style={[styles.barLabel, isTopDay && { color: '#0F172A', fontWeight: '700' }]}>{v.label}</Text>
                        </View>
                      );
                    })}
                  </View>
                </ScrollView>
              </View>
            </View>
          )}

          {/* Section 6 : Alertes stock */}
          {(bilan?.stockRupture ?? 0) + (bilan?.stockFaible ?? 0) > 0 && (
            <TouchableOpacity style={styles.alertWhiteCard} onPress={() => router.push('/(tabs)/stock')}>
              <Ionicons name="warning-outline" size={20} color="#EF4444" />
              <Text style={styles.alertText}>
                {bilan?.stockRupture} rupture{(bilan?.stockRupture ?? 0) > 1 ? 's' : ''} · {bilan?.stockFaible} stock{(bilan?.stockFaible ?? 0) > 1 ? 's' : ''} faible{(bilan?.stockFaible ?? 0) > 1 ? 's' : ''}
              </Text>
              <Ionicons name="chevron-forward" size={16} color="#EF4444" />
            </TouchableOpacity>
          )}

          {/* Section 7 : Journal d'activité (Gérants & Propriétaires/Admins) */}
          {isGerantOrAdmin && (bilan?.journalActivite.length ?? 0) > 0 && (
            <View style={styles.sectionBlock}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                <Text style={styles.sectionHeaderTitle}>Journal d'activité</Text>
                <TouchableOpacity
                  style={{ flexDirection: 'row', alignItems: 'center', gap: 2 }}
                  onPress={() => router.push('/journal')}
                >
                  <Text style={{ fontFamily: 'Inter_700Bold', fontSize: 12, color: '#2563EB' }}>
                    Voir tout ({bilan?.journalActivite.length}) →
                  </Text>
                </TouchableOpacity>
              </View>

              <View style={styles.sectionWhiteCard}>
                {bilan?.journalActivite.slice(0, 5).map(item => (
                  <TouchableOpacity
                    key={item.id}
                    style={styles.journalRow}
                    onPress={() => {
                      if (item.typeTag === 'vente' && item.rawId) {
                        router.push(`/ticket/${item.rawId}`);
                      } else {
                        router.push('/journal');
                      }
                    }}
                    activeOpacity={0.7}
                  >
                    <View style={[styles.journalIconBg, { backgroundColor: `${item.badgeColor}15` }]}>
                      <Ionicons name={item.icon as any} size={16} color={item.badgeColor} />
                    </View>
                    <View style={{ flex: 1 }}>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                        <Text style={styles.journalAction}>{item.action}</Text>
                        <View style={[styles.tagBadge, { backgroundColor: `${item.badgeColor}20` }]}>
                          <Text style={[styles.tagBadgeText, { color: item.badgeColor }]}>
                            {item.typeTag.toUpperCase()}
                          </Text>
                        </View>
                      </View>
                      <Text style={styles.journalDetail}>{item.heure} · {item.utilisateur} — {item.detail}</Text>
                    </View>
                    {item.montant && (
                      <Text style={[styles.journalMontant, { color: item.badgeColor }]}>
                        {item.montant}
                      </Text>
                    )}
                  </TouchableOpacity>
                ))}
              </View>
            </View>
          )}
        </View>
      </ScrollView>

      {/* Modal Sélecteur de Période (Bouton Calendrier) */}
      <Modal visible={modalCalendarVisible} transparent animationType="slide">
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Filtrer la période du bilan</Text>
              <TouchableOpacity onPress={() => setModalCalendarVisible(false)}>
                <Ionicons name="close" size={22} color="#0F172A" />
              </TouchableOpacity>
            </View>

            <View style={{ gap: 10, marginVertical: 10 }}>
              {[
                { key: 'jour', title: "📅 Aujourd'hui", sub: "Performances et caisse de la journée en cours" },
                { key: 'semaine', title: '📊 7 Derniers Jours', sub: 'Aperçu hebdomadaire des ventes et dépenses' },
                { key: 'mois', title: '🗓️ Ce Mois (Mensuel)', sub: 'Bilan comptable mensuel complet' },
              ].map(opt => (
                <TouchableOpacity
                  key={opt.key}
                  style={[styles.calendarOptionItem, periode === opt.key && styles.calendarOptionActive]}
                  onPress={() => {
                    setPeriode(opt.key as PeriodeBilan);
                    setModalCalendarVisible(false);
                  }}
                >
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.calendarOptionTitle, periode === opt.key && { color: '#0F172A', fontFamily: 'Inter_700Bold' }]}>
                      {opt.title}
                    </Text>
                    <Text style={styles.calendarOptionSub}>{opt.sub}</Text>
                  </View>
                  {periode === opt.key && <Ionicons name="checkmark-circle" size={20} color="#0F172A" />}
                </TouchableOpacity>
              ))}
            </View>
          </View>
        </View>
      </Modal>

      {/* Modal Exportation Comptable sur Mesure */}
      <Modal visible={modalExportVisible} transparent animationType="slide" onRequestClose={() => setModalExportVisible(false)}>
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={styles.modalOverlay}>
          <TouchableOpacity style={{ flex: 1 }} activeOpacity={1} onPress={() => setModalExportVisible(false)} />
          <View style={styles.modalSheet}>
            <View style={styles.modalHeader}>
              <View style={{ flex: 1 }}>
                <Text style={styles.modalTitle}>Exportation Comptable</Text>
                <Text style={styles.modalSubtitleStr}>Générer le rapport {exportFormat.toUpperCase()} sur mesure</Text>
              </View>
              <TouchableOpacity onPress={() => setModalExportVisible(false)}>
                <Ionicons name="close" size={24} color={Colors.ink} />
              </TouchableOpacity>
            </View>

            {/* Choix du Format */}
            <View style={{ marginBottom: 12 }}>
              <Text style={styles.inputLabelStr}>FORMAT DE FICHIER</Text>
              <View style={{ flexDirection: 'row', gap: 8, marginTop: 4 }}>
                <TouchableOpacity
                  style={[styles.roleOptPillStr, exportFormat === 'pdf' && styles.roleOptPillActiveStr]}
                  onPress={() => setExportFormat('pdf')}
                >
                  <Ionicons name="document-text-outline" size={16} color={exportFormat === 'pdf' ? '#F59E0B' : '#64748B'} />
                  <Text style={[styles.roleOptTextStr, exportFormat === 'pdf' && styles.roleOptTextActiveStr]}>PDF Comptable</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.roleOptPillStr, exportFormat === 'excel' && styles.roleOptPillActiveStr]}
                  onPress={() => setExportFormat('excel')}
                >
                  <Ionicons name="stats-chart-outline" size={16} color={exportFormat === 'excel' ? '#10B981' : '#64748B'} />
                  <Text style={[styles.roleOptTextStr, exportFormat === 'excel' && styles.roleOptTextActiveStr]}>Excel Multi-Feuilles</Text>
                </TouchableOpacity>
              </View>
            </View>

            {/* Choix de la Période */}
            <View style={{ marginBottom: 12 }}>
              <Text style={styles.inputLabelStr}>PÉRIODE COMPTABLE</Text>
              <View style={{ gap: 6, marginTop: 4 }}>
                {[
                  { key: 'mois', label: '🗓️ Ce Mois-ci', desc: 'Mois en cours' },
                  { key: 'mois_precedent', label: '📅 Mois Précédent', desc: 'Mois civil achevé' },
                  { key: 'trimestre', label: '📊 Ce Trimestre (T1..T4)', desc: 'Période trimestrielle' },
                  { key: 'annee', label: '🏛️ Cette Année (Annuel)', desc: 'Bilan comptable annuel' },
                  { key: 'personnalise', label: '🔍 Période Personnalisée (Datepicker)', desc: 'Saisie libre des dates de début et fin' },
                ].map(item => (
                  <TouchableOpacity
                    key={item.key}
                    style={[
                      styles.calendarOptionItem,
                      exportPeriode === item.key && styles.calendarOptionActive,
                      { paddingVertical: 10, paddingHorizontal: 12 }
                    ]}
                    onPress={() => setExportPeriode(item.key as any)}
                  >
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.calendarOptionTitle, exportPeriode === item.key && { color: Colors.ink, fontFamily: 'Inter_700Bold' }]}>
                        {item.label}
                      </Text>
                      <Text style={styles.calendarOptionSub}>{item.desc}</Text>
                    </View>
                    {exportPeriode === item.key && <Ionicons name="checkmark-circle" size={18} color={Colors.marigold} />}
                  </TouchableOpacity>
                ))}
              </View>
            </View>

            {/* Champs Dates si Personnalisé */}
            {exportPeriode === 'personnalise' && (
              <View style={{ flexDirection: 'row', gap: 10, marginBottom: 12 }}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.inputLabelStr}>DATE DÉBUT (AAAA-MM-JJ)</Text>
                  <TextInput
                    style={styles.textInputCustomStr}
                    value={customDateDebut}
                    onChangeText={setCustomDateDebut}
                    placeholder="2026-01-01"
                    placeholderTextColor={Colors.muted}
                  />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.inputLabelStr}>DATE FIN (AAAA-MM-JJ)</Text>
                  <TextInput
                    style={styles.textInputCustomStr}
                    value={customDateFin}
                    onChangeText={setCustomDateFin}
                    placeholder="2026-12-31"
                    placeholderTextColor={Colors.muted}
                  />
                </View>
              </View>
            )}

            <TouchableOpacity
              style={[styles.btnModalAddStr, loadingExport && styles.btnDisabledStr]}
              onPress={handleGenererExport}
              disabled={loadingExport}
            >
              {loadingExport ? (
                <ActivityIndicator color={Colors.ink} />
              ) : (
                <>
                  <Ionicons name="download-outline" size={18} color={Colors.ink} />
                  <Text style={styles.btnModalAddTextStr}>
                    Générer et Exporter ({exportFormat.toUpperCase()})
                  </Text>
                </>
              )}
            </TouchableOpacity>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F8F7F4' },

  // Header
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: Spacing.marginPage, paddingTop: 8, paddingBottom: 10, borderBottomWidth: 1, borderBottomColor: Colors.line, backgroundColor: '#F8F7F4' },
  headerLeft: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: Colors.surfaceContainerLow, borderRadius: Radius.full, paddingHorizontal: 12, paddingVertical: 6, borderWidth: 1, borderColor: Colors.line },
  boutiqueName: { fontFamily: 'Inter_700Bold', fontSize: 13, color: Colors.ink },
  profilIconBtn: { padding: 2 },

  modeToggleRow: { flexDirection: 'row', gap: 8, paddingHorizontal: Spacing.marginPage, marginTop: 12, marginBottom: 4 },
  modePill: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingVertical: 8, borderRadius: Radius.full, backgroundColor: '#FFF', borderWidth: 1, borderColor: '#E2E8F0' },
  modePillActive: { backgroundColor: '#0F172A', borderColor: '#0F172A' },
  modePillText: { fontFamily: 'Inter_600SemiBold', fontSize: 12, color: '#64748B' },
  modePillTextActive: { color: '#FFF', fontFamily: 'Inter_700Bold' },

  content: { paddingHorizontal: Spacing.marginPage, paddingTop: 16, gap: 14 },

  // Segmented Bar
  segmentedBar: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#FFF', borderRadius: Radius.lg, padding: 4, borderWidth: 1, borderColor: '#E2E8F0', shadowColor: '#0F172A', shadowOffset: { width: 0, height: 1 }, shadowOpacity: 0.04, shadowRadius: 3, elevation: 1, marginTop: 2, marginBottom: 2 },
  segmentedTab: { flex: 1, paddingVertical: 8, alignItems: 'center', borderRadius: Radius.md },
  segmentedTabActive: { backgroundColor: '#0F172A' },
  segmentedTabText: { fontFamily: 'Inter_600SemiBold', fontSize: 12, color: '#64748B' },
  segmentedTabTextActive: { fontFamily: 'Inter_700Bold', color: '#FFF' },
  calendarIconBtn: { paddingHorizontal: 12, paddingVertical: 8 },

  // Carte Héro Principale
  whiteHeroCard: { backgroundColor: '#FFF', borderRadius: Radius.xl, padding: 18, borderWidth: 1, borderColor: '#E2E8F0', flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', position: 'relative', overflow: 'hidden', shadowColor: '#0F172A', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.04, shadowRadius: 6, elevation: 2 },
  heroCardLabel: { fontFamily: 'IBMPlexMono_600SemiBold', fontSize: 10, letterSpacing: 1, color: '#64748B' },
  heroCardVal: { fontFamily: 'SpaceGrotesk_700Bold', fontSize: 32, color: '#0F172A' },
  heroCardDevise: { fontFamily: 'IBMPlexMono_600SemiBold', fontSize: 14, color: '#64748B' },
  growthBadgeRow: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 6 },
  growthText: { fontFamily: 'Inter_600SemiBold', fontSize: 11, color: '#64748B' },
  walletIconWatermark: { opacity: 0.8 },

  // KPI Grid
  kpiGridRow: { flexDirection: 'row', gap: 10 },
  kpiBox: { flex: 1, backgroundColor: '#FFF', borderRadius: Radius.lg, padding: 14, borderWidth: 1, borderColor: '#E2E8F0', shadowColor: '#0F172A', shadowOffset: { width: 0, height: 1 }, shadowOpacity: 0.03, shadowRadius: 3, elevation: 1 },
  kpiBoxLabel: { fontFamily: 'IBMPlexMono_600SemiBold', fontSize: 10, color: '#64748B' },
  kpiBoxVal: { fontFamily: 'SpaceGrotesk_700Bold', fontSize: 20, color: '#0F172A', marginTop: 4 },

  fullKpiBox: { backgroundColor: '#FFF', borderRadius: Radius.lg, padding: 14, borderWidth: 1, borderColor: '#E2E8F0', shadowColor: '#0F172A', shadowOffset: { width: 0, height: 1 }, shadowOpacity: 0.03, shadowRadius: 3, elevation: 1 },
  caisseGreenVal: { fontFamily: 'SpaceGrotesk_700Bold', fontSize: 18, color: '#059669' },

  // Reliquats White Card
  reliquatWhiteCard: { backgroundColor: '#FFF', borderRadius: Radius.lg, padding: 14, borderWidth: 1, borderColor: '#FCD34D', shadowColor: '#0F172A', shadowOffset: { width: 0, height: 1 }, shadowOpacity: 0.03, shadowRadius: 3, elevation: 1 },
  reliquatGridRow: { flexDirection: 'row', gap: 10 },
  reliquatSubItem: { flex: 1, backgroundColor: '#FFFBEB', borderRadius: Radius.md, padding: 10, borderWidth: 1, borderColor: '#FEF3C7' },
  creditStatsSubRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 10, paddingTop: 8, borderTopWidth: 1, borderTopColor: '#FEF3C7' },
  creditStatsSubText: { flex: 1, fontFamily: 'Inter_400Regular', fontSize: 11, color: '#475569' },

  // Profit White Card
  profitWhiteCard: { backgroundColor: '#FFF', borderRadius: Radius.lg, padding: 14, borderWidth: 1, borderColor: '#A7F3D0', shadowColor: '#0F172A', shadowOffset: { width: 0, height: 1 }, shadowOpacity: 0.03, shadowRadius: 3, elevation: 1 },
  profitIconBadge: { width: 36, height: 36, borderRadius: 18, backgroundColor: '#ECFDF5', alignItems: 'center', justifyContent: 'center' },
  profitLabel: { fontFamily: 'IBMPlexMono_600SemiBold', fontSize: 9, color: '#047857', letterSpacing: 0.5 },
  profitValue: { fontFamily: 'SpaceGrotesk_700Bold', fontSize: 20, color: '#059669' },
  margeBadge: { backgroundColor: '#059669', borderRadius: Radius.full, paddingHorizontal: 10, paddingVertical: 4 },
  margeBadgeText: { fontFamily: 'Inter_700Bold', fontSize: 10, color: '#FFF' },
  profitDisclaimerRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 10, paddingTop: 8, borderTopWidth: 1, borderTopColor: '#F1F5F9' },
  profitDisclaimerText: { flex: 1, fontFamily: 'Inter_400Regular', fontSize: 11, color: '#B45309', lineHeight: 15 },

  // Actions Row (Exports & Shortcuts)
  actionsRow: { flexDirection: 'row', gap: 8, flexWrap: 'wrap' },
  actionBtnOutline: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, backgroundColor: '#FFF', borderRadius: Radius.md, paddingVertical: 8, borderWidth: 1, borderColor: '#E2E8F0' },
  actionBtnText: { fontFamily: 'Inter_600SemiBold', fontSize: 11 },
  exportPillAmber: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: '#FEF3C7', borderRadius: Radius.md, paddingHorizontal: 10, paddingVertical: 8, borderWidth: 1, borderColor: '#FCD34D' },
  exportPillTextAmber: { fontFamily: 'Inter_700Bold', fontSize: 11, color: '#B45309' },
  exportPillGreen: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: '#DCFCE7', borderRadius: Radius.md, paddingHorizontal: 10, paddingVertical: 8, borderWidth: 1, borderColor: '#86EFAC' },
  exportPillTextGreen: { fontFamily: 'Inter_700Bold', fontSize: 11, color: '#047857' },

  // Section Blocks
  sectionBlock: { gap: 8 },
  sectionHeaderTitle: { fontFamily: 'Inter_700Bold', fontSize: 16, color: '#0F172A' },
  sectionWhiteCard: { backgroundColor: '#FFF', borderRadius: Radius.xl, padding: 16, borderWidth: 1, borderColor: '#E2E8F0', shadowColor: '#0F172A', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.03, shadowRadius: 4, elevation: 1 },

  // Category Rows
  categoryRow: { paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: '#F1F5F9' },
  categoryName: { fontFamily: 'Inter_600SemiBold', fontSize: 14, color: '#0F172A' },
  categoryTotal: { fontFamily: 'IBMPlexMono_700Bold', fontSize: 14, color: '#0F172A' },
  categoryBarTrack: { height: 6, backgroundColor: '#F1F5F9', borderRadius: 3, marginTop: 6, overflow: 'hidden' },
  categoryBarFill: { height: '100%', borderRadius: 3 },

  // Top Products Table
  tableHeaderRow: { flexDirection: 'row', justifyContent: 'space-between', borderBottomWidth: 1, borderBottomColor: '#F1F5F9', paddingBottom: 8, marginBottom: 8 },
  tableHeaderLeft: { fontFamily: 'IBMPlexMono_600SemiBold', fontSize: 10, color: '#94A3B8', letterSpacing: 0.8 },
  tableHeaderRight: { fontFamily: 'IBMPlexMono_600SemiBold', fontSize: 10, color: '#94A3B8', letterSpacing: 0.8 },
  productTableRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: '#F1F5F9', gap: 10 },
  productRankBadge: { width: 28, height: 28, borderRadius: 14, backgroundColor: '#F1F5F9', alignItems: 'center', justifyContent: 'center' },
  productRankText: { fontFamily: 'IBMPlexMono_700Bold', fontSize: 11, color: '#0F172A' },
  productTableName: { fontFamily: 'Inter_600SemiBold', fontSize: 14, color: '#0F172A' },
  productTableCat: { fontFamily: 'Inter_400Regular', fontSize: 11, color: '#64748B', marginTop: 1 },
  productTableQty: { fontFamily: 'Inter_700Bold', fontSize: 13, color: '#0F172A' },
  productTableRev: { fontFamily: 'IBMPlexMono_400Regular', fontSize: 11, color: '#64748B', marginTop: 1 },

  // Caissier Rows
  caissierRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: '#F1F5F9', gap: 10 },
  caissierRankBadge: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center', borderWidth: 1 },
  caissierRankText: { fontFamily: 'Inter_700Bold', fontSize: 13 },
  caissierNom: { fontFamily: 'Inter_600SemiBold', fontSize: 14, color: '#0F172A' },
  caissierTotal: { fontFamily: 'IBMPlexMono_700Bold', fontSize: 13, color: '#0F172A' },

  // Reglements Row
  reglementRow: { flexDirection: 'row', gap: 10 },
  reglementCardGreen: { flex: 1, backgroundColor: '#ECFDF5', borderRadius: Radius.lg, padding: 12, borderWidth: 1, borderColor: '#A7F3D0', gap: 8 },
  reglementCardBlue: { flex: 1, backgroundColor: '#EFF6FF', borderRadius: Radius.lg, padding: 12, borderWidth: 1, borderColor: '#BFDBFE', gap: 8 },
  reglementCardTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  reglementLabelGreen: { fontFamily: 'Inter_600SemiBold', fontSize: 12, color: '#047857' },
  reglementLabelBlue: { fontFamily: 'Inter_600SemiBold', fontSize: 12, color: '#1E40AF' },
  reglementPctBadgeGreen: { backgroundColor: '#D1FAE5', paddingHorizontal: 8, paddingVertical: 2, borderRadius: Radius.full },
  reglementPctTextGreen: { fontFamily: 'IBMPlexMono_700Bold', fontSize: 11, color: '#059669' },
  reglementPctBadgeBlue: { backgroundColor: '#DBEAFE', paddingHorizontal: 8, paddingVertical: 2, borderRadius: Radius.full },
  reglementPctTextBlue: { fontFamily: 'IBMPlexMono_700Bold', fontSize: 11, color: '#1D4ED8' },
  reglementValGreen: { fontFamily: 'SpaceGrotesk_700Bold', fontSize: 16, color: '#059669' },
  reglementValBlue: { fontFamily: 'SpaceGrotesk_700Bold', fontSize: 16, color: '#1D4ED8' },

  // Chart
  barChart: { flexDirection: 'row', height: 130, alignItems: 'flex-end', gap: 8, paddingTop: 16 },
  barCol: { flex: 1, alignItems: 'center', gap: 6, height: '100%' },
  barVal: { fontFamily: 'IBMPlexMono_400Regular', fontSize: 9, color: '#94A3B8', height: 14 },
  barTrack: { flex: 1, width: '100%', backgroundColor: '#F1F5F9', borderRadius: Radius.sm, justifyContent: 'flex-end', overflow: 'hidden' },
  barFill: { backgroundColor: '#0F172A', borderRadius: Radius.sm, width: '100%' },
  barLabel: { fontFamily: 'IBMPlexMono_600SemiBold', fontSize: 11, color: '#475569' },

  // Alert Card
  alertWhiteCard: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: '#FFF', borderRadius: Radius.lg, padding: 14, borderWidth: 1, borderColor: '#FCA5A5' },
  alertText: { flex: 1, fontFamily: 'Inter_600SemiBold', fontSize: 13, color: '#EF4444' },

  // Journal Rows
  journalRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: '#F1F5F9' },
  journalIconBg: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  journalAction: { fontFamily: 'Inter_700Bold', fontSize: 13, color: '#0F172A' },
  journalDetail: { fontFamily: 'Inter_400Regular', fontSize: 11, color: '#64748B', marginTop: 1 },
  journalMontant: { fontFamily: 'IBMPlexMono_700Bold', fontSize: 13 },
  tagBadge: { paddingHorizontal: 6, paddingVertical: 2, borderRadius: 4 },
  tagBadgeText: { fontFamily: 'IBMPlexMono_600SemiBold', fontSize: 9 },

  // Modal Calendrier
  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'flex-end' },
  modalContent: { backgroundColor: '#FFF', borderTopLeftRadius: Radius.xl, borderTopRightRadius: Radius.xl, padding: 20, gap: 14 },
  modalHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  modalTitle: { fontFamily: 'SpaceGrotesk_700Bold', fontSize: 18, color: '#0F172A' },
  calendarOptionItem: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 12, paddingHorizontal: 12, borderRadius: Radius.md, borderWidth: 1, borderColor: '#E2E8F0' },
  calendarOptionActive: { backgroundColor: '#F1F5F9', borderColor: '#0F172A' },
  calendarOptionTitle: { fontFamily: 'Inter_600SemiBold', fontSize: 14, color: '#64748B' },
  calendarOptionSub: { fontFamily: 'Inter_400Regular', fontSize: 11, color: '#94A3B8', marginTop: 2 },

  // Modal Export Custom
  modalSheet: { backgroundColor: '#FFF', borderTopLeftRadius: Radius.xl, borderTopRightRadius: Radius.xl, padding: 20, gap: 12 },
  modalSubtitleStr: { fontFamily: 'Inter_400Regular', fontSize: 12, color: Colors.muted, marginTop: 2 },
  inputLabelStr: { fontFamily: 'IBMPlexMono_600SemiBold', fontSize: 10, letterSpacing: 0.8, color: Colors.muted, marginBottom: 4 },
  roleOptPillStr: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, paddingVertical: 12, borderRadius: Radius.md, borderWidth: 1, borderColor: '#E2E8F0', backgroundColor: '#F8FAFC' },
  roleOptPillActiveStr: { backgroundColor: '#0F172A', borderColor: '#0F172A' },
  roleOptTextStr: { fontFamily: 'Inter_600SemiBold', fontSize: 13, color: '#64748B' },
  roleOptTextActiveStr: { fontFamily: 'Inter_700Bold', color: '#FFFFFF' },
  textInputCustomStr: { borderWidth: 1, borderColor: Colors.line, borderRadius: Radius.md, paddingHorizontal: 12, paddingVertical: 10, fontFamily: 'IBMPlexMono_400Regular', fontSize: 13, color: Colors.ink, backgroundColor: Colors.surface },
  btnModalAddStr: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, backgroundColor: Colors.marigold, borderRadius: Radius.md, paddingVertical: 14, marginTop: 8 },
  btnModalAddTextStr: { fontFamily: 'SpaceGrotesk_700Bold', fontSize: 14, color: Colors.ink },
  btnDisabledStr: { opacity: 0.5 },
});
