import fs from "fs";
import path from "path";
import sqlite3 from "sqlite3";
import { open } from "sqlite";

const ROOT_DIR = "F:/OTC/data/sap-o2c-data";
const DB_PATH = "F:/OTC/data/otc.db";

async function loadJSONLFile(db, table, filePath) {
  const content = fs.readFileSync(filePath, "utf8").trim().split("\n");

  for (const line of content) {
    if (!line.trim()) continue;
    const row = JSON.parse(line);

    const columns = Object.keys(row).map(c => `"${c}"`).join(",");
    const placeholders = Object.keys(row).map(() => "?").join(",");
    const sql = `INSERT INTO ${table} (${columns}) VALUES (${placeholders})`;

    await db.run(sql, Object.values(row));
  }
}

async function loadFolder(db, folder, table) {
  const files = fs.readdirSync(folder);
  const jsonFiles = files.filter(f => f.endsWith(".json") || f.endsWith(".jsonl"));

  if (jsonFiles.length === 0) {
    console.log(`⚠ No JSON/JSONL files in ${folder}`);
    return;
  }

  console.log(`📁 Creating table: ${table}`);

  // Read first file to infer schema
  const firstFile = path.join(folder, jsonFiles[0]);
  const firstLine = fs.readFileSync(firstFile, "utf8").split("\n")[0];
  const sample = JSON.parse(firstLine);

  const columns = Object.keys(sample).map(c => `"${c}" TEXT`);
  const createSQL = `CREATE TABLE IF NOT EXISTS ${table} (${columns.join(",")})`;
  await db.run(createSQL);

  console.log(`📥 Loading ${jsonFiles.length} files into ${table}...`);

  for (const file of jsonFiles) {
    await loadJSONLFile(db, table, path.join(folder, file));
  }

  console.log(`✅ Loaded: ${table}`);
}

async function main() {
  const db = await open({ filename: DB_PATH, driver: sqlite3.Database });

  console.log(`🔍 Scanning recursively: ${ROOT_DIR}`);

  const subfolders = fs.readdirSync(ROOT_DIR)
    .map(f => path.join(ROOT_DIR, f))
    .filter(f => fs.lstatSync(f).isDirectory());

  if (subfolders.length === 0) {
    console.log("❌ No JSON folders found!");
    return;
  }

  for (const folder of subfolders) {
    const table = path.basename(folder).toLowerCase();
    await loadFolder(db, folder, table);
  }

  console.log("🎉 Database build completed successfully!");
}

main();