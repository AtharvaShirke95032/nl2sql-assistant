// scripts/explore-ast.js
// Print the parts of the AST our validator will care about.
import pkg from "node-sql-parser";
const { Parser } = pkg;

const parser = new Parser();
const opt = { database: "PostgreSQL" };   // read it the way Postgres would

const queries = [
  "SELECT name FROM products WHERE name ILIKE '%delete key%'",
  "SELECT 1; SET statement_timeout = 0",
  "SELECT * INTO orders_backup FROM orders",
  "SELECT pg_sleep(30)",
  "SELECT * FROM pg_roles",
  "DELETE FROM orders",
  "WITH t AS (SELECT * FROM orders) SELECT count(*) FROM t",
  "SELEC broken",
];

for (const sql of queries) {
  console.log("\n### " + sql);
  try {
    const ast = parser.astify(sql, opt);
    const statements = Array.isArray(ast) ? ast : [ast];
    console.log("statements:", statements.length);
    console.log("types:     ", statements.map((s) => s.type));
    console.log("tables:    ", parser.tableList(sql, opt));
    console.log("into:      ", statements[0].into?.expr ?? null);
  } catch (err) {
    console.log("PARSE ERROR:", err.message.slice(0, 80));
  }
}