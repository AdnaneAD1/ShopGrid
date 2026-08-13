import { supabase } from './supabase';
import {
  upsertProduitLocal, getPendingOutbox,
  markOutboxSynced, markOutboxError,
} from './db-local';
import type { Produit } from './database.types';

// ── Synchronisation Online → Local (pull) ────────────────────
export async function syncProduitsToLocal(boutiqueId: string): Promise<void> {
  const { data, error } = await supabase
    .from('produits')
    .select('*')
    .eq('boutique_id', boutiqueId);

  if (error || !data) return;

  for (const produit of data) {
    await upsertProduitLocal(produit as Produit);
  }
}

// ── Synchronisation Local → Online (outbox replay) ───────────
export async function replayOutbox(): Promise<{ success: number; errors: number }> {
  const pending = await getPendingOutbox();
  let success = 0;
  let errors = 0;

  for (const item of pending) {
    try {
      const payload = JSON.parse(item.payload);
      let error: any = null;

      switch (item.type) {
        case 'INSERT':
          ({ error } = await (supabase.from(item.table_name as any) as any).insert(payload));
          break;
        case 'UPDATE':
          ({ error } = await (supabase.from(item.table_name as any) as any).update(payload.data).eq('id', payload.id));
          break;
        case 'DELETE':
          ({ error } = await (supabase.from(item.table_name as any) as any).delete().eq('id', payload.id));
          break;
      }

      if (error) {
        await markOutboxError(item.id, error.message);
        errors++;
      } else {
        await markOutboxSynced(item.id);
        success++;
      }
    } catch (e: any) {
      await markOutboxError(item.id, e.message ?? 'Unknown error');
      errors++;
    }
  }

  return { success, errors };
}

// ── Synchronisation complète ──────────────────────────────────
export async function syncAll(boutiqueId: string): Promise<void> {
  // 1. Rejouer les mutations en attente
  await replayOutbox();
  // 2. Récupérer les données fraîches
  await syncProduitsToLocal(boutiqueId);
}
