// scripts/experiment-regex.js
// A "simple" validator that only looks at the text.
function naiveValidate(sql) {
  const s = sql.trim().toUpperCase();
  // Rule 1: must start with SELECT or WITH
  if (!(s.startsWith("SELECT") || s.startsWith("WITH"))) return false;
  // Rule 2: none of these dangerous words anywhere
  if (/\b(INSERT|UPDATE|DELETE|DROP|ALTER|TRUNCATE|CREATE|GRANT)\b/.test(s)) return false;
  return true;
}

const cases = [
  { sql: "SELECT count(*) FROM orders",                                  shouldAllow: true },
  { sql: "DELETE FROM orders",                                           shouldAllow: false },
  { sql: "SELECT name FROM products WHERE name ILIKE '%delete key%'",    shouldAllow: true },
  { sql: "SELECT 'How to update your profile' AS tip",                   shouldAllow: true },
  { sql: "SELECT * INTO orders_backup FROM orders",                      shouldAllow: false },
  { sql: "SELECT pg_sleep(30)",                                          shouldAllow: false },
  { sql: "SELECT * FROM pg_roles",                                       shouldAllow: false },
  { sql: "SELECT 1; SET statement_timeout = 0",                          shouldAllow: false },
];

for (const c of cases) {
  const allowed = naiveValidate(c.sql);
  const correct = allowed === c.shouldAllow;
  console.log(`${correct ? "✅" : "❌"} ${allowed ? "ALLOWED" : "BLOCKED"} (should ${c.shouldAllow ? "allow" : "block"})  ${c.sql}`);
}