-- NEMESIS CORE 12.1 – legkisebb jogosultságú futásidejű adatbázis-szerepkör
-- Az API (DATABASE_URL) ezzel a szerepkörrel csak adatot olvas/ír; sémát nem módosíthat, táblát nem üríthet,
-- triggert nem kapcsolhat ki – így a főkönyv változtathatatlanságát védő triggerek egy kompromittált alkalmazásból sem kerülhetők meg.
-- A migrációk a séma tulajdonosaként futnak (MIGRATION_DATABASE_URL).
--
-- Használat (a séma tulajdonosaként, pl. postgres / POSTGRES_USER):
--   psql "$MIGRATION_DATABASE_URL" -v app_role=nemesis_app -v app_password='…erős jelszó…' -f infra/postgres/app-role.sql
-- Utána: DATABASE_URL=postgresql://nemesis_app:…@host:5432/<db>   MIGRATION_DATABASE_URL=postgresql://<tulajdonos>:…@host:5432/<db>
-- Új migrációk után a jogok automatikusak (ALTER DEFAULT PRIVILEGES); a szkript többször is futtatható.

\set ON_ERROR_STOP on
SELECT format('CREATE ROLE %I LOGIN PASSWORD %L NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT', :'app_role', :'app_password')
 WHERE NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = :'app_role') \gexec
SELECT format('ALTER ROLE %I LOGIN PASSWORD %L NOSUPERUSER NOCREATEDB NOCREATEROLE', :'app_role', :'app_password') \gexec

SELECT format('GRANT CONNECT ON DATABASE %I TO %I', current_database(), :'app_role') \gexec
SELECT format('REVOKE CREATE ON SCHEMA public FROM %I', :'app_role') \gexec
SELECT format('GRANT USAGE ON SCHEMA public TO %I', :'app_role') \gexec
-- csak adatkezelés (nincs TRUNCATE, REFERENCES, TRIGGER)
SELECT format('GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO %I', :'app_role') \gexec
SELECT format('GRANT USAGE, SELECT, UPDATE ON ALL SEQUENCES IN SCHEMA public TO %I', :'app_role') \gexec
SELECT format('GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA public TO %I', :'app_role') \gexec
-- a jövőbeli migrációk objektumaira is (a migrációt futtató tulajdonos nevében)
SELECT format('ALTER DEFAULT PRIVILEGES FOR ROLE %I IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO %I', current_user, :'app_role') \gexec
SELECT format('ALTER DEFAULT PRIVILEGES FOR ROLE %I IN SCHEMA public GRANT USAGE, SELECT, UPDATE ON SEQUENCES TO %I', current_user, :'app_role') \gexec
SELECT format('ALTER DEFAULT PRIVILEGES FOR ROLE %I IN SCHEMA public GRANT EXECUTE ON FUNCTIONS TO %I', current_user, :'app_role') \gexec
-- a migrációs napló csak olvasható (az API nem jelölhet migrációt lefutottnak)
SELECT format('REVOKE INSERT, UPDATE, DELETE ON schema_migrations FROM %I', :'app_role') WHERE to_regclass('public.schema_migrations') IS NOT NULL \gexec
SELECT format('REVOKE INSERT, UPDATE, DELETE ON schema_migration_compat FROM %I', :'app_role') WHERE to_regclass('public.schema_migration_compat') IS NOT NULL \gexec
