// src/validator.js
import pkg from "node-sql-parser";
const { Parser } = pkg;

const parser = new Parser();
const PARSER_OPTIONS = { database: "PostgreSQL" };

export function validateSql(sql, allowedTables) {
  // ----- Rule 0: it must be readable SQL -----
  let ast;
  try {
    ast = parser.astify(sql, PARSER_OPTIONS);
  } catch {
    return { ok: false, reason: "Could not parse the SQL." };
  }

  // ----- Rule 1: exactly one statement -----
  const statements = Array.isArray(ast) ? ast : [ast];
  if (statements.length !== 1) {
    return { ok: false, reason: `Expected exactly 1 statement, got ${statements.length}.` };
  }
  const statement = statements[0];

  // ----- Rule 2: it must be a SELECT -----
  if (statement.type !== "select") {
    return { ok: false, reason: `Only SELECT is allowed, got ${statement.type.toUpperCase()}.` };
  }

  // ----- Rule 3: no SELECT ... INTO (that creates a table) -----
  if (statement.into?.expr) {
    return { ok: false, reason: "SELECT ... INTO is not allowed (it creates a table)." };
  }

  // ----- Rule 4: only allowed tables -----
  // Names created by the query's own WITH (e.g. "WITH t AS (...)") are allowed too.
  const cteNames = (statement.with ?? []).map((cte) => cte.name.value.toLowerCase());
  const allowed = new Set([...allowedTables.map((t) => t.toLowerCase()), ...cteNames]);

  for (const entry of parser.tableList(sql, PARSER_OPTIONS)) {
    // entry looks like "select::null::orders" or "select::pg_catalog::pg_roles"
    const [, schema, table] = entry.split("::");
    const tableName = table.toLowerCase();

    if (schema !== "null" && schema.toLowerCase() !== "public") {
      return { ok: false, reason: `Table "${schema}.${table}" is not allowed.` };
    }
    if (!allowed.has(tableName)) {
      return { ok: false, reason: `Table "${table}" is not allowed.` };
    }
  }

  return { ok: true };
}