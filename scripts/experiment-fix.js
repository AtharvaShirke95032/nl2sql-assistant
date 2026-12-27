// scripts/experiment-fix.js
// Give the AI a failed attempt and see if it fixes it.
import { readonlyPool } from "../src/db.js";
import { getSchema, formatSchema } from "../src/schema.js";
import { generateSql } from "../src/sql-generator.js";

const schemaText = formatSchema(await getSchema(readonlyPool));

const question = "Top 3 customers by number of orders";
const brokenAttempt = {
  sql: "SELECT id, name, count(*) FROM customers c JOIN orders o ON o.customer_id = c.id GROUP BY name",
  error: 'Database error: column reference "id" is ambiguous',
};

const fixed = await generateSql(question, schemaText, [brokenAttempt]);
console.log("Fixed attempt:\n", JSON.stringify(fixed, null, 2));

// Actually run the fixed SQL to prove it works
if (fixed.type === "sql") {
  const { rows } = await readonlyPool.query(fixed.sql);
  console.log("\nRows:", rows);
}
await readonlyPool.end();