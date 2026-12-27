// scripts/test-validator-manual.js
import { validateSql } from "../src/validator.js";

const TABLES = ["customers", "orders", "order_items", "products"];

const cases = [
  // should be ALLOWED
  ["SELECT count(*) FROM orders", true],
  ["SELECT name FROM products WHERE name ILIKE '%delete key%'", true],
  ["WITH t AS (SELECT * FROM orders) SELECT count(*) FROM t", true],
  ["SELECT * FROM public.orders", true],
  ["SELECT * FROM ORDERS", true],
  // should be BLOCKED
  ["SELEC broken", false],
  ["SELECT 1; SET statement_timeout = 0", false],
  ["DELETE FROM orders", false],
  ["SELECT * INTO orders_backup FROM orders", false],
  ["SELECT * FROM pg_roles", false],
  ["SELECT * FROM pg_catalog.pg_roles", false],
  ["SELECT * FROM orders WHERE customer_id IN (SELECT id FROM pg_user)", false],
  ["WITH d AS (DELETE FROM orders RETURNING *) SELECT * FROM d", false],
    // functions: should be ALLOWED
  ["SELECT date_trunc('month', order_date) AS m, round(sum(oi.quantity * oi.unit_price), 2) FROM orders o JOIN order_items oi ON oi.order_id = o.id GROUP BY 1", true],
  ["SELECT name, rank() OVER (ORDER BY price DESC) FROM products", true],
  ["SELECT * FROM orders WHERE order_date >= CURRENT_DATE - 30", true],
  // functions: should be BLOCKED
  ["SELECT pg_sleep(30)", false],
  ["SELECT * FROM orders WHERE id IN (SELECT pg_sleep(5))", false],
  ["SELECT set_config('statement_timeout', '0', false)", false],
  ["SELECT pg_read_file('/etc/passwd')", false],
  ["SELECT * FROM generate_series(1, 100000000)", false],
];

for (const [sql, shouldAllow] of cases) {
  const result = validateSql(sql, TABLES);
  const correct = result.ok === shouldAllow;
  console.log(`${correct ? "✅" : "❌"} ${result.ok ? "ALLOWED" : "BLOCKED"}  ${sql}`);
  if (!result.ok) console.log(`      → ${result.reason}`);
}
console.log("\nSafe SQL example:\n" + validateSql("SELECT count(*) FROM orders;", TABLES).sql);