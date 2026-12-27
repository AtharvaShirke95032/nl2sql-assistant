// src/validator.js
import pkg from "node-sql-parser";
const { Parser } = pkg;

const parser = new Parser();
const PARSER_OPTIONS = { database: "PostgreSQL" };
const MAX_ROWS = 100;

// Only these functions are allowed. Everything else is blocked.
const ALLOWED_FUNCTIONS = new Set([
  // aggregates
  "count", "sum", "avg", "min", "max", "string_agg", "array_agg", "bool_and", "bool_or",
  // null handling / comparison
  "coalesce", "nullif", "greatest", "least",
  // text
  "lower", "upper", "replace", "trim", "ltrim", "rtrim", "length", "concat",
  "substring", "left", "right", "split_part",
  // numbers
  "round", "ceil", "ceiling", "floor", "abs",
  // dates
  "date_trunc", "date_part", "to_char", "age", "make_date",
  "now", "current_date", "current_timestamp",
  // ranking (window functions)
  "row_number", "rank", "dense_rank", "lag", "lead",
]);

// Walk the whole AST and collect every function name, at any depth
function collectFunctionNames(node, names = []) {
  if (Array.isArray(node)) {
    for (const item of node) collectFunctionNames(item, names);
  } else if (node && typeof node === "object") {
    if (node.type === "function") {
      const base = node.name.name.at(-1).value.toLowerCase();
      const schema = node.name.schema?.value;
      names.push(schema ? `${schema}.${base}` : base);
    }
    if (node.type === "aggr_func") {
      names.push(node.name.toLowerCase());
    }
    for (const value of Object.values(node)) collectFunctionNames(value, names);
  }
  return names;
}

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

  // ----- Rule 3: no SELECT ... INTO -----
  if (statement.into?.expr) {
    return { ok: false, reason: "SELECT ... INTO is not allowed (it creates a table)." };
  }

  // ----- Rule 4: only allowed tables (plus its own WITH names) -----
  const cteNames = (statement.with ?? []).map((cte) => cte.name.value.toLowerCase());
  const allowed = new Set([...allowedTables.map((t) => t.toLowerCase()), ...cteNames]);

  for (const entry of parser.tableList(sql, PARSER_OPTIONS)) {
    const [, schema, table] = entry.split("::");
    if (schema !== "null" && schema.toLowerCase() !== "public") {
      return { ok: false, reason: `Table "${schema}.${table}" is not allowed.` };
    }
    if (!allowed.has(table.toLowerCase())) {
      return { ok: false, reason: `Table "${table}" is not allowed.` };
    }
  }

  // ----- Rule 5: only allowed functions -----
  for (const name of collectFunctionNames(statement)) {
    if (!ALLOWED_FUNCTIONS.has(name)) {
      return { ok: false, reason: `Function "${name}" is not allowed.` };
    }
  }

  // ----- Passed: wrap it so at most MAX_ROWS rows come back -----
  const inner = sql.trim().replace(/;\s*$/, "");   // drop a trailing semicolon
  const safeSql = `SELECT * FROM (\n${inner}\n) AS limited_result LIMIT ${MAX_ROWS}`;
  return { ok: true, sql: safeSql };
}