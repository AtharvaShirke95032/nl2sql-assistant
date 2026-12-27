// src/db.js
import pg from "pg";

const { Pool } = pg;
const { types } = pg;

// Return big integers (e.g. count(*)) and NUMERIC (e.g. prices) as JS numbers, not strings.
types.setTypeParser(20, (value) => Number(value));    // 20   = int8 / bigint
types.setTypeParser(1700, (value) => Number(value));  // 1700 = numeric

// Admin connection: full power. Only for setup scripts, never for user questions.
export const adminPool = new Pool({
  connectionString: process.env.ADMIN_DATABASE_URL,
});

// Read-only connection: the ONLY pool allowed to run LLM-generated SQL.
export const readonlyPool = new Pool({
  connectionString: process.env.READONLY_DATABASE_URL,
});