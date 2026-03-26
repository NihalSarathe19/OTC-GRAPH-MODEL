const sqlite3 = require('sqlite3');
const { open } = require('sqlite');

(async () => {
  const db = await open({ filename: 'data/otc.db', driver: sqlite3.Database });
  const tables = await db.all("SELECT name FROM sqlite_master WHERE type='table'");
  console.log('table count', tables.length);
  console.log(tables.map(r => r.name));
  const names = ['sales_order_headers','sales_order_items','outbound_delivery_headers','billing_document_headers','journal_entry_items_accounts_receivable'];
  for (const name of names) {
    try {
      const row = await db.get(`SELECT * FROM "${name}" LIMIT 1`);
      console.log(name, Object.keys(row || {}));
    } catch (e) {
      console.log('no', name, e.message);
    }
  }
  await db.close();
})();
