import AsyncStorage from '@react-native-async-storage/async-storage';
import type { Produit } from '@/lib/database.types';

const KEY_CACHED_PRODUCTS = '@boutique_saas_cached_products';
const KEY_OFFLINE_SALES = '@boutique_saas_offline_sales';
const KEY_OFFLINE_EXPENSES = '@boutique_saas_offline_expenses';

export interface OfflineSaleItem {
  produit_id: string;
  nom: string;
  quantite: number;
  prix_unitaire: number;
  prix_achat_unitaire?: number;
}

export interface OfflineSale {
  id: string;
  boutique_id: string;
  vendeur_id: string;
  total: number;
  mode_paiement: 'especes' | 'momo' | 'credit';
  client_nom?: string;
  client_telephone?: string;
  items: OfflineSaleItem[];
  created_at: string;
}

export interface OfflineExpense {
  id: string;
  boutique_id: string;
  enregistre_par: string;
  montant: number;
  mode_paiement: 'especes' | 'momo';
  categorie: string;
  description: string;
  created_at: string;
}

// ── Cache des produits ──────────────────────────────────────────────
export async function cacheProducts(boutiqueId: string, products: Produit[]): Promise<void> {
  try {
    await AsyncStorage.setItem(`${KEY_CACHED_PRODUCTS}_${boutiqueId}`, JSON.stringify(products));
  } catch (err) {
    console.warn('Erreur mise en cache produits:', err);
  }
}

export async function getCachedProducts(boutiqueId: string): Promise<Produit[]> {
  try {
    const raw = await AsyncStorage.getItem(`${KEY_CACHED_PRODUCTS}_${boutiqueId}`);
    return raw ? JSON.parse(raw) : [];
  } catch (err) {
    console.warn('Erreur lecture cache produits:', err);
    return [];
  }
}

// Déduire localement le stock d'un produit en mode hors-ligne
export async function updateLocalProductStock(boutiqueId: string, produitId: string, deltaQty: number): Promise<void> {
  try {
    const products = await getCachedProducts(boutiqueId);
    const updated = products.map(p => {
      if (p.id === produitId) {
        return { ...p, stock: Math.max(0, p.stock - deltaQty) };
      }
      return p;
    });
    await cacheProducts(boutiqueId, updated);
  } catch (err) {
    console.warn('Erreur mise a jour stock local:', err);
  }
}

// ── File d'attente des ventes ───────────────────────────────────────
export async function enqueueOfflineSale(sale: OfflineSale): Promise<void> {
  try {
    const queue = await getOfflineSalesQueue();
    queue.push(sale);
    await AsyncStorage.setItem(KEY_OFFLINE_SALES, JSON.stringify(queue));
    
    // Mettre à jour le stock local pour chaque article vendu
    for (const item of sale.items) {
      await updateLocalProductStock(sale.boutique_id, item.produit_id, item.quantite);
    }
  } catch (err) {
    console.warn('Erreur enregistrement vente hors-ligne:', err);
  }
}

export async function getOfflineSalesQueue(): Promise<OfflineSale[]> {
  try {
    const raw = await AsyncStorage.getItem(KEY_OFFLINE_SALES);
    return raw ? JSON.parse(raw) : [];
  } catch (err) {
    console.warn('Erreur lecture file d\'attente ventes:', err);
    return [];
  }
}

export async function removeOfflineSale(saleId: string): Promise<void> {
  try {
    const queue = await getOfflineSalesQueue();
    const filtered = queue.filter(s => s.id !== saleId);
    await AsyncStorage.setItem(KEY_OFFLINE_SALES, JSON.stringify(filtered));
  } catch (err) {
    console.warn('Erreur suppression vente hors-ligne:', err);
  }
}

export async function clearOfflineSalesQueue(): Promise<void> {
  try {
    await AsyncStorage.removeItem(KEY_OFFLINE_SALES);
  } catch (err) {
    console.warn('Erreur vidage file ventes hors-ligne:', err);
  }
}

// ── File d'attente des dépenses ─────────────────────────────────────
export async function enqueueOfflineExpense(expense: OfflineExpense): Promise<void> {
  try {
    const queue = await getOfflineExpensesQueue();
    queue.push(expense);
    await AsyncStorage.setItem(KEY_OFFLINE_EXPENSES, JSON.stringify(queue));
  } catch (err) {
    console.warn('Erreur enregistrement depense hors-ligne:', err);
  }
}

export async function getOfflineExpensesQueue(): Promise<OfflineExpense[]> {
  try {
    const raw = await AsyncStorage.getItem(KEY_OFFLINE_EXPENSES);
    return raw ? JSON.parse(raw) : [];
  } catch (err) {
    console.warn('Erreur lecture file depenses hors-ligne:', err);
    return [];
  }
}

export async function removeOfflineExpense(expenseId: string): Promise<void> {
  try {
    const queue = await getOfflineExpensesQueue();
    const filtered = queue.filter(e => e.id !== expenseId);
    await AsyncStorage.setItem(KEY_OFFLINE_EXPENSES, JSON.stringify(filtered));
  } catch (err) {
    console.warn('Erreur suppression depense hors-ligne:', err);
  }
}

export async function clearOfflineExpensesQueue(): Promise<void> {
  try {
    await AsyncStorage.removeItem(KEY_OFFLINE_EXPENSES);
  } catch (err) {
    console.warn('Erreur vidage file depenses hors-ligne:', err);
  }
}
