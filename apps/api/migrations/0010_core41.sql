-- CORE 4.1 – javítások: okmány-aláírókulcsok azonosítása és verziózása, lejárt bírságok kezelése.
-- Nem töröl és nem módosít meglévő adatot; a korábbi okmányok 'legacy-v1' kulcsazonosítót és 1-es aláírásverziót kapnak.

-- ===================== okmány-aláírás: kulcsazonosító + verzió =====================
ALTER TABLE documents ADD COLUMN sig_kid text NOT NULL DEFAULT 'legacy-v1';
ALTER TABLE documents ADD COLUMN sig_version int NOT NULL DEFAULT 1 CHECK (sig_version IN (1, 2));
CREATE INDEX ON documents(sig_kid);

CREATE OR REPLACE FUNCTION documents_immutable() RETURNS trigger AS $$
BEGIN
  IF NEW.id <> OLD.id OR NEW.public_id <> OLD.public_id OR NEW.data <> OLD.data OR NEW.signature <> OLD.signature OR NEW.character_id <> OLD.character_id
     OR NEW.type_code <> OLD.type_code OR NEW.issued_at <> OLD.issued_at OR NEW.issuer_institution_id <> OLD.issuer_institution_id
     OR NEW.sig_kid <> OLD.sig_kid OR NEW.sig_version <> OLD.sig_version THEN
    RAISE EXCEPTION 'Kiállított okmány tartalma nem módosítható – csak állapota változhat.' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$ LANGUAGE plpgsql;

-- ===================== lejárt bírságok =====================
ALTER TABLE fines DROP CONSTRAINT IF EXISTS fines_status_check;
ALTER TABLE fines ADD CONSTRAINT fines_status_check CHECK (status IN ('UNPAID','OVERDUE','PAID','CANCELLED','APPEALED','ENFORCED'));
ALTER TABLE fines ADD COLUMN late_fee bigint NOT NULL DEFAULT 0 CHECK (late_fee >= 0);
ALTER TABLE fines ADD COLUMN overdue_at timestamptz;
ALTER TABLE fines ADD COLUMN collected_automatically boolean NOT NULL DEFAULT false;
CREATE INDEX ON fines(status, due_at);

-- futásnapló: minden kézi / ütemezett feldolgozás nyoma (az egyes tételek az audit_log-ba is kerülnek)
CREATE TABLE fine_overdue_runs (
  id            bigserial PRIMARY KEY,
  mode          text NOT NULL CHECK (mode IN ('PREVIEW','RUN','SCHEDULED')),
  actor_user_id uuid REFERENCES users(id),
  reason        text,
  marked        int NOT NULL DEFAULT 0,
  collected     int NOT NULL DEFAULT 0,
  collected_amount bigint NOT NULL DEFAULT 0,
  skipped       int NOT NULL DEFAULT 0,
  details       jsonb NOT NULL DEFAULT '[]',
  created_at    timestamptz NOT NULL DEFAULT now()
);
