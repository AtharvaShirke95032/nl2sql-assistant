// scripts/experiment-slow.js
// Pretend the LLM wrote a very slow query.
import { readonlyPool } from "../src/db.js";

const start = Date.now();
try {
  await readonlyPool.query("SELECT pg_sleep(15)");
  console.log("✅ Finished");
} catch (err) {
  console.log("⛔ Stopped:", err.message);
}
console.log(`Took ${((Date.now() - start) / 1000).toFixed(1)} seconds`);
await readonlyPool.end();