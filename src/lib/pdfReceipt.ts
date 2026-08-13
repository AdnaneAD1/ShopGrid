import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import { Platform } from 'react-native';
import { formatMontant } from '@/lib/colors';
import { formatQuantiteAvecUnite, formatLigneVenteTicket } from '@/lib/config';
import type { Produit } from '@/lib/database.types';

export interface LigneReceipt {
  produit: Produit;
  quantite: number;
  remise?: number;
}

export interface ReceiptData {
  ticketId: string; // Ref lisible (ex: TK-0807-A9DB)
  realVenteId?: string; // UUID réel Supabase
  boutiqueNom: string;
  devise: string;
  caissierNom: string;
  date: Date;
  modePaiement?: string;
  statutCredit?: 'non_applicable' | 'en_attente' | 'partiel' | 'paye';
  clientNom?: string | null;
  clientTelephone?: string | null;
  modeRemboursement?: string | null;
  dateRemboursement?: string | null;
  montantRecu?: number | null;
  monnaieRendue?: number | null;
  remiseGlobale?: number | null;
  items: LigneReceipt[];
  total: number;
}

/**
 * Génère une signature sécurisée anti-falsification pour le reçu basée sur l'UUID du ticket
 */
export function generateReceiptSecurityToken(venteId: string, total: number, date: Date): string {
  const timestamp = date.getTime();
  const rawSecret = `BTQSEC:v1:${venteId}:${total}:${timestamp}:SECRET_KEY_BOUTIQUE_2026`;
  
  let hash = 0;
  for (let i = 0; i < rawSecret.length; i++) {
    const char = rawSecret.charCodeAt(i);
    hash = (hash << 5) - hash + char;
    hash |= 0;
  }
  return `BTQSEC:v1:${venteId}:${Math.abs(hash).toString(36)}`;
}

/**
 * Génère le HTML d'un reçu de caisse sécurisé avec QR Code anti-falsification
 */
export function generateReceiptHTML(data: ReceiptData): string {
  const deviseFormatted = data.devise === 'XOF' ? 'FCFA' : data.devise;
  const dateStr = data.date.toLocaleDateString('fr-FR', {
    day: '2-digit', month: '2-digit', year: 'numeric',
    hour: '2-digit', minute: '2-digit'
  });

  // Sécurité anti-falsification basée sur l'ID réel Supabase
  const targetId = data.realVenteId ?? data.ticketId;
  const securityToken = generateReceiptSecurityToken(targetId, data.total, data.date);
  const qrCodeUrl = `https://api.qrserver.com/v1/create-qr-code/?size=160x160&data=${encodeURIComponent(securityToken)}`;

  const rowsHTML = data.items.map(item => {
    const brut = item.produit.prix * item.quantite;
    const totalLigne = Math.max(0, brut - (item.remise ?? 0));

    return `
      <tr>
        <td style="padding: 10px 0; border-bottom: 1px dashed #DDD;">
          <div style="font-weight: 700; font-size: 13px; color: #111;">${item.produit.nom}</div>
          ${item.remise && item.remise > 0 ? `<div style="font-size: 11px; color: #15803D;">Remise: -${formatMontant(item.remise, '')}</div>` : ''}
        </td>
        <td style="padding: 10px 0; text-align: center; border-bottom: 1px dashed #DDD; font-size: 12px; font-family: monospace;">
          ${formatMontant(item.produit.prix, '')}
        </td>
        <td style="padding: 10px 0; text-align: center; border-bottom: 1px dashed #DDD; font-weight: 700; font-size: 12px;">
          ${formatLigneVenteTicket(item.quantite, item.produit.unite, item.produit.contenance)}
        </td>
        <td style="padding: 10px 0; text-align: right; border-bottom: 1px dashed #DDD; font-weight: 700; font-size: 13px; font-family: monospace;">
          ${formatMontant(totalLigne, '')}
        </td>
      </tr>
    `;
  }).join('');

  return `
    <!DOCTYPE html>
    <html>
      <head>
        <meta charset="utf-8" />
        <title>Ticket de Caisse - ${data.boutiqueNom}</title>
        <style>
          body {
            font-family: 'Helvetica Neue', Helvetica, Arial, sans-serif;
            margin: 0;
            padding: 20px;
            color: #111;
            background: #FFF;
          }
          .receipt-box {
            max-width: 380px;
            margin: auto;
            border: 1px solid #EEE;
            padding: 20px;
            border-radius: 12px;
            box-shadow: 0 4px 12px rgba(0,0,0,0.05);
          }
          .header {
            text-align: center;
            border-bottom: 2px solid #111;
            padding-bottom: 14px;
            margin-bottom: 16px;
          }
          .store-name {
            font-size: 22px;
            font-weight: 800;
            text-transform: uppercase;
            letter-spacing: 1px;
            margin-bottom: 4px;
          }
          .ticket-subtitle {
            font-size: 12px;
            color: #666;
            text-transform: uppercase;
            letter-spacing: 1px;
          }
          .meta-info {
            font-size: 11px;
            color: #444;
            margin-top: 10px;
            line-height: 1.5;
            font-family: monospace;
          }
          table {
            width: 100%;
            border-collapse: collapse;
            margin: 16px 0;
          }
          th {
            font-size: 10px;
            font-weight: 700;
            text-transform: uppercase;
            color: #666;
            border-bottom: 1px solid #111;
            padding-bottom: 6px;
            letter-spacing: 0.5px;
          }
          .total-section {
            border-top: 2px solid #111;
            padding-top: 12px;
            margin-top: 14px;
          }
          .total-row {
            display: flex;
            justify-content: space-between;
            align-items: center;
            font-size: 18px;
            font-weight: 800;
          }
          .total-amount {
            font-size: 22px;
            font-weight: 900;
            color: #111;
            font-family: monospace;
          }
          .security-section {
            text-align: center;
            margin-top: 20px;
            padding-top: 16px;
            border-top: 1px dashed #CCC;
          }
          .qr-code {
            width: 130px;
            height: 130px;
            margin: 8px auto;
            display: block;
          }
          .security-badge {
            font-size: 10px;
            font-weight: 700;
            color: #2F7D5C;
            text-transform: uppercase;
            letter-spacing: 0.8px;
          }
          .footer {
            text-align: center;
            margin-top: 12px;
            font-size: 11px;
            color: #666;
          }
          .footer-thanks {
            font-weight: 700;
            font-size: 12px;
            color: #111;
            margin-bottom: 4px;
          }
        </style>
      </head>
      <body>
        <div class="receipt-box">
          <div class="header">
            <div class="store-name">${data.boutiqueNom}</div>
            <div class="ticket-subtitle">TICKET DE CAISSE / REÇU DE VENTE</div>
            <div class="meta-info">
              <div><strong>N° Ticket :</strong> ${data.ticketId}</div>
              <div><strong>Date :</strong> ${dateStr}</div>
              <div><strong>Caissier :</strong> ${data.caissierNom}</div>
              <div><strong>Règlement :</strong> ${
                data.modePaiement === 'credit'
                  ? (data.statutCredit === 'paye' 
                      ? `Crédit Réglé (${data.modeRemboursement === 'momo' ? 'Mobile Money' : 'Espèces'})`
                      : 'Vente à Crédit (En attente)')
                  : (data.modePaiement === 'momo' ? 'Mobile Money (MoMo)' : 'Espèces')
              }</div>
            </div>
          </div>

          ${(data.modePaiement === 'credit' && data.statutCredit === 'en_attente') ? `
            <div style="background: #FFFBEB; border: 1.5px solid #F59E0B; padding: 12px; border-radius: 8px; margin-bottom: 14px; text-align: center;">
              <div style="font-weight: 800; font-size: 13px; color: #92400E; text-transform: uppercase;">
                VENTE À CRÉDIT (NON RÉGLÉE)
              </div>
              <div style="font-size: 11px; color: #78350F; margin-top: 4px;">
                <strong>Client :</strong> ${data.clientNom ?? 'Non renseigné'} ${data.clientTelephone ? `(${data.clientTelephone})` : ''}
              </div>
              <div style="font-size: 11px; color: #78350F; margin-top: 2px;">
                <strong>Montant de la dette :</strong> ${formatMontant(data.total, deviseFormatted)}
              </div>
            </div>
          ` : ''}

          <table>
            <thead>
              <tr>
                <th style="text-align: left;">ARTICLE</th>
                <th style="text-align: center;">P.U.</th>
                <th style="text-align: center;">QTÉ</th>
                <th style="text-align: right;">TOTAL</th>
              </tr>
            </thead>
            <tbody>
              ${rowsHTML}
            </tbody>
          </table>

          <div class="total-section">
            ${(() => {
              const totalRemisesLignes = data.items.reduce((acc, item) => acc + (item.remise ?? 0), 0);
              const remiseTicket = data.remiseGlobale ?? 0;
              const totalRemises = totalRemisesLignes + remiseTicket;
              const sousTotalBrut = data.total + totalRemises;

              if (totalRemises <= 0) return '';
              return `
                <div style="background-color: #F0FDF4; border: 1px solid #DCFCE7; border-radius: 6px; padding: 8px 10px; margin-bottom: 8px;">
                  <div style="display: flex; justify-content: space-between; font-size: 11px; color: #666; margin-bottom: 3px;">
                    <span>Sous-total brut :</span>
                    <span style="font-family: monospace;">${formatMontant(sousTotalBrut, deviseFormatted)}</span>
                  </div>
                  ${totalRemisesLignes > 0 ? `
                    <div style="display: flex; justify-content: space-between; font-size: 11px; color: #15803D; margin-bottom: 2px;">
                      <span>· Remises sur articles :</span>
                      <span style="font-family: monospace;">-${formatMontant(totalRemisesLignes, deviseFormatted)}</span>
                    </div>
                  ` : ''}
                  ${remiseTicket > 0 ? `
                    <div style="display: flex; justify-content: space-between; font-size: 11px; color: #15803D; margin-bottom: 2px;">
                      <span>· Remise globale ticket :</span>
                      <span style="font-family: monospace;">-${formatMontant(remiseTicket, deviseFormatted)}</span>
                    </div>
                  ` : ''}
                  <div style="border-top: 1px solid #86EFAC; margin: 4px 0;"></div>
                  <div style="display: flex; justify-content: space-between; font-size: 11px; color: #15803D; font-weight: 700;">
                    <span>Total remises accordées :</span>
                    <span style="font-family: monospace;">-${formatMontant(totalRemises, deviseFormatted)}</span>
                  </div>
                </div>
              `;
            })()}

            <div class="total-row">
              <span>TOTAL NET :</span>
              <span class="total-amount">${formatMontant(data.total, deviseFormatted)}</span>
            </div>

            ${(data.modePaiement === 'credit' && data.statutCredit === 'en_attente') ? `
              <div style="display: flex; justify-content: space-between; font-size: 12px; color: #D97706; margin-top: 8px; font-weight: 700;">
                <span>Statut du paiement :</span>
                <span style="font-family: monospace;">En attente (Crédit Client)</span>
              </div>
            ` : `
              ${(() => {
                const recu = (data.montantRecu && data.montantRecu > 0) ? data.montantRecu : data.total;
                const rendue = data.monnaieRendue ?? 0;
                const isMoMo = (data.modePaiement === 'momo') || (data.modePaiement === 'credit' && data.modeRemboursement === 'momo');

                return `
                  <div style="display: flex; justify-content: space-between; font-size: 12px; color: #444; margin-top: 8px;">
                    <span>Montant reçu :</span>
                    <span style="font-family: monospace;">${formatMontant(recu, deviseFormatted)}</span>
                  </div>
                  ${!isMoMo ? `
                    <div style="display: flex; justify-content: space-between; font-size: 12px; color: #047857; margin-top: 4px; font-weight: 700;">
                      <span>Monnaie rendue :</span>
                      <span style="font-family: monospace;">${formatMontant(rendue, deviseFormatted)}</span>
                    </div>
                  ` : ''}
                `;
              })()}
            `}
          </div>

          <!-- Section Sécurité Anti-Falsification & Authentification -->
          <div class="security-section">
            <div class="security-badge">REÇU SÉCURISÉ & AUTHENTIFIÉ</div>
            <img class="qr-code" src="${qrCodeUrl}" alt="QR Code d'Authentification" />
            <div style="font-size: 9px; color: #888; font-family: monospace;">Scanner ce QR code dans l'application pour vérifier l'authenticité</div>
          </div>

          <div class="footer">
            <div class="footer-thanks">Merci de votre confiance et à très bientôt !</div>
            <div>Gardez ce reçu comme preuve d'achat.</div>
          </div>
        </div>
      </body>
    </html>
  `;
}

/**
 * Imprime ou partage le Reçu de Vente au format PDF professionnel
 */
export async function printOrShareReceipt(data: ReceiptData) {
  try {
    const html = generateReceiptHTML(data);

    if (Platform.OS === 'web') {
      await Print.printAsync({ html });
    } else {
      const { uri } = await Print.printToFileAsync({ html });
      if (await Sharing.isAvailableAsync()) {
        await Sharing.shareAsync(uri, {
          mimeType: 'application/pdf',
          dialogTitle: `Reçu de Vente ${data.ticketId}`,
          UTI: 'com.adobe.pdf',
        });
      } else {
        await Print.printAsync({ uri });
      }
    }
  } catch (err) {
    console.log('Erreur impression reçu PDF', err);
  }
}
