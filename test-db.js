import sqlite3 from 'sqlite3';
import { promisify } from 'util';
import path from 'path';

const dbPath = path.join(process.cwd(), 'lib', 'db.sqlite');
const db = new sqlite3.Database(dbPath);

const dbAll = promisify(db.all.bind(db));

async function test() {
  const customers = await dbAll('SELECT * FROM customers LIMIT 5');
  console.log(customers);
}

test().then(() => db.close());