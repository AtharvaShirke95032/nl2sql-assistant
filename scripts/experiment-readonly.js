// scripts/experiment-readonly.js
// Same "LLM-generated" attacks as before, but run as the readonly user.
import { readonlyPool } from "../src/db.js";

const attempts = [
  "SELECT count(*)::int AS order_items FROM order_items",
  "DELETE FROM order_items WHERE quantity = 1",
  "INSERT INTO products (name, category, price) VALUES ('Hack', 'X', 1)",
  "UPDATE products SET price = 0",
  "DROP TABLE orders",
  "CREATE TABLE hack (id int)",
  // Try to switch off layer 2 → layer 1 should still block it
  "BEGIN READ WRITE; DELETE FROM orders WHERE id = 1; ROLLBACK;",
];

for (const sql of attempts) {
  try {
    const res = await readonlyPool.query(sql);
    const out = Array.isArray(res) ? "ran" : JSON.stringify(res.rows);
    console.log(`✅ ALLOWED  ${sql}\n           → ${out}`);
  } catch (err) {
    console.log(`⛔ BLOCKED  ${sql}\n           → ${err.message}`);
  }
}

await readonlyPool.end();