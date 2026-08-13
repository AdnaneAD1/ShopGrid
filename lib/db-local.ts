import * as SQLite from 'expo-sqlite';
import type { Produit, Vente, LigneVente } from './database.types';

let db: SQLite.SQLiteDatabase | null = null;

export async function getDb(): Promise<SQLite.SQLiteDatabase> {
  if (!db) {
    db = await SQLite.openDatabaseAsync('boutique_local.db');
    await initSchema(db);
  }
  return db;
}

async function initSchema(db: SQLite.SQLiteDatabase) {
  await db.execAsync(`
    CREATE TABLE IF NOT EXISTS produits_local (
      id TEXT PRIMARY KEY,
      boutique_id TEXT NOT NULL,
      nom TEXT NOT NULL,
      code_barre TEXT,
      code_interne TEXT,
      prix REAL NOT NULL,
      prix_carton REAL,
      categorie TEXT,
      unite TEXT NOT NULL DEFAULT 'piece',
      contenance REAL,
      vendu_au_detail INTEGER DEFAULT 1,
      stock REAL NOT NULL DEFAULT 0,
      seuil_alerte REAL NOT NULL DEFAULT 5,
      created_at TEXT,
      updated_at TEXT DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS ventes_local (
      id TEXT PRIMARY KEY,
      boutique_id TEXT NOT NULL,
      vendeur_id TEXT,
      total REAL NOT NULL,
      mode_paiement TEXT NOT NULL DEFAULT 'especes',
      montant_recu REAL,
      monnaie_rendue REAL,
      remise REAL DEFAULT 0,
      annulee INTEGER NOT NULL DEFAULT 0,
      created_at TEXT,
      synced INTEGER NOT NULL DEFAULT 1
    );

    CREATE TABLE IF NOT EXISTS lignes_vente_local (
      id TEXT PRIMARY KEY,
      vente_id TEXT NOT NULL,
      produit_id TEXT NOT NULL,
      quantite REAL NOT NULL,
      prix_unitaire REAL NOT NULL,
      remise REAL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS depenses_local (
      id TEXT PRIMARY KEY,
      boutique_id TEXT NOT NULL,
      montant REAL NOT NULL,
      categorie TEXT NOT NULL DEFAULT 'Autre',
      description TEXT,
      mode_paiement TEXT NOT NULL DEFAULT 'especes',
      enregistre_par TEXT,
      created_at TEXT
    );

    CREATE TABLE IF NOT EXISTS reliquats_clients_local (
      id TEXT PRIMARY KEY,
      boutique_id TEXT NOT NULL,
      client_nom TEXT NOT NULL,
      client_telephone TEXT,
      type TEXT NOT NULL DEFAULT 'monnaie_due',
      montant_initial REAL NOT NULL,
      montant_restant REAL NOT NULL,
      statut TEXT NOT NULL DEFAULT 'en_attente',
      vente_id TEXT,
      enregistre_par TEXT,
      created_at TEXT,
      updated_at TEXT
    );

    CREATE TABLE IF NOT EXISTS paiements_reliquats_local (
      id TEXT PRIMARY KEY,
      reliquat_id TEXT NOT NULL,
      montant REAL NOT NULL,
      mode_paiement TEXT NOT NULL DEFAULT 'especes',
      note TEXT,
      effectue_par TEXT,
      created_at TEXT
    );

    CREATE TABLE IF NOT EXISTS outbox (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      type TEXT NOT NULL,
      table_name TEXT NOT NULL,
      payload TEXT NOT NULL,
      created_at TEXT DEFAULT (datetime('now')),
      synced INTEGER NOT NULL DEFAULT 0,
      error TEXT
    );

    CREATE INDEX IF NOT EXISTS idx_outbox_synced ON outbox(synced);
    CREATE INDEX IF NOT EXISTS idx_produits_boutique ON produits_local(boutique_id);
  `);
}

// ── Produits ──────────────────────────────────────────────────
export async function upsertProduitLocal(produit: Produit): Promise<void> {
  const d = await getDb();
  await d.runAsync(
    `INSERT OR REPLACE INTO produits_local (id, boutique_id, nom, code_barre, code_interne, prix, categorie, unite, stock, seuil_alerte, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [produit.id, produit.boutique_id, produit.nom, produit.code_barre ?? null, produit.code_interne ?? null,
     produit.prix, produit.categorie ?? null, produit.unite, produit.stock, produit.seuil_alerte, produit.created_at]
  );
}

export async function getProduitsByBoutique(boutiqueId: string): Promise<Produit[]> {
  const d = await getDb();
  return d.getAllAsync<Produit>('SELECT * FROM produits_local WHERE boutique_id = ? ORDER BY nom', [boutiqueId]);
}

export async function searchProduitsLocal(boutiqueId: string, query: string): Promise<Produit[]> {
  const d = await getDb();
  const q = `%${query}%`;
  return d.getAllAsync<Produit>(
    'SELECT * FROM produits_local WHERE boutique_id = ? AND (nom LIKE ? OR code_barre = ? OR code_interne LIKE ?) LIMIT 10',
    [boutiqueId, q, query, q]
  );
}

export async function getProduitByCodeBarre(boutiqueId: string, code: string): Promise<Produit | null> {
  const d = await getDb();
  return d.getFirstAsync<Produit>('SELECT * FROM produits_local WHERE boutique_id = ? AND code_barre = ?', [boutiqueId, code]);
}

// ── Outbox ────────────────────────────────────────────────────
export async function addToOutbox(type: string, tableName: string, payload: object): Promise<void> {
  const d = await getDb();
  await d.runAsync(
    'INSERT INTO outbox (type, table_name, payload) VALUES (?, ?, ?)',
    [type, tableName, JSON.stringify(payload)]
  );
}

export async function getPendingOutbox(): Promise<Array<{ id: number; type: string; table_name: string; payload: string }>> {
  const d = await getDb();
  return d.getAllAsync('SELECT * FROM outbox WHERE synced = 0 ORDER BY id ASC');
}

export async function markOutboxSynced(id: number): Promise<void> {
  const d = await getDb();
  await d.runAsync('UPDATE outbox SET synced = 1 WHERE id = ?', [id]);
}

export async function markOutboxError(id: number, error: string): Promise<void> {
  const d = await getDb();
  await d.runAsync('UPDATE outbox SET error = ? WHERE id = ?', [error, id]);
}
