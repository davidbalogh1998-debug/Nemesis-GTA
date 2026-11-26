-- CORE 5.1 – stabilizálás: feltöltések vírusellenőrzése (karantén), web push hozzájárulással.
-- Visszafelé kompatibilis: csak új oszlopok és táblák.

-- ---------- 1. Feltöltések: vírusellenőrzési állapot ----------
-- PENDING  : karanténban, ellenőrzésre vár (nem tölthető le, nem csatolható)
-- CLEAN    : a víruskereső tisztának találta – nyilvánossá tehető
-- INFECTED : kártevő – a tartalom törölve, csak a metaadat marad
-- FAILED   : többszöri sikertelen ellenőrzés – karanténban marad, soha nem nyilvános
-- SKIPPED  : fejlesztői mód (AV_MODE=off) – élesben tiltott
ALTER TABLE files ADD COLUMN scan_status text NOT NULL DEFAULT 'PENDING'
  CHECK (scan_status IN ('PENDING','CLEAN','INFECTED','FAILED','SKIPPED'));
ALTER TABLE files ADD COLUMN scan_engine text;
ALTER TABLE files ADD COLUMN scan_signature text;
ALTER TABLE files ADD COLUMN scan_attempts int NOT NULL DEFAULT 0;
ALTER TABLE files ADD COLUMN scanned_at timestamptz;
ALTER TABLE files ADD COLUMN quarantined boolean NOT NULL DEFAULT false;
-- A 5.0-ban feltöltött fájlokat senki nem ellenőrizte: újraellenőrzésre jelöljük őket (a régi helyükön maradnak,
-- de amíg az ellenőrzés le nem fut, nem tölthetők le). Az ADD COLUMN alapértéke ezt már megadja (PENDING).
CREATE INDEX files_scan_pending ON files(scan_status, scan_attempts) WHERE scan_status = 'PENDING';

-- ---------- 2. Web push feliratkozások (kifejezett hozzájárulással) ----------
CREATE TABLE push_subscriptions (
  id           bigserial PRIMARY KEY,
  user_id      uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  endpoint     text NOT NULL UNIQUE,
  p256dh       text NOT NULL,
  auth         text NOT NULL,
  user_agent   text,
  consent_at   timestamptz NOT NULL,           -- a felhasználó kifejezett hozzájárulásának ideje
  consent_text text NOT NULL,                  -- a hozzájáruláskor megjelenített szöveg (verzió)
  created_at   timestamptz NOT NULL DEFAULT now(),
  last_ok_at   timestamptz,
  failures     int NOT NULL DEFAULT 0,
  revoked_at   timestamptz
);
CREATE INDEX ON push_subscriptions(user_id) WHERE revoked_at IS NULL;

CREATE TABLE push_deliveries (
  id          bigserial PRIMARY KEY,
  sub_id      bigint NOT NULL REFERENCES push_subscriptions(id) ON DELETE CASCADE,
  notification_id bigint,
  status      text NOT NULL CHECK (status IN ('SENT','FAILED','GONE')),
  http_status int,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ON push_deliveries(created_at);
