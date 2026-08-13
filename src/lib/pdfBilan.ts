import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import { Platform } from 'react-native';
import { formatMontant } from '@/lib/colors';

export interface BilanReportData {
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

export function generateBilanHTML(data: BilanReportData): string {
  const deviseFormatted = data.devise === 'XOF' ? 'FCFA' : data.devise;
  const dateStr = data.dateGeneration.toLocaleDateString('fr-FR', {
    day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit'
  });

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

  // Render rows for categories
  const categoriesRows = data.topCategories.map(cat => {
    const part = data.chiffreAffaires > 0 ? ((cat.total / data.chiffreAffaires) * 100).toFixed(1) : '0';
    return `
      <tr>
        <td style="padding: 8px 10px; border-bottom: 1px solid #E2E8F0; font-weight: 600;">${cat.categorie}</td>
        <td style="padding: 8px 10px; border-bottom: 1px solid #E2E8F0; text-align: right; font-family: monospace; font-weight: 700;">
          ${formatMontant(cat.total, deviseFormatted)}
        </td>
        <td style="padding: 8px 10px; border-bottom: 1px solid #E2E8F0; text-align: right; font-weight: 700; color: #D97706;">
          ${part}%
        </td>
      </tr>
    `;
  }).join('');

  // Render rows for top products
  const produitsRows = (data.topProduits ?? []).map((p, idx) => `
    <tr>
      <td style="padding: 8px 10px; border-bottom: 1px solid #E2E8F0; font-weight: 600;">#${idx + 1} ${p.nom}</td>
      <td style="padding: 8px 10px; border-bottom: 1px solid #E2E8F0; text-align: center; font-family: monospace;">${p.quantite}</td>
      <td style="padding: 8px 10px; border-bottom: 1px solid #E2E8F0; text-align: right; font-family: monospace; font-weight: 700;">
        ${formatMontant(p.total, deviseFormatted)}
      </td>
    </tr>
  `).join('');

  // Render rows for caissiers
  const caissiersRows = (data.ventesParCaissier ?? []).map((c, idx) => {
    const pct = data.chiffreAffaires > 0 ? ((c.total / data.chiffreAffaires) * 100).toFixed(1) : '0';
    return `
      <tr>
        <td style="padding: 8px 10px; border-bottom: 1px solid #E2E8F0; font-weight: 600;">#${idx + 1} ${c.nom}</td>
        <td style="padding: 8px 10px; border-bottom: 1px solid #E2E8F0; text-align: center; font-family: monospace;">${c.nbVentes}</td>
        <td style="padding: 8px 10px; border-bottom: 1px solid #E2E8F0; text-align: right; font-family: monospace; font-weight: 700;">${formatMontant(c.total, deviseFormatted)}</td>
        <td style="padding: 8px 10px; border-bottom: 1px solid #E2E8F0; text-align: right; font-weight: 700; color: #2563EB;">${pct}%</td>
      </tr>
    `;
  }).join('');

  // Render rows for expenses detail
  const depensesRows = (data.detailDepenses ?? []).slice(0, 50).map(d => `
    <tr>
      <td style="padding: 6px 8px; border-bottom: 1px solid #E2E8F0; font-size: 11px; font-family: monospace;">${d.date}</td>
      <td style="padding: 6px 8px; border-bottom: 1px solid #E2E8F0; font-size: 11px; font-weight: 600;">${d.categorie}</td>
      <td style="padding: 6px 8px; border-bottom: 1px solid #E2E8F0; font-size: 11px; color: #334155;">${d.description}</td>
      <td style="padding: 6px 8px; border-bottom: 1px solid #E2E8F0; font-size: 11px; text-transform: capitalize;">${d.mode === 'especes' ? 'Espèces' : 'MoMo'}</td>
      <td style="padding: 6px 8px; border-bottom: 1px solid #E2E8F0; font-size: 11px; text-align: right; font-family: monospace; font-weight: 700; color: #DC2626;">-${formatMontant(d.montant, deviseFormatted)}</td>
      <td style="padding: 6px 8px; border-bottom: 1px solid #E2E8F0; font-size: 11px; color: #64748B;">${d.auteur}</td>
    </tr>
  `).join('');

  // Render rows for dettes detail
  const dettesRows = (data.detailDettes ?? []).map(r => `
    <tr>
      <td style="padding: 6px 8px; border-bottom: 1px solid #E2E8F0; font-size: 11px; font-weight: 600;">${r.client} ${r.telephone ? `<br/><span style="font-weight: 400; color: #64748B;">${r.telephone}</span>` : ''}</td>
      <td style="padding: 6px 8px; border-bottom: 1px solid #E2E8F0; font-size: 11px; font-family: monospace;">${r.date}</td>
      <td style="padding: 6px 8px; border-bottom: 1px solid #E2E8F0; font-size: 11px; text-align: right; font-family: monospace;">${formatMontant(r.montantInitial, deviseFormatted)}</td>
      <td style="padding: 6px 8px; border-bottom: 1px solid #E2E8F0; font-size: 11px; text-align: right; font-family: monospace; font-weight: 700; color: #D97706;">${formatMontant(r.restant, deviseFormatted)}</td>
      <td style="padding: 6px 8px; border-bottom: 1px solid #E2E8F0; font-size: 11px; text-align: center;"><span style="background: #FEF3C7; color: #92400E; padding: 2px 6px; border-radius: 4px; font-size: 10px; font-weight: 700;">${r.statut.toUpperCase()}</span></td>
    </tr>
  `).join('');

  // Render rows for journal activite
  const journalRows = (data.journalActivite ?? []).slice(0, 30).map(j => `
    <tr>
      <td style="padding: 6px 8px; border-bottom: 1px solid #E2E8F0; font-size: 11px; font-family: monospace;">${j.heure}</td>
      <td style="padding: 6px 8px; border-bottom: 1px solid #E2E8F0; font-size: 11px; font-weight: 600;">${j.utilisateur}</td>
      <td style="padding: 6px 8px; border-bottom: 1px solid #E2E8F0; font-size: 11px;">${j.action}</td>
      <td style="padding: 6px 8px; border-bottom: 1px solid #E2E8F0; font-size: 11px; color: #555;">${j.detail}</td>
      <td style="padding: 6px 8px; border-bottom: 1px solid #E2E8F0; font-size: 11px; text-align: right; font-family: monospace; font-weight: 700;">${j.montant ?? '—'}</td>
    </tr>
  `).join('');

  return `
    <!DOCTYPE html>
    <html>
      <head>
        <meta charset="utf-8" />
        <title>Rapport Comptable Officiel - ${data.boutiqueNom}</title>
        <style>
          body { font-family: 'Helvetica Neue', Helvetica, Arial, sans-serif; padding: 24px; color: #0F172A; background: #FFF; line-height: 1.4; }
          .header { display: flex; justify-content: space-between; align-items: center; border-bottom: 3px solid #0F172A; padding-bottom: 14px; margin-bottom: 20px; }
          .title { font-size: 24px; font-weight: 800; color: #0F172A; text-transform: uppercase; letter-spacing: -0.5px; }
          .subtitle { font-size: 12px; color: #475569; margin-top: 3px; font-weight: 700; letter-spacing: 0.5px; }
          .badge-audit { background: #0F172A; color: #FFF; font-size: 10px; font-weight: 700; padding: 4px 8px; border-radius: 4px; text-transform: uppercase; margin-top: 4px; display: inline-block; }
          .section-title { font-size: 13px; font-weight: 800; text-transform: uppercase; letter-spacing: 0.8px; color: #0F172A; border-left: 4px solid #2563EB; padding-left: 10px; margin: 24px 0 12px 0; }
          
          .compte-resultat { width: 100%; border-collapse: collapse; margin-bottom: 20px; background: #F8FAFC; border: 1px solid #CBD5E1; border-radius: 6px; overflow: hidden; }
          .compte-resultat td { padding: 10px 14px; border-bottom: 1px solid #E2E8F0; font-size: 12px; }
          .compte-resultat tr.row-total { background: #E2E8F0; font-weight: 800; font-size: 13px; }
          .compte-resultat tr.row-resultat { background: #FEF3C7; font-weight: 800; font-size: 14px; color: #92400E; }
          .compte-resultat tr.row-caisse { background: #DCFCE7; font-weight: 800; font-size: 14px; color: #166534; }

          .kpi-grid { display: grid; grid-template-columns: 1fr 1fr 1fr; gap: 10px; margin-bottom: 16px; }
          .kpi-card { background: #F8FAFC; border: 1px solid #E2E8F0; border-radius: 8px; padding: 10px 12px; }
          .kpi-title { font-size: 10px; font-weight: 700; color: #64748B; text-transform: uppercase; letter-spacing: 0.5px; margin-bottom: 3px; }
          .kpi-value { font-size: 16px; font-weight: 800; color: #0F172A; font-family: monospace; }
          .kpi-sub { font-size: 10px; color: #64748B; margin-top: 2px; }

          table { width: 100%; border-collapse: collapse; margin-top: 6px; margin-bottom: 16px; }
          th { background: #F1F5F9; font-size: 10px; font-weight: 700; text-transform: uppercase; color: #475569; padding: 8px; border-bottom: 2px solid #CBD5E1; }
          .footer { margin-top: 36px; padding-top: 14px; border-top: 1px solid #E2E8F0; font-size: 10px; color: #94A3B8; text-align: center; }
          .page-break { page-break-before: always; }
        </style>
      </head>
      <body>
        <!-- EN-TÊTE COMPTABLE OFFICIEL -->
        <div class="header">
          <div>
            <div class="title">${data.boutiqueNom}</div>
            <div class="subtitle">RAPPORT DE REVUE COMPTABLE & BILAN ANNUEL/PÉRIODIQUE</div>
            <div class="badge-audit">DOCUMENT COMPTABLE AUDITÉ · EXPORT AUTOMATISÉ</div>
          </div>
          <div style="text-align: right; font-size: 11px; color: #475569;">
            <div><strong>Période d'Analyse :</strong> ${data.periodeLabel}</div>
            <div><strong>Édité le :</strong> ${dateStr}</div>
            <div><strong>Devise d'Exploitation :</strong> ${deviseFormatted}</div>
          </div>
        </div>

        <!-- 1. COMPTE DE RÉSULTAT SIMPLIFIÉ -->
        <div class="section-title">1. COMPTE DE RÉSULTAT SIMPLIFIÉ & REVENUS ENCAISSÉS</div>
        <table class="compte-resultat">
          <tbody>
            <tr>
              <td><strong>Chiffre d'Affaires Encaissé (Comptant + Acomptes)</strong></td>
              <td style="text-align: right; font-family: monospace; font-weight: 700; color: #166534;">+${formatMontant(data.chiffreAffaires, deviseFormatted)}</td>
            </tr>
            <tr>
              <td style="padding-left: 28px; color: #64748B;">└ dont Ventes en Espèces</td>
              <td style="text-align: right; font-family: monospace; color: #64748B;">${formatMontant(especes, deviseFormatted)}</td>
            </tr>
            <tr>
              <td style="padding-left: 28px; color: #64748B;">└ dont Ventes en Mobile Money</td>
              <td style="text-align: right; font-family: monospace; color: #64748B;">${formatMontant(momo, deviseFormatted)}</td>
            </tr>
            <tr>
              <td><strong>Ventes à Crédit de la Période (Engagées / Créances)</strong></td>
              <td style="text-align: right; font-family: monospace; font-weight: 600; color: #D97706;">${formatMontant(ventesCredit, deviseFormatted)}</td>
            </tr>
            <tr style="border-top: 2px solid #CBD5E1;">
              <td><strong>Dépenses & Charges d'Exploitation Totales</strong></td>
              <td style="text-align: right; font-family: monospace; font-weight: 700; color: #DC2626;">-${formatMontant(totalDepenses, deviseFormatted)}</td>
            </tr>
            <tr>
              <td style="padding-left: 28px; color: #64748B;">└ dont Dépenses Espèces</td>
              <td style="text-align: right; font-family: monospace; color: #64748B;">-${formatMontant(depensesEspeces, deviseFormatted)}</td>
            </tr>
            <tr>
              <td style="padding-left: 28px; color: #64748B;">└ dont Dépenses Mobile Money</td>
              <td style="text-align: right; font-family: monospace; color: #64748B;">-${formatMontant(depensesMomo, deviseFormatted)}</td>
            </tr>
            <tr class="row-resultat">
              <td><strong>RÉSULTAT NET ESTIMÉ (Marge Brute - Dépenses)</strong></td>
              <td style="text-align: right; font-family: monospace; font-weight: 800; font-size: 15px;">${formatMontant(data.beneficeNet, deviseFormatted)}</td>
            </tr>
          </tbody>
        </table>

        <!-- 2. TRÉSORERIE & SOLDE DE CAISSE NET -->
        <div class="section-title">2. ÉTAT DU SOLDE DE CAISSE NET & ACTIFS CIRCULANTS</div>
        <div class="kpi-grid">
          <div class="kpi-card" style="border-color: #86EFAC; background: #F0FDF4;">
            <div class="kpi-title" style="color: #166534;">💵 Solde Caisse Espèces</div>
            <div class="kpi-value" style="color: #166534;">${formatMontant(soldeEspeces, deviseFormatted)}</div>
            <div class="kpi-sub">+${formatMontant(especes, deviseFormatted)} enc. · -${formatMontant(depensesEspeces, deviseFormatted)} dép.</div>
          </div>

          <div class="kpi-card" style="border-color: #93C5FD; background: #EFF6FF;">
            <div class="kpi-title" style="color: #1E40AF;">📱 Solde Mobile Money</div>
            <div class="kpi-value" style="color: #1E40AF;">${formatMontant(soldeMomo, deviseFormatted)}</div>
            <div class="kpi-sub">+${formatMontant(momo, deviseFormatted)} enc. · -${formatMontant(depensesMomo, deviseFormatted)} dép.</div>
          </div>

          <div class="kpi-card" style="border-color: #FDE68A; background: #FFFBEB;">
            <div class="kpi-title" style="color: #92400E;">🏦 SOLDE CAISSE GLOBAL NET</div>
            <div class="kpi-value" style="color: #92400E;">${formatMontant(soldeCaisseReel, deviseFormatted)}</div>
            <div class="kpi-sub">Total liquide dispo en caisse</div>
          </div>

          <div class="kpi-card">
            <div class="kpi-title">Dettes Clients à Recouvrer</div>
            <div class="kpi-value" style="color: #D97706;">${formatMontant(encoursDettes, deviseFormatted)}</div>
            <div class="kpi-sub">Créances clients hors caisse</div>
          </div>

          <div class="kpi-card">
            <div class="kpi-title">Monnaie Due aux Clients</div>
            <div class="kpi-value" style="color: #475569;">${formatMontant(encoursMonnaie, deviseFormatted)}</div>
            <div class="kpi-sub">Engagements reliquats monnaie</div>
          </div>

          <div class="kpi-card">
            <div class="kpi-title">Valeur Stock (Coût Achat)</div>
            <div class="kpi-value">${formatMontant(data.valeurStockCost, deviseFormatted)}</div>
            <div class="kpi-sub">Valorisation du catalogue actif</div>
          </div>
        </div>

        <!-- 3. VENTILATION DES REVENUS PAR CATÉGORIE -->
        <div class="section-title">3. VENTILATION DES REVENUS PAR CATÉGORIE DE PRODUITS</div>
        <table>
          <thead>
            <tr>
              <th style="text-align: left;">CATÉGORIE DE PRODUITS</th>
              <th style="text-align: right;">CHIFFRE D'AFFAIRES</th>
              <th style="text-align: right;">PART DU CA TOTAL (%)</th>
            </tr>
          </thead>
          <tbody>
            ${categoriesRows}
          </tbody>
        </table>

        <!-- 4. PERFORMANCES DES VENDEURS / CAISSIERS -->
        ${caissiersRows ? `
        <div class="section-title">4. PERFORMANCES COMMERCIALES DES VENDEURS & CAISSIERS</div>
        <table>
          <thead>
            <tr>
              <th style="text-align: left;">VENDEUR / CAISSIER</th>
              <th style="text-align: center;">NOMBRE DE VENTES</th>
              <th style="text-align: right;">CHIFFRE D'AFFAIRES</th>
              <th style="text-align: right;">PART DU CA (%)</th>
            </tr>
          </thead>
          <tbody>
            ${caissiersRows}
          </tbody>
        </table>
        ` : ''}

        <!-- 5. TOP PRODUITS COMPTABLES -->
        ${produitsRows ? `
        <div class="section-title">5. PRODUITS LES PLUS VENDUS (TOP ARTICLES)</div>
        <table>
          <thead>
            <tr>
              <th style="text-align: left;">PRODUIT</th>
              <th style="text-align: center;">UNITÉS VENDUES</th>
              <th style="text-align: right;">REVENU GÉNÉRÉ</th>
            </tr>
          </thead>
          <tbody>
            ${produitsRows}
          </tbody>
        </table>
        ` : ''}

        <!-- 6. JOURNAL DES DÉPENSES & CHARGES -->
        ${depensesRows ? `
        <div class="section-title">6. JOURNAL DES DÉPENSES & CHARGES D'EXPLOITATION</div>
        <table>
          <thead>
            <tr>
              <th style="text-align: left;">DATE</th>
              <th style="text-align: left;">CATÉGORIE</th>
              <th style="text-align: left;">DESCRIPTION / MOTIF</th>
              <th style="text-align: left;">MODE</th>
              <th style="text-align: right;">MONTANT</th>
              <th style="text-align: left;">AUTEUR</th>
            </tr>
          </thead>
          <tbody>
            ${depensesRows}
          </tbody>
        </table>
        ` : ''}

        <!-- 7. EXTRAIT DES DETTES CLIENTS À RECOUVRER -->
        ${dettesRows ? `
        <div class="section-title">7. EXTRAIT DES DETTES CLIENTS À RECOUVRER</div>
        <table>
          <thead>
            <tr>
              <th style="text-align: left;">NOM DU CLIENT</th>
              <th style="text-align: left;">DATE VENTE</th>
              <th style="text-align: right;">MONTANT INITIAL</th>
              <th style="text-align: right;">RESTANT DÛ</th>
              <th style="text-align: center;">STATUT</th>
            </tr>
          </thead>
          <tbody>
            ${dettesRows}
          </tbody>
        </table>
        ` : ''}

        <!-- 8. JOURNAL D'ACTIVITÉ CIBLE -->
        ${journalRows ? `
        <div class="section-title">8. EXTRAIT DU JOURNAL D'ACTIVITÉ CIBLE & OPÉRATIONS</div>
        <table>
          <thead>
            <tr>
              <th style="text-align: left;">HEURE</th>
              <th style="text-align: left;">AUTEUR</th>
              <th style="text-align: left;">ACTION</th>
              <th style="text-align: left;">DÉTAILS</th>
              <th style="text-align: right;">MONTANT</th>
            </tr>
          </thead>
          <tbody>
            ${journalRows}
          </tbody>
        </table>
        ` : ''}

        <div class="footer">
          Document d'audit financier confidentiel édité pour la direction de ${data.boutiqueNom} · Application SaaS de Gestion de Boutique
        </div>
      </body>
    </html>
  `;
}

export async function printOrShareBilan(data: BilanReportData) {
  try {
    const html = generateBilanHTML(data);

    if (Platform.OS === 'web') {
      await Print.printAsync({ html });
    } else {
      const { uri } = await Print.printToFileAsync({ html });
      if (await Sharing.isAvailableAsync()) {
        await Sharing.shareAsync(uri, {
          mimeType: 'application/pdf',
          dialogTitle: `Rapport Comptable Officiel ${data.boutiqueNom}`,
          UTI: 'com.adobe.pdf',
        });
      } else {
        await Print.printAsync({ uri });
      }
    }
  } catch (err) {
    console.log('Erreur impression bilan PDF', err);
  }
}
