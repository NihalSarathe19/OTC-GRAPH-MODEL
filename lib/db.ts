// lib/db.ts
import path from "path";
import sqlite3 from "sqlite3";
import { open, type Database } from "sqlite";

// Path to your SQLite file: data/otc.db
const DB_PATH = path.join(process.cwd(), "data", "otc.db");

// Export a typed alias for the DB instance used across the app
export type DB = Database<sqlite3.Database, sqlite3.Statement>;

// Keep a single shared connection (per server process)
let dbPromise: Promise<DB> | null = null;

/**
 * getDB
 * Opens (or returns an already-open) SQLite database connection.
 * Uses `sqlite` for promise-based APIs and `sqlite3` as the driver.
 */
export function getDB(): Promise<DB> {
  if (!dbPromise) {
    dbPromise = open({
      filename: DB_PATH,
      driver: sqlite3.Database,
    }).catch((err) => {
      console.error("Failed to open SQLite database:", err);
      // Re-throw so callers can handle / show an appropriate error
      throw new Error("Could not connect to local SQLite database (data/otc.db)");
    });
  }

  return dbPromise;
}

/**
 * Example typed helper for querying multiple rows.
 * You can import this pattern elsewhere as needed.
 */
export async function queryAll<T = unknown>(
  sql: string,
  params: any[] = []
): Promise<T[]> {
  const db = await getDB();
  return db.all<T[]>(sql, params);
}

/**
 * Example typed helper for querying a single row.
 */
export async function queryOne<T = unknown>(
  sql: string,
  params: any[] = []
): Promise<T | undefined> {
  const db = await getDB();
  return db.get<T>(sql, params);
}
