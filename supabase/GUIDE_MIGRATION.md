# Guide — Migrations, Inscription & Gestion des Employés

## 1. Exécuter les Migrations dans Supabase

1. Connectez-vous sur [Supabase Dashboard](https://supabase.com/dashboard).
2. Sélectionnez le projet `wtgfdmzwygadokgrhrkt`.
3. Dans le menu gauche → **SQL Editor** → **New Query**.
4. **Migration 1 (Schéma initial)** : Copiez-collez le contenu de [`supabase/migrations/001_schema_initial.sql`](file:///c:/Users/sidia/OneDrive/Documents/App/boutique-saas/supabase/migrations/001_schema_initial.sql) et cliquez **Run** (▶).
5. **Migration 2 (Sécurité, Invitations & Multi-Boutiques)** : Copiez-collez le contenu de [`supabase/migrations/002_security_fixes.sql`](file:///c:/Users/sidia/OneDrive/Documents/App/boutique-saas/supabase/migrations/002_security_fixes.sql) et cliquez **Run** (▶).

---

## 2. Inscription & Sécurité Stricte (Aucun inconnu ne peut s'inscrire)

### 🔒 Verrouillage de sécurité
- Si un utilisateur essaie de saisir un email **non invité par l'admin**, l'application bloque immédiatement la connexion avec le message :
  > *"Accès non trouvé : Aucune invitation trouvée pour cet email. Veuillez contacter votre administrateur."*
- **Exception unique (Bootstrapping)** : Lors de tout premier lancement de l'application quand la base est vide (0 utilisateur), l'app autorise la création du tout premier compte afin que vous puissiez créer votre compte Admin !

### 👑 Comment devenir Super Admin ? (En 2 minutes)
1. Lancez l'application et saisissez votre email sur l'écran d'accueil.
2. Définissez votre nom et mot de passe lors de la première connexion.
3. Sur Supabase Dashboard → **Authentication** → **Users** → Copiez votre UUID.
4. Dans le SQL Editor, exécutez :
   ```sql
   UPDATE profils SET role = 'admin', boutique_id = NULL WHERE id = 'VOTRE-UUID-ICI';
   ```
5. Relancez l'app : l'onglet **Admin** (🛡️) apparaît dans la barre de navigation.

---

## 3. Ajout et Connexion d'un Employé / Gérant

### Étape 1 : Le Propriétaire invite l'employé dans l'App
1. Le Propriétaire va dans son **Profil / Paramètres**.
2. Il clique sur **"Inviter un Gérant ou Caissier"**.
3. Il choisit le rôle :
   - 👔 **Gérant** : Gestion complète du stock et des ventes de cette boutique.
   - 💳 **Employé (Caissier)** : Encaissement et consultation du catalogue uniquement.
4. Il saisit l'**email de l'employé** (ex: `aicha@boutique.com`) et appuie sur **Autoriser cet email**.

### Étape 2 : L'Employé se connecte sur son téléphone
1. L'employé télécharge et ouvre l'application sur son téléphone/tablette.
2. Sur l'écran d'accueil, il tape son email `aicha@boutique.com` et appuie sur **Continuer**.
3. **L'app détecte son invitation** et l'emmène directement sur l'écran **Première Connexion** :
   - L'employé saisit son nom (ex: *Aïcha Diallo*).
   - Il crée son propre **mot de passe**.
4. Il accède directement à la boutique de son employeur. Il ne voit et n'opère **QUE sur sa boutique assignée**.

---

## 4. Tickets de Caisse Explicites & Traçabilité Caissier

- **Ticket N° Explicite** : `TICKET N° #0042` (Référence claire et professionnelle).
- **Date & Heure** : Affichage complet ex: `📅 Le 07 août 2026 à 🕒 14:35`.
- **Traçabilité Vendeur** : Chaque ticket indique :
  - `Enregistré par : Aïcha Diallo (CAISSIER)` ou `Mamadou (GÉRANT)`.
- **Historique** : Dans la liste des ventes, chaque ligne précise le nom du caissier qui a réalisé l'encaissement.

---

## 5. Lancer l'Application Mobile

```bash
cd c:\Users\sidia\OneDrive\Documents\App\boutique-saas
npx expo start
```
