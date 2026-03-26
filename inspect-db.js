import sqlite3 from "sqlite3";
import { open } from "sqlite";

const DB_PATH = "F:/OTC/data/otc.db";   // ← YOUR REAL DB PATH

async function inspect() {
  const db = await open({
    filename: DB_PATH,
    driver: sqlite3.Database,
  });

  console.log("Using DB:", DB_PATH);

  const tables = await db.all(
    `SELECT name FROM sqlite_master WHERE type='table';`
  );

  console.log("\n=== TABLES ===");
  console.log(tables);

  console.log("\n=== SAMPLE COLUMNS FROM EACH TABLE ===");

  for (const t of tables) {
    const cols = await db.all(`PRAGMA table_info(${t.name});`);
    console.log(`\nTable: ${t.name}`);
    console.log(cols);
  }

  await db.close();
}

inspect();