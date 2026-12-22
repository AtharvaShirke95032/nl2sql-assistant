// src/schema.js

// Query 1: every column of every table (from the database's "table of contents")
const COLUMNS_SQL = `
  SELECT table_name, column_name, data_type
  FROM information_schema.columns
  WHERE table_schema = 'public'
  ORDER BY table_name, ordinal_position
`;

// Query 2: how tables link (foreign keys), read from pg_catalog so readonly can see them
const FOREIGN_KEYS_SQL = `
  SELECT
    c.conrelid::regclass::text  AS from_table,
    a.attname                   AS from_column,
    c.confrelid::regclass::text AS to_table,
    af.attname                  AS to_column
  FROM pg_constraint c
  JOIN pg_attribute a  ON a.attrelid  = c.conrelid  AND a.attnum  = c.conkey[1]
  JOIN pg_attribute af ON af.attrelid = c.confrelid AND af.attnum = c.confkey[1]
  WHERE c.contype = 'f' AND c.connamespace = 'public'::regnamespace
  ORDER BY 1, 2
  
`;
const MAX_VALUES = 20;
const TEXT_TYPES = ["text", "character varying", "character"];
const quoteIdent = (name) => `"${name.replace(/"/g, '""')}"`;

export async function getSchema(pool) {
  // ----- Part A: tables + columns -----
  const { rows: columnRows } = await pool.query(COLUMNS_SQL);
    // console.log(columnRows)
  const tables = {};
  for (const row of columnRows) {
        if(!tables[row.table_name]){
            tables[row.table_name] = {columns:[]}
        }

        tables[row.table_name].columns.push({
            name: row.column_name,
            type: row.data_type,
        })

  }
    // ----- Part A2: list the values of small text columns -----
  for (const [tableName, table] of Object.entries(tables)) {
    for (const column of table.columns) {
      // 1. Only text columns
      if (!TEXT_TYPES.includes(column.type)) continue;

      // 2. Ask for at most 21 different values
      const sql = `
        SELECT DISTINCT ${quoteIdent(column.name)} AS value
        FROM ${quoteIdent(tableName)}
        WHERE ${quoteIdent(column.name)} IS NOT NULL
        ORDER BY 1
        LIMIT ${MAX_VALUES + 1}
      `;
      const { rows } = await pool.query(sql);

      // 3. 20 or fewer → attach them
      if (rows.length <= MAX_VALUES) {
        column.values = rows.map((r) => r.value);
      }
    }
  }

  // ----- Part B: foreign keys -----
  const { rows: fkRows } = await pool.query(FOREIGN_KEYS_SQL);

  // TODO 3: turn each fk row into { fromTable, fromColumn, toTable, toColumn }
  // Hint: fkRows.map(r => ({ fromTable: r.from_table, ... }))
  const foreignKeys = fkRows.map((r) => ({
    fromTable: r.from_table,
    fromColumn: r.from_column,
    toTable: r.to_table,
    toColumn: r.to_column,
  }));
//   console.log("wdwdwdw",tables.customers.columns)
  return { tables, foreignKeys };
}

// Turn the schema object into plain text for the AI prompt
export function formatSchema(schema) {
  const lines = [];

  for (const [tableName, table] of Object.entries(schema.tables)) {
    lines.push(`Table ${tableName}:`);

    for (const column of table.columns) {
      let line = `  - ${column.name} (${column.type})`;

      if (column.values) {
        const list = column.values.map((v) => `'${v}'`).join(", ");
        line += ` — one of: ${list}`;
      }

      lines.push(line);
    }

    lines.push(""); // blank line between tables
  }

  lines.push("Relationships:");
  for (const fk of schema.foreignKeys) {
    lines.push(`  - ${fk.fromTable}.${fk.fromColumn} → ${fk.toTable}.${fk.toColumn}`);
  }
//   console.log("lines",lines)
  return lines.join("\n");
  
}

