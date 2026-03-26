import fs from "fs";
import path from "path";
import sqlite3 from "sqlite3";
import { open } from "sqlite";

const DB_PATH = path.join(process.cwd(), "data", "otc.db");
const RAW_DATA_DIR = path.join(process.cwd(), "data", "sap-o2c-data");

async function getDB() {
  return open({ filename: DB_PATH, driver: sqlite3.Database });
}

function normalizeTableName(name: string) {
  return name.replace(/-/g, "_");
}

async function seed() {
  const db = await getDB();

  const folders = fs.readdirSync(RAW_DATA_DIR);
  for (const folder of folders) {
    const folderPath = path.join(RAW_DATA_DIR, folder);
    if (!fs.statSync(folderPath).isDirectory()) continue;

    const files = fs.readdirSync(folderPath).filter(f => f.endsWith(".jsonl"));

    for (const file of files) {
      const filePath = path.join(folderPath, file);
      const tableName = normalizeTableName(path.parse(file).name);

      const lines = fs.readFileSync(filePath, "utf-8").split("\n").filter(Boolean);
      if (!lines.length) continue;

      const sample = JSON.parse(lines[0]);
      const columns = Object.keys(sample).map(c => `"${c}" TEXT`).join(", ");
      await db.exec(`CREATE TABLE IF NOT EXISTS "${tableName}" (${columns});`);

      // Prepare placeholders
      const keys = Object.keys(sample);
      const placeholders = keys.map(() => "?").join(",");

      // Insert all rows
      for (const line of lines) {
        const values = Object.values(JSON.parse(line));
        await db.run(
          `INSERT INTO "${tableName}" (${keys.map(k => `"${k}"`).join(",")}) VALUES (${placeholders})`,
          values
        );
      }

      console.log(`Seeded table ${tableName} (${lines.length} rows)`);
    }
  }

  console.log("Database seeding complete!");
  await db.close();
}

seed().catch(err => {
  console.error("Seeding failed:", err);
});