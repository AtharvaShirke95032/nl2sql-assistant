// src/safety-check.js

// 1. Who am I, and am I a superuser?
const ROLE_SQL = `
  SELECT current_user AS username, rolsuper AS is_superuser
  FROM pg_roles
  WHERE rolname = current_user
`;

// 2. Which tables can I write to? (should be none)
const WRITABLE_TABLES_SQL = `
  SELECT table_name
  FROM information_schema.tables
  WHERE table_schema = 'public'
    AND table_type = 'BASE TABLE'
    AND (
      has_table_privilege(format('%I.%I', table_schema, table_name), 'INSERT')
      OR has_table_privilege(format('%I.%I', table_schema, table_name), 'UPDATE')
      OR has_table_privilege(format('%I.%I', table_schema, table_name), 'DELETE')
      OR has_table_privilege(format('%I.%I', table_schema, table_name), 'TRUNCATE')
    )
  ORDER BY table_name
`;

export async function assertReadOnlyUser(pool) {
  // Check 1: superuser?
  const { rows: roleRows } = await pool.query(ROLE_SQL);
  const { username, is_superuser } = roleRows[0];

  if (is_superuser) {
    throw new Error(
      `Refusing to start: database user "${username}" is a superuser. Use a read-only user (see db/roles.sql).`
    );
  }

  // Check 2: any table it can write to?
  const { rows: writable } = await pool.query(WRITABLE_TABLES_SQL);

  if (writable.length > 0) {
    const names = writable.map((r) => r.table_name).join(", ");
    throw new Error(
      `Refusing to start: database user "${username}" can modify these tables: ${names}. Use a read-only user (see db/roles.sql).`
    );
  }

  console.log(`✅ Safety check passed: "${username}" is read-only.`);
}