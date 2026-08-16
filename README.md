# 🛍️ ShopGrid — SaaS Multi-Boutiques de Gestion Commerciale & Caisse

<div align="center">

![ShopGrid Banner](./assets/images/logo_at.png)

[![Expo](https://img.shields.io/badge/Expo-SDK%2054-000020?style=for-the-badge&logo=expo&logoColor=white)](https://expo.dev)
[![React Native](https://img.shields.io/badge/React%20Native-0.81.5-61DAFB?style=for-the-badge&logo=react&logoColor=black)](https://reactnative.dev)
[![Supabase](https://img.shields.io/badge/Supabase-Database%20%26%20Auth-3ECF8E?style=for-the-badge&logo=supabase&logoColor=white)](https://supabase.com)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.3-3178C6?style=for-the-badge&logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![License: Proprietary](https://img.shields.io/badge/License-Proprietary%20%2F%20Tous%20Droits%20R%C3%A9serv%C3%A9s-E11D48.svg?style=for-the-badge)](./LICENSE)

**Solution complète de Point de Vente (POS), Gestion de Stock, Comptabilité et Multi-Boutiques conçue pour les commerces physiques et de détail.**

[Fonctionnalités](#-fonctionnalités-clés) • [Architecture](#-architecture-technique) • [Installation](#-installation--démarrage) • [Configuration](#-variables-denvironnement) • [Migrations](#-base-de-données) • [Build](#-génération-de-lapk-android) • [Licence](#-licence)

</div>

---

## 🌟 Aperçu du Projet

**ShopGrid** est une application mobile et web tout-en-un permettant aux commerçants et propriétaires de gérer facilement une ou plusieurs boutiques en temps réel. Dotée d'un mode **Offline-First**, de tickets de caisse numériques sécurisés par **QR code anti-falsification**, d'une gestion poussée des dettes/crédits clients et d'exports comptables détaillés (**Excel multi-onglets & PDF**), elle s'adapte parfaitement aux exigences du terrain.

---

## ✨ Fonctionnalités Clés

### 🛒 1. Point de Vente & Caisse Rapide (POS)
- **Scanner de code-barres & codes internes** : Recherche et ajout instantané d'articles au panier.
- **Gestion Vente au Détail / Gros** : Prise en charge automatique des unités fractionnables (*mètre, yard, kg, sachet*) et des contenances en carton/sac.
- **Modes de Paiement Multiples** : Espèces, Mobile Money (Orange Money, MTN, Wave, Moov) et Ventes à Crédit.
- **Moteur de Remises & Monnaie** : Calcul automatique de la monnaie à rendre et application de remises par article ou sur le ticket global.
- **Tickets & Reçus Sécurisés** : Impression et partage PDF avec **QR Code cryptographique anti-falsification** et traçabilité du caissier.

### 📦 2. Gestion de Stock & Inventaire en Temps Réel
- **Suivi des seuils d'alerte** : Notifications instantanées en cas de stock faible ou de rupture.
- **Mouvements traçables** : Historique complet des entrées de stock, approvisionnements et ajustements d'inventaire.
- **Désactivation d'articles** : Possibilité de masquer des produits sans détruire l'historique comptable.

### 👥 3. Multi-Boutiques & Gestion des Rôles
- **Isolation étanche** des données entre boutiques via les politiques de sécurité Supabase RLS.
- **Hiérarchie à 4 rôles** :
  - 👑 **Administrateur** : Supervision globale de la plateforme SaaS.
  - 🏢 **Propriétaire** : Gestion de son parc de boutiques, membres, bilans et seuils d'alertes.
  - 👔 **Gérant** : Gestion des stocks, validation des dépenses et supervision des caissiers.
  - 💼 **Employé / Caissier** : Ventes au comptoir, encaissements et consultation du journal journalier.

### 💳 4. Crédits Clients, Dettes & Reliquats
- **Carnet de Crédit Client** : Suivi des ventes non réglées avec nom et numéro du client.
- **Règlements partiels ou totaux** : Enregistrement échelonné des remboursements avec recalcul automatique du solde restant.
- **Gestion de la monnaie due** : Suivi des reliquats de monnaie non récupérés par les clients.

### 💸 5. Dépenses & Sorties de Caisse
- Enregistrement des frais d'exploitation (*Loyer, Transport, Électricité, Sacs, Réapprovisionnement*).
- **Justificatifs & Preuves photos** : Capture et compression légère des reçus/factures pour un affichage instantané.

### 📊 6. Rapports Financiers & Exports Comptables
- **Tableau de bord dynamique** : Analyse du Chiffre d'Affaires, Bénéfices nets réels (déduits du prix d'achat), Panier moyen et Taux de marge.
- **Export Excel Professionnel (`.xlsx`)** : Bilan multi-onglets (*Synthèse, Ventes, Dépenses, Crédits, État du Stock*).
- **Export PDF Officiel** : Rapports imprimables prêts pour la comptabilité et les bilans fiscaux.

### 📡 7. Mode Hors-Ligne (Offline-First) & Synchronisation
- Encaissement garanti même sans connexion Internet.
- File d'attente locale (`AsyncStorage`) avec **auto-synchronisation intelligente** dès le retour du réseau et alerte de survente le cas échéant.

### 🔔 8. Notifications Push Intelligentes
- Alertes ciblées : Rupture de stock, survente hors-ligne, dépassement de seuil de dépense personnalisable et statut de compte.
- Liens profonds (*Deep Linking*) redirigeant directement vers la page concernée lors du clic.

---

## 🛠️ Architecture Technique

```
boutique-saas/
├── assets/images/              # Logos officiels ShopGrid, icônes & splash screen
├── lib/
│   ├── colors.ts               # Charte graphique & Design Tokens (Amber Gold & Slate Navy)
│   ├── config.ts               # Configuration globale de marque & dictionnaires d'unités
│   ├── database.types.ts       # Schéma TypeScript généré depuis Supabase
│   └── supabase.ts             # Client Supabase sécurisé (Auth & Storage)
├── src/
│   ├── app/
│   │   ├── (tabs)/             # Écrans principaux (Caisse, Stock, Bilan, Profil)
│   │   ├── auth/               # Connexion, Inscription, Onboarding
│   │   ├── admin/              # Espace Super-Admin (Gestion boutiques & propriétaires)
│   │   ├── produit/            # Création et fiche détail produit
│   │   ├── stock/              # Entrées et ajustements d'inventaire
│   │   ├── ticket/[id].tsx     # Consultation et impression de ticket
│   │   ├── depenses.tsx        # Journal et saisie des dépenses avec preuves
│   │   ├── reliquats.tsx       # Gestion des crédits & dettes clients
│   │   └── _layout.tsx         # Root Layout, ErrorBoundary & Providers
│   ├── components/             # Composants UI réutilisables (AppLogo, Scanner, Bannières)
│   ├── context/                # Contextes React (Auth, Realtime, Offline, Notifications)
│   └── lib/                    # Moteurs métier (SyncEngine, Excel, PDF, Notifications)
└── supabase/
    └── migrations/             # 18 migrations SQL versionnées avec RLS & RPC
```

---

## 🚀 Installation & Démarrage

### Prérequis
- [Node.js](https://nodejs.org/) (version 18 ou supérieure)
- [npm](https://www.npmjs.com/) ou [yarn](https://yarnpkg.com/)
- Compte [Supabase](https://supabase.com)
- Application mobile **Expo Go** (sur iOS / Android) ou un émulateur.

### 1. Cloner le projet
```bash
git clone https://github.com/AdnaneAD1/ShopGrid.git
cd ShopGrid
```

### 2. Installer les dépendances
```bash
npm install
```

### 3. Lancer le serveur de développement
```bash
# Pour tester sur votre réseau local (Wi-Fi)
npx expo start --lan

# Pour ouvrir directement sur le Web
npx expo start --web
```

---

## 🔑 Variables d'Environnement

Créez un fichier `.env` à la racine du projet :

```env
EXPO_PUBLIC_SUPABASE_URL=https://votre-projet.supabase.co
EXPO_PUBLIC_SUPABASE_ANON_KEY=votre-cle-anon-publique-supabase
```

> [!NOTE]
> La clé `EXPO_PUBLIC_SUPABASE_ANON_KEY` est une clé publique sécurisée par les politiques RLS de Supabase. Le fichier `.env` est exclu du contrôle de version via `.gitignore`.

---

## 🗄️ Base de Données & Migrations Supabase

Toutes les migrations SQL sont ordonnées dans le dossier `supabase/migrations/` :

1. **`001_schema_initial.sql`** : Tables `boutiques`, `profils`, `produits`, `ventes`, `lignes_vente`, `mouvements_stock`.
2. **`002_security_fixes.sql` à `016_rls_role_based_policies.sql`** : Politiques de sécurité RLS par boutique et par rôle.
3. **`017_add_preuve_url_to_depenses.sql`** : Stockage des reçus de dépenses.
4. **`018_add_role_management_rpc.sql`** : Fonctions RPC pour la gestion des rôles d'employés et la suspension de boutiques.

Appliquez les scripts SQL dans l'éditeur SQL de votre tableau de bord Supabase ou via la CLI Supabase :
```bash
npx supabase db push
```

---

## 📱 Génération de l'APK Android (Production)

Le projet est configuré pour être compilé facilement via **Expo Application Services (EAS)** :

```bash
# 1. Installer la CLI EAS
npm install -g eas-cli

# 2. Se connecter à votre compte Expo
eas login

# 3. Lancer la compilation de l'APK autonome
eas build --platform android --profile preview
```

---

## 📄 License & Intellectual Property

This project is protected under a **Proprietary Commercial License (All Rights Reserved)**. See the [LICENSE](./LICENSE) file for the full legal terms. Unauthorized copying, distribution, modification, commercial SaaS hosting, or sublicensing is strictly prohibited.

---

<div align="center">
  <sub>Développé avec passion pour simplifier le quotidien des commerçants.</sub>
</div>
