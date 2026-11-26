-- CORE ENGINE 3.1 – stabilizáció
-- 1) A főkönyvi tételre hivatkozó idegen kulcsok HALASZTOTTAK (a tranzakció végén ellenőrzöttek):
--    így a nyugta / tárgyesemény a könyvelés előtt is beírható, és a versengő zárak (készlet, főkönyv) a tranzakció
--    legvégére kerülhetnek. A hivatkozási épség változatlan: commitkor nem létező tételre mutató sor nem maradhat.
DO $$
DECLARE r record;
BEGIN
  FOR r IN SELECT conrelid::regclass AS tbl, conname FROM pg_constraint WHERE contype = 'f' AND confrelid = 'journal_entries'::regclass AND NOT condeferrable LOOP
    EXECUTE format('ALTER TABLE %s ALTER CONSTRAINT %I DEFERRABLE INITIALLY DEFERRED', r.tbl, r.conname);
  END LOOP;
END $$;

-- 2) Számlaegyenleg kizárólag főkönyvi tétellel változhat (adatbázis-szinten kikényszerítve):
--    új számla csak 0 egyenleggel nyitható; egyenlegváltozáskor a számla legutóbbi könyvelési sorának ugyanebben
--    a tranzakcióban kell keletkeznie, és pontosan erre az egyenlegre kell vezetnie.
CREATE OR REPLACE FUNCTION ledger_balance_guard() RETURNS trigger AS $$
DECLARE p record;
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.balance <> 0 THEN
      RAISE EXCEPTION 'Új számla csak 0 egyenleggel nyitható (%). Pénz csak főkönyvi tétellel kerülhet rá.', NEW.name USING ERRCODE = 'check_violation';
    END IF;
    RETURN NEW;
  END IF;
  IF NEW.balance IS DISTINCT FROM OLD.balance THEN
    SELECT amount, balance_after, xmin AS x INTO p FROM postings WHERE account_id = NEW.id ORDER BY id DESC LIMIT 1;
    IF p IS NULL OR p.x <> pg_current_xact_id()::xid OR p.balance_after <> NEW.balance OR p.amount <> NEW.balance - OLD.balance THEN
      RAISE EXCEPTION 'Számlaegyenleg csak főkönyvi tétellel változhat (%).', NEW.name USING ERRCODE = 'check_violation';
    END IF;
  END IF;
  RETURN NEW;
END $$ LANGUAGE plpgsql;
CREATE TRIGGER ledger_accounts_balance_guard BEFORE INSERT OR UPDATE ON ledger_accounts FOR EACH ROW EXECUTE FUNCTION ledger_balance_guard();

-- 3) Ütemező állapota: mikor kapcsolták be először az egyes feladatcsoportokat (első indításkor nincs visszamenőleges terhelés)
CREATE TABLE scheduler_state (
  key        text PRIMARY KEY,
  value      text NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);
