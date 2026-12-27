-- db/roles.sql
-- Works on any Postgres: local Docker, Neon, etc.

-- Create the readonly user if it doesn't exist (safe to re-run)
DO $$
BEGIN
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'readonly') THEN
    CREATE ROLE readonly LOGIN PASSWORD 'readonly_password';
  END IF;
END
$$;

-- Nobody except table owners may create new tables in public
REVOKE CREATE ON SCHEMA public FROM PUBLIC;

-- Allow connecting to THIS database (whatever it's called)
DO $$
BEGIN
  EXECUTE format('GRANT CONNECT ON DATABASE %I TO readonly', current_database());
END
$$;

-- See the public schema, and READ every table in it   (check 1)
GRANT USAGE ON SCHEMA public TO readonly;
GRANT SELECT ON ALL TABLES IN SCHEMA public TO readonly;

-- Tables created later by whoever runs this script are readable too
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT ON TABLES TO readonly;

-- Every session starts read-only   (check 2), with a 5s query timeout and max 10 connections
ALTER ROLE readonly SET default_transaction_read_only = on;
ALTER ROLE readonly SET statement_timeout = '5s';
ALTER ROLE readonly CONNECTION LIMIT 10;
