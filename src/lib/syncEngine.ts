import { supabase } from '@/lib/supabase';
import { triggerNotification } from './notifications';
import {
  getOfflineSalesQueue,
  removeOfflineSale,
  getOfflineExpensesQueue,
  removeOfflineExpense,
  OfflineSale,
  OfflineExpense,
} from './dbOffline';

export interface SyncResult {
  salesSynced: number;
  expensesSynced: number;
  errors: string[];
}

export async function syncOfflineData(): Promise<SyncResult> {
  const result: SyncResult = {
    salesSynced: 0,
    expensesSynced: 0,
    errors: [],
  };

  // 1. Synchroniser les Ventes Hors-Ligne
  const salesQueue = await getOfflineSalesQueue();
  for (const sale of salesQueue) {
    try {
      // 1a. Insérer la vente
      const { data: vData, error: vErr } = await supabase
        .from('ventes')
        .insert({
          boutique_id: sale.boutique_id,
          vendeur_id: sale.vendeur_id,
          total: sale.total,
          mode_paiement: sale.mode_paiement,
          client_nom: sale.client_nom || null,
          client_telephone: sale.client_telephone || null,
          created_at: sale.created_at,
        })
        .select('id')
        .single();

      if (vErr) {
        console.warn('Erreur synchro vente:', vErr.message);
        result.errors.push(`Vente ${sale.id}: ${vErr.message}`);
        continue;
      }

      const newVenteId = vData.id;

      // 1b. Insérer les lignes de vente
      if (sale.items && sale.items.length > 0) {
        const lignes = sale.items.map(item => ({
          vente_id: newVenteId,
          produit_id: item.produit_id,
          quantite: item.quantite,
          prix_unitaire: item.prix_unitaire,
          prix_achat_unitaire: item.prix_achat_unitaire ?? 0,
        }));

        await supabase.from('lignes_vente').insert(lignes);

        // 1c. Mettre à jour les stocks dans Supabase (Stratégie 1 : Encaissement Garanti)
        for (const item of sale.items) {
          const { data: currentProd } = await supabase
            .from('produits')
            .select('stock, nom, seuil_alerte')
            .eq('id', item.produit_id)
            .single();

          if (currentProd) {
            const newStock = currentProd.stock - item.quantite;
            await supabase
              .from('produits')
              .update({ stock: newStock })
              .eq('id', item.produit_id);

            // Notification Survente Hors-Ligne (Stratégie 1)
            if (newStock < 0) {
              triggerNotification({
                title: '⚠️ Survente Hors-Ligne Détectée',
                body: `Une vente hors-ligne sur "${currentProd.nom}" a créé un décalage de stock (${newStock} unités).`,
                targetScreen: '/journal',
                boutiqueId: sale.boutique_id,
              });
            } else if (currentProd.seuil_alerte && newStock <= currentProd.seuil_alerte) {
              // Notification Rupture de Stock
              triggerNotification({
                title: '🔴 Alerte Rupture de Stock',
                body: `Le produit "${currentProd.nom}" est en stock critique (${newStock} restant).`,
                targetScreen: '/(tabs)/stock',
                boutiqueId: sale.boutique_id,
              });
            }
          }
        }
      }

      // Vente synchronisée avec succès -> retirer de la file
      await removeOfflineSale(sale.id);
      result.salesSynced += 1;
    } catch (err: any) {
      console.warn('Erreur inattendue lors de la synchro vente:', err);
      result.errors.push(`Vente ${sale.id}: ${err.message || 'Erreur inattendue'}`);
    }
  }

  // 2. Synchroniser les Dépenses Hors-Ligne
  const expensesQueue = await getOfflineExpensesQueue();
  for (const exp of expensesQueue) {
    try {
      const { error: expErr } = await supabase
        .from('depenses')
        .insert({
          boutique_id: exp.boutique_id,
          enregistre_par: exp.enregistre_par,
          montant: exp.montant,
          mode_paiement: exp.mode_paiement,
          categorie: exp.categorie,
          description: exp.description,
          created_at: exp.created_at,
        });

      if (expErr) {
        result.errors.push(`Dépense ${exp.id}: ${expErr.message}`);
        continue;
      }

      // Dépense synchronisée avec succès -> retirer de la file
      await removeOfflineExpense(exp.id);
      result.expensesSynced += 1;
    } catch (err: any) {
      result.errors.push(`Dépense ${exp.id}: ${err.message || 'Erreur inattendue'}`);
    }
  }

  return result;
}
