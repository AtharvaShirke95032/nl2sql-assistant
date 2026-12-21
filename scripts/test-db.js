// scripts/test-db.js
import { adminPool } from "../src/db.js";

const { rows } = await adminPool.query(
  "SELECT count(*)::int AS orders, (SELECT count(*)::int FROM customers) AS customers FROM orders"
);
console.log(rows[0]);

await adminPool.end(); // close the pool so the script can exit