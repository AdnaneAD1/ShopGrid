---
name: Modern Merchant
colors:
  surface: '#fbf9f4'
  surface-dim: '#dcdad5'
  surface-bright: '#fbf9f4'
  surface-container-lowest: '#ffffff'
  surface-container-low: '#f5f3ee'
  surface-container: '#f0eee9'
  surface-container-high: '#eae8e3'
  surface-container-highest: '#e4e2dd'
  on-surface: '#1b1c19'
  on-surface-variant: '#45464d'
  inverse-surface: '#30312e'
  inverse-on-surface: '#f2f1ec'
  outline: '#76767e'
  outline-variant: '#c6c6ce'
  surface-tint: '#535d7e'
  primary: '#010a27'
  on-primary: '#ffffff'
  primary-container: '#16213e'
  on-primary-container: '#7e89ab'
  inverse-primary: '#bbc5eb'
  secondary: '#186b4c'
  on-secondary: '#ffffff'
  secondary-container: '#a4f3cb'
  on-secondary-container: '#217151'
  tertiary: '#150a00'
  on-tertiary: '#ffffff'
  tertiary-container: '#321e00'
  on-tertiary-container: '#bb7d15'
  error: '#ba1a1a'
  on-error: '#ffffff'
  error-container: '#ffdad6'
  on-error-container: '#93000a'
  primary-fixed: '#dae1ff'
  primary-fixed-dim: '#bbc5eb'
  on-primary-fixed: '#0f1a37'
  on-primary-fixed-variant: '#3b4665'
  secondary-fixed: '#a4f3cb'
  secondary-fixed-dim: '#89d6b0'
  on-secondary-fixed: '#002114'
  on-secondary-fixed-variant: '#005237'
  tertiary-fixed: '#ffddb5'
  tertiary-fixed-dim: '#ffb956'
  on-tertiary-fixed: '#2a1800'
  on-tertiary-fixed-variant: '#643f00'
  background: '#fbf9f4'
  on-background: '#1b1c19'
  surface-variant: '#e4e2dd'
  ink: '#16213E'
  ink-soft: '#3A456B'
  marigold: '#E8A33D'
  market-green: '#2F7D5C'
  alert: '#C1443C'
  paper: '#F5F3EE'
  line: '#E3DFD3'
  muted: '#8A8676'
typography:
  headline-lg:
    fontFamily: Space Grotesk
    fontSize: 32px
    fontWeight: '700'
    lineHeight: 40px
    letterSpacing: -0.01em
  headline-md:
    fontFamily: Space Grotesk
    fontSize: 20px
    fontWeight: '700'
    lineHeight: 28px
  headline-sm:
    fontFamily: Space Grotesk
    fontSize: 16px
    fontWeight: '700'
    lineHeight: 24px
  body-lg:
    fontFamily: Inter
    fontSize: 15px
    fontWeight: '400'
    lineHeight: 22px
  body-md:
    fontFamily: Inter
    fontSize: 13px
    fontWeight: '600'
    lineHeight: 18px
  body-sm:
    fontFamily: Inter
    fontSize: 12px
    fontWeight: '400'
    lineHeight: 16px
  data-lg:
    fontFamily: IBM Plex Mono
    fontSize: 22px
    fontWeight: '600'
    lineHeight: 28px
  data-md:
    fontFamily: IBM Plex Mono
    fontSize: 14px
    fontWeight: '700'
    lineHeight: 20px
  data-sm:
    fontFamily: IBM Plex Mono
    fontSize: 11px
    fontWeight: '500'
    lineHeight: 14px
    letterSpacing: 0.04em
  label-caps:
    fontFamily: IBM Plex Mono
    fontSize: 12px
    fontWeight: '600'
    lineHeight: 16px
    letterSpacing: 0.08em
rounded:
  sm: 0.25rem
  DEFAULT: 0.5rem
  md: 0.75rem
  lg: 1rem
  xl: 1.5rem
  full: 9999px
spacing:
  unit: 4px
  gutter: 20px
  margin-page: 24px
  stack-lg: 40px
  stack-md: 20px
  stack-sm: 12px
  item-gap: 8px
---

## Brand & Style

The design system is built on the **"Digital Ledger"** narrative—a modernization of the traditional market register that balances professional authority with boutique accessibility. The visual language bridges the gap between the tactile world of physical retail and the efficiency of cloud-based SaaS.

### Design Movement: Corporate Modern x Tactile
This system utilizes a **Corporate Modern** foundation—emphasizing reliability, data density, and clear hierarchy—infused with **Tactile** elements to ground the digital experience. 
- **The Ledger Aesthetic:** Use of monospaced fonts for financial data and stock counts creates a "receipt" feel that implies precision.
- **Warm Utility:** A "Paper & Ink" approach replaces cold tech-blues with organic neutrals and deep charcoals, making the tool feel like a natural extension of a shopkeeper's counter.
- **Functional High-Contrast:** Designed for high-speed use in varying light conditions (bright storefronts or dim storage rooms), utilizing bold weights and sharp color boundaries.

The target audience is independent boutique owners who value speed, accuracy, and a tool that respects the heritage of their trade while providing modern superpowers like real-time inventory and multi-store oversight.

## Colors

The palette is strategically divided into **Environmental**, **Action**, and **Status** tiers to ensure clarity at a glance.

- **Primary (Ink):** Used for structural elements, typography, and "heavy" UI components like the navigation bar and primary administrative buttons. It provides the grounding authority of a printed record.
- **Secondary (Market Green):** Reserved exclusively for positive indicators—online status, profit margins, and successful payment confirmations.
- **Tertiary/Accent (Marigold):** The core interactive signal. It is used for Call-to-Actions (CTAs), FABs (Floating Action Buttons), and active navigation indicators. Its warmth contrasts against the deep Ink to draw immediate focus.
- **Neutral (Paper & Line):** The background mimics high-quality stationery. `--paper` is used for the app canvas, while `--line` provides the structural "ledger" grid via borders and dividers.
- **Alert (Warm Red):** A high-visibility but non-jarring red for low-stock warnings and error states, maintaining the organic tone of the palette.

## Typography

This system uses a **Tri-Typeface Strategy** to categorize information mentally for the user.

- **Structural (Space Grotesk):** Used for titles, page headers, and primary buttons. Its geometric nature gives the app a modern, tech-forward feel.
- **Content (Inter):** Used for body text, descriptions, and product names. It is chosen for its extreme legibility on small smartphone screens during busy retail shifts.
- **Data (IBM Plex Mono):** This is the "soul" of the system. Every price, stock count, ID number, and date must be set in Mono. This simulates the look of a printed receipt and ensures that columns of numbers align perfectly for quick scanning.

**Scaling Note:** For mobile devices, `headline-lg` should be reduced to 24px/32px height to ensure titles do not wrap awkwardly. All data-labels should remain uppercase to distinguish them from interactive body text.

## Layout & Spacing

The layout is **Mobile-First/Fluid**, conforming to a strict 4px/8px baseline grid to ensure vertical rhythm.

- **The Grid:** While the app fills the screen width, content is contained within a **20px horizontal safe area** (gutter). 
- **Sectioning:** Major functional blocks (like the Scanner area vs. the Cart list) are separated by a **40px stack**. Internal card elements use an **8px or 12px gap** to maintain high information density without feeling cluttered.
- **The Receipt Model:** Lists of items (Sales History, Cart) should use a vertical stack where each row is clearly defined by a 1px `--line` border. 
- **Adaptation:** On larger tablet screens, the layout should transition to a **fixed-width central container** (max 600px) to maintain the "handheld tool" ergonomics, rather than stretching data excessively wide.

## Elevation & Depth

This system utilizes **Tonal Layering** and **High-Contrast Outlines** rather than complex shadows to maintain a clean, "printed" aesthetic.

- **Surfaces:** The primary background is `--paper`. Secondary surfaces (cards, inputs) use `--card` (Pure White). Depth is primarily communicated through 1px solid borders using `--line`.
- **Dashed Boundaries:** For total sums or receipt-style breakdowns, use a **1px dashed border**. This reinforces the "tear-off" physical receipt metaphor.
- **The Glow Effect:** High-priority floating elements, such as the FAB or the active scanner line, are the only components permitted to use shadows. These should be **tinted shadows** (e.g., a Marigold-tinted shadow for a Marigold button) to create a subtle glow rather than a grey smudge.
- **Active States:** Depth is achieved through color inversion (e.g., a button moving from white background with navy border to a solid navy background) rather than physical lifting.

## Shapes

The shape language is **"Modern Soft"**—using generous radii to balance the "hard" monospaced data and deep ink colors.

- **Containers:** Standard cards and list items use a **14px - 16px radius** (`rounded-lg`). 
- **Primary Actions:** Buttons and the FAB utilize a **12px - 16px radius** to feel tactile and "squishy" under a thumb.
- **Interactive Pills:** Status badges (Online, Low Stock) and Filter chips are **fully rounded (pill-shaped)** to distinguish them from clickable navigation or data cards.
- **Device Metaphor:** In marketing or onboarding, the app container itself should feature a **36px radius**, mimicking the hardware of modern smartphones.

## Components

### Buttons
- **Primary:** Background `--marigold`, text `--ink`, font `Space Grotesk Bold`. High tactile feedback on press (slight scale down to 98%).
- **Secondary/Ghost:** Background `--card`, border 1px `--line`, text `--ink-soft`.

### Cards & Rows
- **KPI Cards:** White background, 1px `--line` border, 14px radius. Metric value in `data-lg`, label in `label-caps`.
- **Product Rows:** 1px `--line` bottom border. Use Emojis as visual anchors on the far left to add human warmth to the "ledger" look.

### Input Fields
- **Search/Text:** Background `--card`, 1px solid `--line` border. Placeholder text in `--muted`.
- **The Scanner Viewport:** A dedicated dark-mode component using `--ink`. Use 2px solid `--marigold` corner brackets to frame the scanning area.

### Status Badges
- Small, pill-shaped containers.
- **Success:** 12% opacity of `--market-green` background with solid `--market-green` text in `data-sm`.
- **Alert:** 12% opacity of `--alert` background with solid `--alert` text in `data-sm`.

### The "Digital Receipt"
- Used for Cart and History views. Features a dashed divider (`--line`) above the "Total" section. The total value is always the largest `data-lg` element on the screen.