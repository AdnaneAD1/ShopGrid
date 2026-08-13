// ============================================================
// CONFIGURATION GLOBALE — modifier ici pour changer le nom de l'app
// ============================================================

export const APP_NAME = 'ShopGrid'; // ← Nom officiel de l'application
export const APP_LOGO_IMAGE = require('@/assets/images/logo_sbg_at.png'); // Logo avec texte sans background
export const APP_LOGO_ICON_ONLY = require('@/assets/images/logo_sbg_st.png'); // Logo symbole seul sans background
export const APP_DEVISE = 'FCFA';
export const APP_DEVISE_CODE = 'XOF';

export const ROLES = {
  ADMIN: 'admin',
  PROPRIETAIRE: 'proprietaire',
  GERANT: 'gerant',
  EMPLOYE: 'employe',
} as const;

export const UNITES = [
  { label: 'Pièce', value: 'piece', fractionnable: false },
  { label: 'Sac', value: 'sac', fractionnable: false },
  { label: 'Yard', value: 'yd', fractionnable: true },
  { label: 'Mètre', value: 'm', fractionnable: true },
  { label: 'Bouteille', value: 'bouteille', fractionnable: false },
  { label: 'Sachet', value: 'sachet', fractionnable: false },
  { label: 'Boîte', value: 'boite', fractionnable: false },
  { label: 'Kg', value: 'kg', fractionnable: true },
  { label: 'Gramme', value: 'g', fractionnable: true },
  { label: 'Litre', value: 'litre', fractionnable: true },
  { label: 'Cl', value: 'cl', fractionnable: true },
] as const;

// Unités dont la quantité peut être décimale (ex: 0.5 pack, 1.5 mètres)
export const UNITES_FRACTIONNABLES = new Set(['kg', 'g', 'litre', 'cl', 'm', 'yd']);

// Unités qui représentent déjà la mesure exacte (le stock = le nombre exact de kg/litres/mètres), qui n'ont pas besoin de format
export const UNITES_SANS_FORMAT = new Set(['kg', 'g', 'litre', 'cl', 'm', 'yd']);

export function isUniteDecimale(unite: string): boolean {
  return UNITES_FRACTIONNABLES.has(unite);
}

export function needsFormatUnite(unite: string): boolean {
  return !UNITES_SANS_FORMAT.has((unite || '').toLowerCase());
}

export const MODES_PAIEMENT = [
  { label: 'Espèces', value: 'especes' },
  { label: 'Mobile Money', value: 'momo' },
  { label: 'Crédit Client', value: 'credit' },
] as const;

export const MOTIFS_AJUSTEMENT = [
  'Casse',
  'Vol',
  'Erreur de comptage',
  'Réapprovisionnement',
  'Autre',
] as const;

export const DEVISES = [
  { code: 'XOF', label: 'FCFA (Afrique Ouest)' },
  { code: 'XAF', label: 'FCFA (Afrique Centrale)' },
  { code: 'EUR', label: 'Euro (€)' },
  { code: 'USD', label: 'Dollar ($)' },
  { code: 'GNF', label: 'Franc Guinéen' },
] as const;

/**
 * Convertit une quantité numérique en sa représentation sous forme de fraction propre (ex: ½, ¼, ¾, 1 ½, 2 ¼)
 */
export function formatQuantiteFraction(qty: number): string {
  if (qty == null || isNaN(qty)) return '0';
  if (Number.isInteger(qty)) return `${qty}`;

  const entier = Math.floor(qty);
  const decimal = Math.round((qty - entier) * 1000) / 1000;

  let fraction = '';
  if (Math.abs(decimal - 0.25) < 0.03) fraction = '¼';
  else if (Math.abs(decimal - 0.5) < 0.03) fraction = '½';
  else if (Math.abs(decimal - 0.75) < 0.03) fraction = '¾';
  else if (Math.abs(decimal - 0.333) < 0.03) fraction = '⅓';
  else if (Math.abs(decimal - 0.666) < 0.03) fraction = '⅔';
  else fraction = `${Math.round(decimal * 100) / 100}`;

  if (entier === 0) return fraction;
  return `${entier} ${fraction}`;
}

/**
 * Formate la quantité avec son unité propre et l'accord au pluriel automatique (ex: 2 cartons, ½ pack (3 unités))
 */
export function formatQuantiteAvecUnite(qty: number, unite: string, contenance?: number | null): string {
  const qtyStr = formatQuantiteFraction(qty);
  const isPlural = qty > 1;

  const dictionary: Record<string, { singular: string; plural: string }> = {
    piece: { singular: 'pièce', plural: 'pièces' },
    sac: { singular: 'sac', plural: 'sacs' },
    pagne: { singular: 'pagne', plural: 'pagnes' },
    m: { singular: 'mètre', plural: 'mètres' },
    yd: { singular: 'yard', plural: 'yards' },
    kg: { singular: 'kg', plural: 'kg' },
    g: { singular: 'g', plural: 'g' },
    litre: { singular: 'L', plural: 'L' },
    cl: { singular: 'cl', plural: 'cl' },
    pack: { singular: 'pack', plural: 'packs' },
    carton: { singular: 'carton', plural: 'cartons' },
    sachet: { singular: 'sachet', plural: 'sachets' },
    bouteille: { singular: 'bouteille', plural: 'bouteilles' },
    boite: { singular: 'boîte', plural: 'boîtes' },
  };

  const key = (unite ?? 'piece').toLowerCase();
  const u = dictionary[key] || { singular: unite, plural: `${unite}s` };
  const labelUnite = isPlural ? u.plural : u.singular;

  if (contenance && contenance > 1 && qty % 1 !== 0) {
    const subUnits = Math.round(qty * contenance);
    return `${qtyStr} ${labelUnite} (${subUnits} unités)`;
  }

  return `${qtyStr} ${labelUnite}`;
}

/**
 * Affiche le stock sous forme combinée et compréhensible (ex: "93 bouteilles (soit 3 cartons + 21 bouteilles)")
 */
export function formatStockCombine(stockUnits: number, unite: string, contenance?: number | null): string {
  const stockFormatted = formatQuantiteAvecUnite(stockUnits, unite);
  if (!contenance || contenance <= 1 || stockUnits <= 0) {
    return stockFormatted;
  }

  const nbCartons = Math.floor(stockUnits / contenance);
  const resteUnits = Math.round((stockUnits % contenance) * 100) / 100;

  if (nbCartons === 0) return stockFormatted;
  if (resteUnits === 0) {
    const cartonLabel = nbCartons > 1 ? 'cartons' : 'carton';
    return `${stockFormatted} (soit ${nbCartons} ${cartonLabel})`;
  }

  const cartonLabel = nbCartons > 1 ? 'cartons' : 'carton';
  const resteFormatted = formatQuantiteAvecUnite(resteUnits, unite);
  return `${stockFormatted} (soit ${nbCartons} ${cartonLabel} + ${resteFormatted})`;
}

/**
 * Formate la ligne de vente sur le ticket de manière parfaitement explicite (ex: "2 cartons (48 bouteilles)")
 */
export function formatLigneVenteTicket(qty: number, unite: string, contenance?: number | null): string {
  if (contenance && contenance > 1 && qty >= contenance) {
    const nbCartons = Math.floor(qty / contenance);
    const reste = qty % contenance;
    const cartonLabel = nbCartons > 1 ? 'cartons' : 'carton';
    const u = (unite ?? 'pièce').toLowerCase();
    const labelUnite = qty > 1 ? (u === 'piece' ? 'pièces' : `${u}s`) : u;
    if (reste === 0) {
      return `${nbCartons} ${cartonLabel} (${qty} ${labelUnite})`;
    }
    const resteStr = formatQuantiteAvecUnite(reste, unite);
    return `${nbCartons} ${cartonLabel} + ${resteStr}`;
  }
  return formatQuantiteAvecUnite(qty, unite, contenance);
}

/**
 * Formate le nom d'un produit en y incluant son format s'il existe (ex: "FIFA (1,5 L)", "Riz Parfumé (25 kg)")
 */
export function formatNomProduit(nom: string, formatUnite?: string | null): string {
  if (!nom) return '';
  const cleanNom = nom.trim();
  if (!formatUnite || !formatUnite.trim()) return cleanNom;
  
  const cleanFormat = formatUnite.trim();
  if (cleanNom.toLowerCase().includes(cleanFormat.toLowerCase())) {
    return cleanNom;
  }
  return `${cleanNom} (${cleanFormat})`;
}
