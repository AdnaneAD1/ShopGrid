import * as XLSX from 'xlsx';
import * as FileSystem from 'expo-file-system/legacy';
import * as Sharing from 'expo-sharing';
import { Platform } from 'react-native';

// Correctif Web pour SheetJS (xlsx) Metro bundler (évite l'erreur M_ID sur navigateur)
if (typeof window !== 'undefined') {
  (window as any).global = window;
  (window as any).cptable = (window as any).cptable || {};
}

export interface ExcelBilanData {
  boutiqueNom: string;
  devise: string;
  periodeLabel: string;
  chiffreAffaires: number;
  especes?: number;
  momo?: number;
  ventesCreditTotales?: number;
  totalDepenses?: number;
  depensesEspeces?: number;
  depensesMomo?: number;
  soldeCaisseEspeces?: number;
  soldeCaisseMomo?: number;
  soldeCaisseReel?: number;
  encoursDettes?: number;
  encoursMonnaieDue?: number;
  beneficeNet: number;
  valeurStockCost: number;
  tauxMarge: number;
  nombreVentes: number;
  lignesSansCoutCount?: number;
  topProduits?: { nom: string; quantite: number; total: number }[];
  ventesParJour: { jour: string; total: number }[];
  topCategories: { categorie: string; total: number }[];
  ventesParCaissier?: { nom: string; total: number; nbVentes: number }[];
  journalActivite?: { heure: string; utilisateur: string; action: string; detail: string; montant?: string }[];
  detailDepenses?: { date: string; categorie: string; description: string; mode: string; montant: number; auteur: string }[];
  detailDettes?: { client: string; telephone?: string; montantInitial: number; restant: number; date: string; statut: string }[];
  dateGeneration: Date;
}

const B64_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/=';

function uint8ArrayToBase64(bytes: Uint8Array): string {
  let result = '';
  const len = bytes.length;
  for (let i = 0; i < len; i += 3) {
    const b1 = bytes[i];
    const b2 = i + 1 < len ? bytes[i + 1] : 0;
    const b3 = i + 2 < len ? bytes[i + 2] : 0;

    const enc1 = b1 >> 2;
    const enc2 = ((b1 & 3) << 4) | (b2 >> 4);
    let enc3 = ((b2 & 15) << 2) | (b3 >> 6);
    let enc4 = b3 & 63;

    if (i + 1 >= len) {
      enc3 = 64;
      enc4 = 64;
    } else if (i + 2 >= len) {
      enc4 = 64;
    }

    result += B64_CHARS.charAt(enc1) + B64_CHARS.charAt(enc2) + B64_CHARS.charAt(enc3) + B64_CHARS.charAt(enc4);
  }
  return result;
}

function stringToArrayBuffer(s: string): ArrayBuffer {
  const buf = new ArrayBuffer(s.length);
  const view = new Uint8Array(buf);
  for (let i = 0; i < s.length; i++) {
    view[i] = s.charCodeAt(i) & 0xff;
  }
  return buf;
}

export async function exportBilanToExcel(data: ExcelBilanData) {
  const dateStr = data.dateGeneration.toLocaleDateString('fr-FR', {
    day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit'
  });
  const deviseFormatted = data.devise === 'XOF' ? 'FCFA' : data.devise;

  const totalDepenses = data.totalDepenses ?? 0;
  const depensesEspeces = data.depensesEspeces ?? 0;
  const depensesMomo = data.depensesMomo ?? 0;
  const especes = data.especes ?? 0;
  const momo = data.momo ?? 0;
  const soldeEspeces = data.soldeCaisseEspeces ?? (especes - depensesEspeces);
  const soldeMomo = data.soldeCaisseMomo ?? (momo - depensesMomo);
  const soldeCaisseReel = data.soldeCaisseReel ?? (soldeEspeces + soldeMomo);
  const encoursDettes = data.encoursDettes ?? 0;
  const encoursMonnaie = data.encoursMonnaieDue ?? 0;
  const ventesCredit = data.ventesCreditTotales ?? 0;

  const wb = XLSX.utils.book_new();

  // ── FEUILLE 1 : TABLEAU DE BORD EXÉCUTIF ──────────────────────
  const summarySheetData = [
    [`RAPPORT COMPTABLE ET BILAN FINANCIER AUDITÉ`, data.boutiqueNom.toUpperCase()],
    [`Période d'Analyse`, data.periodeLabel],
    [`Date d'Édition`, dateStr],
    [`Devise d'Exploitation`, deviseFormatted],
    [],
    [`INDICATEURS COMPTABLES CLÉS`, `VALEUR EN ${deviseFormatted}`, `NOTES COMPTABLES DE GESTION`],
    [`Chiffre d'Affaires Encaissé Total`, data.chiffreAffaires, `Ventes comptant + acomptes dettes reçus (${data.nombreVentes} tickets)`],
    [`  └ Total Ventes Espèces`, especes, `Encaissés liquides en espèces`],
    [`  └ Total Ventes Mobile Money`, momo, `Encaissés via virement / MoMo`],
    [`Ventes à Crédit (Engagées/Créances)`, ventesCredit, `Ventes à crédit effectuées dans la période (hors caisse)`],
    [`Total Dépenses & Charges d'Exploitation`, totalDepenses, `Dépenses soustraites de la caisse`],
    [`  └ Dépenses Espèces`, depensesEspeces, `Charges payées en espèces`],
    [`  └ Dépenses Mobile Money`, depensesMomo, `Charges payées via MoMo`],
    [`SOLDE CAISSE ESPÈCES NET`, soldeEspeces, `Liquide disponible en caisse espèces`],
    [`SOLDE CAISSE MOMO NET`, soldeMomo, `Solde disponible sur compte Mobile Money`],
    [`SOLDE CAISSE GLOBAL DISPONIBLE`, soldeCaisseReel, `Solde total disponible (Caisse Espèces + MoMo)`],
    [`Bénéfice Net Estimé`, data.beneficeNet, `Marge réalisée déduite des dépenses`],
    [`Taux de Marge Moyenne (%)`, `${data.tauxMarge.toFixed(2)}%`, `Rentabilité brute`],
    [`Dettes Clients à Recouvrer`, encoursDettes, `Créances clients restantes hors caisse`],
    [`Monnaie Due aux Clients`, encoursMonnaie, `Reliquats de monnaie dus aux clients`],
    [`Valeur du Stock (Prix Fournisseur)`, data.valeurStockCost, `Valorisation d'inventaire au coût d'achat`],
  ];

  const wsSummary = XLSX.utils.aoa_to_sheet(summarySheetData);
  wsSummary['!cols'] = [{ wch: 40 }, { wch: 25 }, { wch: 55 }];
  XLSX.utils.book_append_sheet(wb, wsSummary, 'Tableau de Bord');

  // ── FEUILLE 2 : COMPTE DE RÉSULTAT SIMPLIFIÉ ──────────────────────
  const crSheetData = [
    [`COMPTE DE RÉSULTAT SIMPLIFIÉ`, `Période: ${data.periodeLabel}`, `Montants en ${deviseFormatted}`],
    [],
    [`RUBRIQUE COMPTABLE`, `MONTANT (${deviseFormatted})`],
    [`CHIFFRE D'AFFAIRES ENCAISSÉ`, data.chiffreAffaires],
    [`  - Espèces`, especes],
    [`  - Mobile Money`, momo],
    [`VENTES À CRÉDIT ENGAGÉES`, ventesCredit],
    [`DÉPENSES ET CHARGES D'EXPLOITATION`, -totalDepenses],
    [`  - Dépenses Espèces`, -depensesEspeces],
    [`  - Dépenses Mobile Money`, -depensesMomo],
    [`RÉSULTAT NET ESTIMÉ`, data.beneficeNet],
    [],
    [`ÉVOLUTION DU SOLDE DE CAISSE DISPONIBLE`, soldeCaisseReel],
  ];
  const wsCR = XLSX.utils.aoa_to_sheet(crSheetData);
  wsCR['!cols'] = [{ wch: 45 }, { wch: 25 }, { wch: 30 }];
  XLSX.utils.book_append_sheet(wb, wsCR, 'Compte de Résultat');

  // ── FEUILLE 3 : DÉPENSES & CHARGES DÉTAILLÉES ─────────────────────
  if (data.detailDepenses && data.detailDepenses.length > 0) {
    const depensesSheetData = [
      [`Date & Heure`, `Catégorie`, `Description / Motif`, `Mode de Paiement`, `Montant (${deviseFormatted})`, `Enregistré Par`],
      ...data.detailDepenses.map(d => [
        d.date, d.categorie, d.description, d.mode === 'especes' ? 'Espèces' : 'Mobile Money', d.montant, d.auteur
      ])
    ];
    const wsDepenses = XLSX.utils.aoa_to_sheet(depensesSheetData);
    wsDepenses['!cols'] = [{ wch: 20 }, { wch: 25 }, { wch: 40 }, { wch: 18 }, { wch: 20 }, { wch: 20 }];
    XLSX.utils.book_append_sheet(wb, wsDepenses, 'Journal Dépenses');
  }

  // ── FEUILLE 4 : PERFORMANCES VENDEURS / CAISSIERS ─────────────────────
  if (data.ventesParCaissier && data.ventesParCaissier.length > 0) {
    const vendeursSheetData = [
      [`Rang`, `Vendeur / Caissier`, `Nombre de Ventes`, `Total CA (${deviseFormatted})`, `Part du CA (%)`],
      ...data.ventesParCaissier.map((c, idx) => {
        const pct = data.chiffreAffaires > 0 ? ((c.total / data.chiffreAffaires) * 100).toFixed(1) + '%' : '0%';
        return [`#${idx + 1}`, c.nom, c.nbVentes, c.total, pct];
      })
    ];
    const wsVendeurs = XLSX.utils.aoa_to_sheet(vendeursSheetData);
    wsVendeurs['!cols'] = [{ wch: 8 }, { wch: 30 }, { wch: 18 }, { wch: 22 }, { wch: 16 }];
    XLSX.utils.book_append_sheet(wb, wsVendeurs, 'Performances Vendeurs');
  }

  // ── FEUILLE 5 : TOP PRODUITS ─────────────────────
  if (data.topProduits && data.topProduits.length > 0) {
    const topProduitsSheetData = [
      [`Rang`, `Nom du Produit`, `Quantité Vendue`, `Revenu Généré (${deviseFormatted})`],
      ...data.topProduits.map((p, idx) => [`#${idx + 1}`, p.nom, p.quantite, p.total])
    ];
    const wsTopProduits = XLSX.utils.aoa_to_sheet(topProduitsSheetData);
    wsTopProduits['!cols'] = [{ wch: 8 }, { wch: 35 }, { wch: 18 }, { wch: 25 }];
    XLSX.utils.book_append_sheet(wb, wsTopProduits, 'Top Produits');
  }

  // ── FEUILLE 6 : VENTILATION PAR CATÉGORIE ─────────────────────
  const categoriesSheetData = [
    [`Catégorie de Produits`, `Chiffre d'Affaires (${deviseFormatted})`, `Part du CA (%)`],
    ...data.topCategories.map(cat => {
      const part = data.chiffreAffaires > 0 ? ((cat.total / data.chiffreAffaires) * 100).toFixed(1) + '%' : '0%';
      return [cat.categorie, cat.total, part];
    })
  ];
  const wsCategories = XLSX.utils.aoa_to_sheet(categoriesSheetData);
  wsCategories['!cols'] = [{ wch: 30 }, { wch: 25 }, { wch: 18 }];
  XLSX.utils.book_append_sheet(wb, wsCategories, 'Ventes par Catégorie');

  // ── FEUILLE 7 : DETTES CLIENTS À RECOUVRER ─────────────────────
  if (data.detailDettes && data.detailDettes.length > 0) {
    const dettesSheetData = [
      [`Nom du Client`, `Téléphone`, `Date Création`, `Montant Initial (${deviseFormatted})`, `Restant Dû (${deviseFormatted})`, `Statut`],
      ...data.detailDettes.map(r => [r.client, r.telephone ?? '—', r.date, r.montantInitial, r.restant, r.statut])
    ];
    const wsDettes = XLSX.utils.aoa_to_sheet(dettesSheetData);
    wsDettes['!cols'] = [{ wch: 25 }, { wch: 18 }, { wch: 18 }, { wch: 22 }, { wch: 22 }, { wch: 14 }];
    XLSX.utils.book_append_sheet(wb, wsDettes, 'Dettes Clients');
  }

  // ── FEUILLE 8 : ENCAISSEMENTS JOURNALIERS ─────────────────────
  const journalierSheetData = [
    [`Date / Jour`, `Total Encaissé (${deviseFormatted})`],
    ...data.ventesParJour.map(j => [j.jour, j.total])
  ];
  const wsJournalier = XLSX.utils.aoa_to_sheet(journalierSheetData);
  wsJournalier['!cols'] = [{ wch: 25 }, { wch: 25 }];
  XLSX.utils.book_append_sheet(wb, wsJournalier, 'Encaissements Journaliers');

  // ── FEUILLE 9 : JOURNAL D'ACTIVITÉ COMPTABLE ─────────────────────
  if (data.journalActivite && data.journalActivite.length > 0) {
    const journalSheetData = [
      [`Heure`, `Auteur`, `Action`, `Détails`, `Montant (${deviseFormatted})`],
      ...data.journalActivite.map(j => [j.heure, j.utilisateur, j.action, j.detail, j.montant ?? '—'])
    ];
    const wsJournal = XLSX.utils.aoa_to_sheet(journalSheetData);
    wsJournal['!cols'] = [{ wch: 12 }, { wch: 20 }, { wch: 25 }, { wch: 35 }, { wch: 20 }];
    XLSX.utils.book_append_sheet(wb, wsJournal, "Journal d'Activité");
  }

  const safeName = data.boutiqueNom.replace(/[^a-zA-Z0-9_-]/g, '_');
  const fileName = `Bilan_Comptable_${safeName}_${Date.now()}.xlsx`;

  if (Platform.OS === 'web') {
    const wboutBinary = XLSX.write(wb, { bookType: 'xlsx', type: 'binary' });
    const arrayBuffer = stringToArrayBuffer(wboutBinary);
    const blob = new Blob([arrayBuffer], {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    });
    const link = document.createElement('a');
    const url = URL.createObjectURL(blob);
    link.setAttribute('href', url);
    link.setAttribute('download', fileName);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  } else {
    // Mobile File System
    const wboutArray = XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
    const wboutBase64 = uint8ArrayToBase64(new Uint8Array(wboutArray));
    const baseDir = FileSystem.cacheDirectory || FileSystem.documentDirectory || '';
    const fileUri = baseDir.endsWith('/') ? `${baseDir}${fileName}` : `${baseDir}/${fileName}`;
    
    await FileSystem.writeAsStringAsync(fileUri, wboutBase64, {
      encoding: FileSystem.EncodingType.Base64,
    });

    if (await Sharing.isAvailableAsync()) {
      await Sharing.shareAsync(fileUri, {
        mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        dialogTitle: `Exporter Bilan Excel ${data.boutiqueNom}`,
      });
    }
  }
}
