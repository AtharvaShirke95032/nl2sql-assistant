// src/db.js
import pg from "pg";

const { Pool } = pg;

// Admin connection: full power. Only for setup scripts, never for user questions.
export const adminPool = new Pool({
  connectionString: process.env.ADMIN_DATABASE_URL,
});

// Read-only connection: the ONLY pool allowed to run LLM-generated SQL.
export const readonlyPool = new Pool({
  connectionString: process.env.READONLY_DATABASE_URL,
});