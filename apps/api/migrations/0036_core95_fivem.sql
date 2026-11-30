-- CORE 9.5 FIVEM PREVIEW – FiveM fejlesztői tesztszerver-adapter.
-- A FiveM csak fejlesztői tesztplatform (a végcél GTA VI). Nincs párhuzamos gazdaság- vagy karakterrendszer: ezek a táblák csak
-- a játékmenet-kapcsolat állapotát tárolják (fiókpárosítás, munkamenet, pozíció, tesztüzemanyag-szint, útvonal-ellenőrzés).
-- Minden pénz-, tárgy- és tulajdonváltozás a meglévő főkönyvön és szolgáltatásokon megy át.

-- új bridge-kliens mód: FIVEM_DEV (csak FIVEM_PREVIEW=on, nem éles környezet és megjelölt FiveM-tesztadatbázis mellett)
ALTER TABLE bridge_clients DROP CONSTRAINT IF EXISTS bridge_clients_mode_check;
ALTER TABLE bridge_clients ADD CONSTRAINT bridge_clients_mode_check CHECK (mode IN ('MOCK', 'LIVE', 'FIVEM_DEV'));

-- A FiveM-tesztadatbázis jelölője. Csak a scripts/fivem/init-dev-db.sh tölti ki, KIZÁRÓLAG a külön tesztadatbázisban.
-- Ha üres, a FiveM-végpontok semmilyen adathoz nem férnek hozzá (így a fő/éles adatbázison a FiveM-adapter nem működik).
CREATE TABLE fivem_dev_db (
  id         int PRIMARY KEY CHECK (id = 1),
  marker     text NOT NULL CHECK (marker = 'NEMESIS-FIVEM-DEV'),
  created_at timestamptz NOT NULL DEFAULT now(),
  note       text
);

-- rövid élettartamú, egyszer használatos párosítókód (a webes fiókban generálva; csak a hash-e tárolt)
CREATE TABLE fivem_pair_codes (
  id         bigserial PRIMARY KEY,
  user_id    uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  code_hash  text NOT NULL UNIQUE,
  expires_at timestamptz NOT NULL,
  used_at    timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX fivem_pair_codes_user ON fivem_pair_codes (user_id, created_at DESC);

-- sikertelen párosítási kísérletek (brute force elleni korlát azonosítónként)
CREATE TABLE fivem_pair_attempts (
  id              bigserial PRIMARY KEY,
  identifier_hash text NOT NULL,
  ok              boolean NOT NULL,
  at              timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX fivem_pair_attempts_idx ON fivem_pair_attempts (identifier_hash, at DESC);

-- FiveM-azonosító (license:…) ↔ NEMESIS-fiók. Az azonosítót csak SHA-256 hash-ként tároljuk.
CREATE TABLE fivem_links (
  id              bigserial PRIMARY KEY,
  user_id         uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  identifier_hash text NOT NULL,
  linked_at       timestamptz NOT NULL DEFAULT now(),
  revoked_at      timestamptz,
  revoke_reason   text
);
CREATE UNIQUE INDEX fivem_links_ident_active ON fivem_links (identifier_hash) WHERE revoked_at IS NULL;
CREATE UNIQUE INDEX fivem_links_user_active ON fivem_links (user_id) WHERE revoked_at IS NULL;

-- játékmenet (egy felhasználónak egyszerre legfeljebb egy aktív)
CREATE TABLE fivem_sessions (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  client_id     uuid NOT NULL REFERENCES bridge_clients(id),
  user_id       uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  character_id  uuid REFERENCES characters(id),
  server_src    int NOT NULL,
  status        text NOT NULL DEFAULT 'CONNECTED' CHECK (status IN ('CONNECTED', 'PLAYING', 'ENDED')),
  started_at    timestamptz NOT NULL DEFAULT now(),
  last_seen_at  timestamptz NOT NULL DEFAULT now(),
  spawned_at    timestamptz,
  ended_at      timestamptz,
  end_reason    text,
  pos           jsonb,
  pos_at        timestamptz,
  flags         int NOT NULL DEFAULT 0
);
CREATE UNIQUE INDEX fivem_sessions_one_active ON fivem_sessions (user_id) WHERE status <> 'ENDED';
CREATE INDEX fivem_sessions_char ON fivem_sessions (character_id, started_at DESC);

-- utolsó ismert pozíció karakterenként (újracsatlakozáskor innen spawnol)
CREATE TABLE fivem_char_state (
  character_id uuid PRIMARY KEY REFERENCES characters(id) ON DELETE CASCADE,
  pos          jsonb NOT NULL,
  updated_at   timestamptz NOT NULL DEFAULT now()
);

-- tesztüzemanyag-szint a MEGLÉVŐ járművekhez (nem külön járműrendszer: a jármű, a tulajdon és a rendszám a vehicles táblában él)
CREATE TABLE fivem_vehicle_state (
  vehicle_id  uuid PRIMARY KEY REFERENCES vehicles(id) ON DELETE CASCADE,
  fuel_pct    numeric(5,2) NOT NULL DEFAULT 100 CHECK (fuel_pct >= 0 AND fuel_pct <= 100),
  spawned_session uuid REFERENCES fivem_sessions(id) ON DELETE SET NULL,
  pos         jsonb,
  updated_at  timestamptz NOT NULL DEFAULT now()
);

-- munkák szerveroldali útvonal-ellenőrzése (taxi / kamion): a meglévő wf_tasks feladathoz rendelt GTA V-pontok
CREATE TABLE fivem_job_routes (
  task_id     uuid PRIMARY KEY REFERENCES wf_tasks(id) ON DELETE CASCADE,
  kind        text NOT NULL CHECK (kind IN ('TAXI', 'TRUCK')),
  character_id uuid NOT NULL REFERENCES characters(id),
  points      jsonb NOT NULL,          -- [{code, label, x, y, z, r}]
  reached     jsonb NOT NULL DEFAULT '[]',   -- [{i, at, x, y, z}]
  created_at  timestamptz NOT NULL DEFAULT now()
);

-- minden FiveM-művelet idempotens (kliens + actionId): ismételt küldés ugyanazt az eredményt adja, nincs dupla jutalom
CREATE TABLE fivem_actions (
  id          bigserial PRIMARY KEY,
  client_id   uuid NOT NULL REFERENCES bridge_clients(id),
  action_id   text NOT NULL,
  session_id  uuid REFERENCES fivem_sessions(id) ON DELETE SET NULL,
  action      text NOT NULL,
  status      text NOT NULL CHECK (status IN ('OK', 'REJECTED')),
  result      jsonb,
  error       text,
  at          timestamptz NOT NULL DEFAULT now(),
  UNIQUE (client_id, action_id)
);
CREATE INDEX fivem_actions_session ON fivem_actions (session_id, id DESC);

-- gyanús események (nem hihető mozgás, idegen session, jogosulatlan kérés) – fejlesztői naplózás
CREATE TABLE fivem_flags (
  id          bigserial PRIMARY KEY,
  session_id  uuid REFERENCES fivem_sessions(id) ON DELETE SET NULL,
  kind        text NOT NULL,
  data        jsonb,
  at          timestamptz NOT NULL DEFAULT now()
);
