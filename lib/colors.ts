// ============================================================
// DESIGN TOKENS — Modern Premium Merchant SaaS
// ============================================================

export const Colors = {
  // Surfaces & Backgrounds
  paper: '#F8FAFC',                  // Soft Slate Gray canvas
  surface: '#FFFFFF',                // Pure crisp white card background
  surfaceContainerLowest: '#FFFFFF',
  surfaceContainerLow: '#F1F5F9',
  surfaceContainer: '#E2E8F0',
  surfaceContainerHigh: '#CBD5E1',
  surfaceContainerHighest: '#94A3B8',

  // Texte & Encre
  ink: '#0F172A',                    // Deep Slate Navy
  inkSoft: '#334155',                // Muted Navy
  onSurface: '#0F172A',
  onSurfaceVariant: '#475569',
  muted: '#64748B',                  // Slate muted text

  // Bordures & Lignes
  line: '#E2E8F0',
  outline: '#CBD5E1',
  outlineVariant: '#E2E8F0',

  // Actions & Marque (Or / Amber Luxueux)
  marigold: '#F59E0B',               // Rich Amber Gold
  marigoldLight: '#FBBF24',
  marigoldSoft: '#FEF3C7',           // Gold tint background

  // Statuts & Badges
  marketGreen: '#10B981',            // Emerald Green (Bénéfices / En Stock)
  marketGreenSoft: '#D1FAE5',
  secondaryContainer: '#D1FAE5',

  alert: '#EF4444',                  // Bright Crimson Alert (Rupture / Annulé)
  alertSoft: '#FEE2E2',
  errorContainer: '#FEE2E2',

  info: '#3B82F6',                   // Royal Blue Info
  infoSoft: '#DBEAFE',

  // Primary (Dark Slate Navy)
  primary: '#0F172A',
  primaryContainer: '#1E293B',
  onPrimary: '#FFFFFF',
} as const;

export const Spacing = {
  unit: 4,
  itemGap: 8,
  stackSm: 12,
  stackMd: 20,
  gutter: 20,
  marginPage: 24,
  stackLg: 40,
} as const;

export const Radius = {
  sm: 6,
  md: 10,
  lg: 16,
  xl: 24,
  full: 9999,
} as const;

// Obtention d'un symbole compact pour la monnaie (ex: FCFA -> F, EUR -> €, USD -> $)
export function getDeviseSymbol(devise = 'FCFA'): string {
  const d = (devise || '').trim().toUpperCase();
  if (d === 'FCFA' || d === 'XOF' || d === 'XAF' || d === 'CFA') return 'F';
  if (d === 'EUR' || d === '€') return '€';
  if (d === 'USD' || d === '$') return '$';
  if (d === 'GBP' || d === '£') return '£';
  if (d === 'GNF') return 'FG';
  if (d === 'CDF') return 'FC';
  if (d === 'MAD') return 'DH';
  return d.length > 3 ? d.slice(0, 2) : d;
}

// Formatage monétaire FCFA
export function formatMontant(valeur: number, devise = 'FCFA'): string {
  const formattedDevise = devise === 'XOF' ? 'FCFA' : devise;
  return (
    valeur
      .toLocaleString('fr-FR', { minimumFractionDigits: 0 })
      .replace(/\s/g, '\u202F') +
    '\u00A0' +
    formattedDevise
  );
}

// Formatage explicite du ticket : TICKET-AAAAMMJJ-HHMM-CODE (ex: TICKET-20260807-1435-A8F2)
export function formatTicketRef(id: string, dateIso: string): string {
  const d = new Date(dateIso || Date.now());
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  const hours = String(d.getHours()).padStart(2, '0');
  const minutes = String(d.getMinutes()).padStart(2, '0');
  const shortCode = id.slice(-4).toUpperCase();

  return `TICKET-${year}${month}${day}-${hours}${minutes}-${shortCode}`;
}
