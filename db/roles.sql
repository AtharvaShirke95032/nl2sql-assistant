-- db/roles.sql

-- Create the user "readonly" with password "readonly_password"
-- (only if it doesn't already exist, so you can run this file again safely)
DO $$
BEGIN
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'readonly') THEN
    CREATE ROLE readonly LOGIN PASSWORD 'readonly_password';
  END IF;
END
$$;

-- Stop random users from creating new tables
REVOKE CREATE ON SCHEMA public FROM PUBLIC;

-- Allow readonly to connect to the "store" database
GRANT CONNECT ON DATABASE store TO readonly;

-- Allow readonly to see the "public" section of the database (where our tables are)
GRANT USAGE ON SCHEMA public TO readonly;

-- Allow readonly to READ (SELECT) all our tables. Only reading, nothing else.   ← CHECK 1
GRANT SELECT ON ALL TABLES IN SCHEMA public TO readonly;

-- If admin recreates the tables later (by re-running schema.sql),
-- readonly should automatically be able to read the new ones too
ALTER DEFAULT PRIVILEGES FOR ROLE admin IN SCHEMA public GRANT SELECT ON TABLES TO readonly;

-- Every connection readonly opens starts in read-only mode   ← CHECK 2
ALTER ROLE readonly SET default_transaction_read_only = on;

-- readonly can have at most 10 connections open at the same time
ALTER ROLE readonly CONNECTION LIMIT 10;

-- Cancel any single query from readonly that runs longer than 5 seconds
ALTER ROLE readonly SET statement_timeout = '5s';