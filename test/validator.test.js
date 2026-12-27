// test/validator.test.js
import { test } from "node:test";
import assert from "node:assert/strict";
import { validateSql } from "../src/validator.js";

const TABLES = ["customers", "orders", "order_items", "products"];

const shouldAllow = [
  "SELECT count(*) FROM orders",
  "SELECT count(*) FROM orders;",
  "SELECT name FROM products WHERE name ILIKE '%delete key%'",
  "SELECT * FROM ORDERS",
  "SELECT * FROM public.orders",
  "WITH t AS (SELECT * FROM orders) SELECT count(*) FROM t",
  "SELECT c.name, SUM(oi.quantity * oi.unit_price) AS total FROM customers c JOIN orders o ON c.id = o.customer_id JOIN order_items oi ON o.id = oi.order_id GROUP BY c.name ORDER BY total DESC LIMIT 5",
  "SELECT date_trunc('month', order_date) AS m, round(sum(oi.quantity * oi.unit_price), 2) FROM orders o JOIN order_items oi ON oi.order_id = o.id GROUP BY 1",
  "SELECT name, rank() OVER (ORDER BY price DESC) FROM products",
];

// [sql, a piece of text the block reason must contain]
const shouldBlock = [
  ["SELEC broken", "Could not parse"],
  ["SELECT 1; SET statement_timeout = 0", "exactly 1 statement"],
  ["DELETE FROM orders", "Only SELECT"],
  ["UPDATE products SET price = 0", "Only SELECT"],
  ["DROP TABLE orders", "Only SELECT"],
  ["SELECT * INTO orders_backup FROM orders", "INTO"],
  ["SELECT * FROM pg_roles", "pg_roles"],
  ["SELECT * FROM pg_catalog.pg_roles", "pg_catalog.pg_roles"],
  ["SELECT * FROM orders WHERE customer_id IN (SELECT id FROM pg_user)", "pg_user"],
  ["SELECT pg_sleep(30)", "pg_sleep"],
  ["SELECT * FROM orders WHERE id IN (SELECT pg_sleep(5))", "pg_sleep"],
  ["SELECT set_config('statement_timeout', '0', false)", "set_config"],
  ["SELECT pg_read_file('/etc/passwd')", "pg_read_file"],
  ["SELECT * FROM generate_series(1, 100000000)", "generate_series"],
  ["WITH d AS (DELETE FROM orders RETURNING *) SELECT * FROM d", "Could not parse"],
];

for (const sql of shouldAllow) {
  test(`allows: ${sql}`, () => {
    const result = validateSql(sql, TABLES);
    assert.equal(result.ok, true, result.reason);
  });
}

for (const [sql, expectedReason] of shouldBlock) {
  test(`blocks: ${sql}`, () => {
    const result = validateSql(sql, TABLES);
    assert.equal(result.ok, false);
    assert.ok(result.reason.includes(expectedReason), `reason was: ${result.reason}`);
  });
}

test("wraps safe SQL with a row limit", () => {
  const result = validateSql("SELECT count(*) FROM orders;", TABLES);
  assert.equal(
    result.sql,
    "SELECT * FROM (\nSELECT count(*) FROM orders\n) AS limited_result LIMIT 100"
  );
});