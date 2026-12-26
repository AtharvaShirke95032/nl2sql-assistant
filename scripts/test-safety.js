// scripts/test-safety.js
// Try the check with both users: readonly should pass, admin should be refused.
import pg from "pg";
import { assertReadOnlyUser } from "../src/safety-check.js";

const urls = {
  readonly: process.env.READONLY_DATABASE_URL,
  admin: process.env.ADMIN_DATABASE_URL,
};

for (const [label, url] of Object.entries(urls)) {
  const pool = new pg.Pool({ connectionString: url });
  console.log(`\n--- Testing with ${label} URL ---`);
  try {
    await assertReadOnlyUser(pool);
  } catch (err) {
    console.log("❌", err.message);
  }
  await pool.end();
}