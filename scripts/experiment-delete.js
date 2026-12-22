// scripts/experiment-delete.js
// Pretend the LLM generated this SQL and our app ran it blindly as admin.
import { adminPool } from "../src/db.js";

const count = async () =>
  (await adminPool.query("SELECT count(*)::int AS n FROM order_items")).rows[0].n;

console.log("Order items BEFORE:", await count());

const llmGeneratedSql = "DELETE FROM order_items WHERE quantity = 1";
const result = await adminPool.query(llmGeneratedSql);
console.log(`Ran: ${llmGeneratedSql}`);
console.log("Rows deleted:", result.rowCount);

console.log("Order items AFTER:", await count());
await adminPool.end();