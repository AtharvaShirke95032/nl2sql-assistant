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
    // TODO 1: if tables[row.table_name] doesn't exist yet, create it as { columns: [] }

    // TODO 2: push { name: row.column_name, type: row.data_type } into that table's columns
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

  return { tables, foreignKeys };
}