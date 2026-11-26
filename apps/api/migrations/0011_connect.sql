-- CORE 5.0 – NEMESIS CONNECT: független közösségi platform (chat, hang, közösség, ügyfélszolgálat, interjú, moderáció).
-- A meglévő users / sessions / roles rendszerre épül – NINCS párhuzamos felhasználói rendszer. Nem töröl meglévő adatot.

CREATE TABLE connect_counters (prefix text PRIMARY KEY, n bigint NOT NULL DEFAULT 0);
CREATE OR REPLACE FUNCTION cx_next_id(p text, pad int DEFAULT 6) RETURNS text AS $$
DECLARE v bigint;
BEGIN
  INSERT INTO connect_counters(prefix, n) VALUES (p, 1) ON CONFLICT (prefix) DO UPDATE SET n = connect_counters.n + 1 RETURNING n INTO v;
  RETURN p || '-' || lpad(v::text, pad, '0');
END $$ LANGUAGE plpgsql;

-- ===================== profil, rangok, jelvények =====================
CREATE TABLE community_ranks (
  id        serial PRIMARY KEY,
  code      text NOT NULL UNIQUE,
  name      text NOT NULL,
  level     int NOT NULL CHECK (level BETWEEN 0 AND 100),
  color     text NOT NULL DEFAULT '#d8ad56',
  active    boolean NOT NULL DEFAULT true
);
INSERT INTO community_ranks(code, name, level, color) VALUES
  ('UJONC','Újonc',0,'#8a909c'),('TAG','Tag',10,'#d3d6dc'),('TORZSTAG','Törzstag',20,'#3ddc84'),('VETERAN','Veterán',30,'#4d8dff'),('LEGENDA','Legenda',50,'#f2d184');

CREATE TABLE files (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_user_id uuid NOT NULL REFERENCES users(id),
  purpose       text NOT NULL CHECK (purpose IN ('CHAT','AVATAR','COVER','TICKET','POST')),
  original_name text NOT NULL,
  mime          text NOT NULL,
  kind          text NOT NULL CHECK (kind IN ('IMAGE','VIDEO','FILE')),
  size          bigint NOT NULL CHECK (size > 0),
  sha256        text NOT NULL,
  storage_key   text NOT NULL UNIQUE,
  width         int, height int,
  created_at    timestamptz NOT NULL DEFAULT now(),
  deleted_at    timestamptz
);
CREATE INDEX ON files(owner_user_id);

CREATE TABLE user_profiles (
  user_id        uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  display_name   text,
  bio            text NOT NULL DEFAULT '',
  avatar_file_id uuid REFERENCES files(id),
  cover_file_id  uuid REFERENCES files(id),
  status_mode    text NOT NULL DEFAULT 'ONLINE' CHECK (status_mode IN ('ONLINE','BUSY','INVISIBLE')),
  status_text    text NOT NULL DEFAULT '',
  community_rank_id int REFERENCES community_ranks(id),
  privacy        jsonb NOT NULL DEFAULT '{"dm":"EVERYONE","friendRequests":"EVERYONE","showOnline":true}',
  notify         jsonb NOT NULL DEFAULT '{"dm":true,"mentions":true,"friends":true,"tickets":true,"events":true,"sound":true}',
  updated_at     timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE badges (code text PRIMARY KEY, name text NOT NULL, description text NOT NULL DEFAULT '', icon text NOT NULL DEFAULT 'star', color text NOT NULL DEFAULT '#d8ad56');
INSERT INTO badges(code, name, description, icon) VALUES
  ('ALAPITO','Alapító tag','A NEMESIS első közösségi tagjai közé tartozik.','crown'),
  ('SEGITO','Segítőkész','Rendszeresen segít az új játékosoknak.','heart'),
  ('HIBAVADASZ','Hibavadász','Elfogadott hibajelentést küldött.','target'),
  ('ESEMENYSZERVEZO','Eseményszervező','Közösségi eseményt szervezett.','flag');
CREATE TABLE user_badges (
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  badge_code text NOT NULL REFERENCES badges(code),
  granted_by uuid REFERENCES users(id), reason text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, badge_code)
);

-- ===================== barátok, tiltások =====================
CREATE TABLE friendships (
  id           bigserial PRIMARY KEY,
  requester_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  addressee_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  status       text NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING','ACCEPTED','DECLINED')),
  created_at   timestamptz NOT NULL DEFAULT now(),
  responded_at timestamptz,
  CHECK (requester_id <> addressee_id)
);
CREATE UNIQUE INDEX friendships_pair ON friendships (LEAST(requester_id, addressee_id), GREATEST(requester_id, addressee_id));
CREATE TABLE user_blocks (
  blocker_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  blocked_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (blocker_id, blocked_id), CHECK (blocker_id <> blocked_id)
);

-- ===================== csatornák és üzenetek =====================
CREATE TABLE chat_categories (
  id         serial PRIMARY KEY,
  name       text NOT NULL,
  scope      text NOT NULL DEFAULT 'OOC' CHECK (scope IN ('OOC','IC')),
  owner_type text NOT NULL DEFAULT 'COMMUNITY' CHECK (owner_type IN ('COMMUNITY','INSTITUTION','BUSINESS','GROUP')),
  owner_ref  text,
  position   int NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (owner_type, owner_ref, name)
);
CREATE TABLE chat_channels (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  public_id     text NOT NULL UNIQUE,
  kind          text NOT NULL CHECK (kind IN ('TEXT','ANNOUNCEMENT','DM','GROUP_DM')),
  scope         text NOT NULL DEFAULT 'OOC' CHECK (scope IN ('OOC','IC')),
  visibility    text NOT NULL DEFAULT 'PUBLIC' CHECK (visibility IN ('PUBLIC','PRIVATE')),
  category_id   int REFERENCES chat_categories(id),
  name          text NOT NULL,
  topic         text NOT NULL DEFAULT '',
  owner_type    text NOT NULL DEFAULT 'COMMUNITY' CHECK (owner_type IN ('COMMUNITY','INSTITUTION','BUSINESS','GROUP','DIRECT')),
  owner_ref     text,
  min_rank_level int NOT NULL DEFAULT 0,
  required_perm text,                -- OOC jogosultság (roles.ts), pl. whitelist.review
  write_perm    text,                -- írási jog (pl. közleménycsatorna: faction.manage / connect.manage)
  required_role_min text,            -- OOC szerepkör-küszöb (pl. MODERATOR)
  slow_mode_sec int NOT NULL DEFAULT 0 CHECK (slow_mode_sec BETWEEN 0 AND 3600),
  retention_days int CHECK (retention_days IS NULL OR retention_days > 0),
  position      int NOT NULL DEFAULT 0,
  dm_key        text UNIQUE,         -- privát beszélgetés: rendezett résztvevő-azonosítók
  archived      boolean NOT NULL DEFAULT false,
  created_by    uuid REFERENCES users(id),
  created_at    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ON chat_channels(owner_type, owner_ref);
CREATE TABLE channel_members (
  channel_id   uuid NOT NULL REFERENCES chat_channels(id) ON DELETE CASCADE,
  user_id      uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  character_id uuid REFERENCES characters(id),
  role         text NOT NULL DEFAULT 'MEMBER' CHECK (role IN ('MEMBER','MOD','OWNER')),
  joined_at    timestamptz NOT NULL DEFAULT now(),
  left_at      timestamptz,
  PRIMARY KEY (channel_id, user_id)
);
CREATE INDEX ON channel_members(user_id);

CREATE TABLE messages (
  id            bigserial PRIMARY KEY,
  channel_id    uuid NOT NULL REFERENCES chat_channels(id),
  author_user_id uuid NOT NULL REFERENCES users(id),
  author_character_id uuid REFERENCES characters(id),     -- IC csatornában kötelező: a karakter a szerző, nem a fiók
  client_msg_id text NOT NULL,                             -- kliens oldali egyedi azonosító: duplikáció ellen
  reply_to      bigint REFERENCES messages(id),
  kind          text NOT NULL DEFAULT 'TEXT' CHECK (kind IN ('TEXT','SYSTEM')),
  content       text NOT NULL DEFAULT '',
  attachments   jsonb NOT NULL DEFAULT '[]',
  mentions      uuid[] NOT NULL DEFAULT '{}',
  search        tsvector GENERATED ALWAYS AS (to_tsvector('simple', coalesce(content, ''))) STORED,
  edited_at     timestamptz,
  deleted_at    timestamptz,
  deleted_by    uuid REFERENCES users(id),
  pinned_at     timestamptz,
  pinned_by     uuid REFERENCES users(id),
  created_at    timestamptz NOT NULL DEFAULT now(),
  UNIQUE (author_user_id, client_msg_id)
);
CREATE INDEX ON messages(channel_id, id);
CREATE INDEX messages_search ON messages USING gin(search);
CREATE TABLE message_reactions (
  message_id bigint NOT NULL REFERENCES messages(id) ON DELETE CASCADE,
  user_id    uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  emoji      text NOT NULL CHECK (length(emoji) BETWEEN 1 AND 16),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (message_id, user_id, emoji)
);
CREATE TABLE read_states (
  channel_id   uuid NOT NULL REFERENCES chat_channels(id) ON DELETE CASCADE,
  user_id      uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  last_read_id bigint NOT NULL DEFAULT 0,
  updated_at   timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (channel_id, user_id)
);
CREATE TABLE notifications (
  id         bigserial PRIMARY KEY,
  user_id    uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind       text NOT NULL,
  title      text NOT NULL,
  body       text NOT NULL DEFAULT '',
  link       text,
  data       jsonb NOT NULL DEFAULT '{}',
  read_at    timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ON notifications(user_id, id DESC);

-- ===================== közösség: bejegyzések, csoportok, események =====================
CREATE TABLE community_groups (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  public_id   text NOT NULL UNIQUE,
  name        text NOT NULL,
  description text NOT NULL DEFAULT '',
  visibility  text NOT NULL DEFAULT 'PUBLIC' CHECK (visibility IN ('PUBLIC','PRIVATE')),
  owner_user_id uuid NOT NULL REFERENCES users(id),
  channel_id  uuid REFERENCES chat_channels(id),
  created_at  timestamptz NOT NULL DEFAULT now(),
  archived    boolean NOT NULL DEFAULT false
);
CREATE TABLE group_members (
  group_id uuid NOT NULL REFERENCES community_groups(id) ON DELETE CASCADE,
  user_id  uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role     text NOT NULL DEFAULT 'MEMBER' CHECK (role IN ('MEMBER','ADMIN','OWNER')),
  status   text NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE','PENDING')),
  joined_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (group_id, user_id)
);
CREATE TABLE posts (
  id          bigserial PRIMARY KEY,
  author_user_id uuid NOT NULL REFERENCES users(id),
  group_id    uuid REFERENCES community_groups(id),
  visibility  text NOT NULL DEFAULT 'PUBLIC' CHECK (visibility IN ('PUBLIC','FRIENDS','GROUP')),
  content     text NOT NULL,
  attachments jsonb NOT NULL DEFAULT '[]',
  created_at  timestamptz NOT NULL DEFAULT now(),
  edited_at   timestamptz,
  deleted_at  timestamptz,
  deleted_by  uuid REFERENCES users(id)
);
CREATE INDEX ON posts(created_at DESC);
CREATE TABLE post_comments (
  id         bigserial PRIMARY KEY,
  post_id    bigint NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
  author_user_id uuid NOT NULL REFERENCES users(id),
  content    text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz
);
CREATE TABLE post_reactions (
  post_id bigint NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  emoji   text NOT NULL,
  PRIMARY KEY (post_id, user_id, emoji)
);
CREATE TABLE community_events (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  public_id   text NOT NULL UNIQUE,
  title       text NOT NULL,
  description text NOT NULL DEFAULT '',
  starts_at   timestamptz NOT NULL,
  ends_at     timestamptz,
  location    text NOT NULL DEFAULT '',
  scope       text NOT NULL DEFAULT 'OOC' CHECK (scope IN ('OOC','IC')),
  owner_type  text NOT NULL DEFAULT 'COMMUNITY' CHECK (owner_type IN ('COMMUNITY','INSTITUTION','BUSINESS','GROUP')),
  owner_ref   text,
  capacity    int CHECK (capacity IS NULL OR capacity > 0),
  created_by  uuid NOT NULL REFERENCES users(id),
  cancelled_at timestamptz,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE event_rsvps (
  event_id uuid NOT NULL REFERENCES community_events(id) ON DELETE CASCADE,
  user_id  uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  status   text NOT NULL CHECK (status IN ('GOING','MAYBE','NOT_GOING')),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (event_id, user_id)
);

-- ===================== hang (LiveKit SFU – a média NEM megy át az API-n) =====================
CREATE TABLE voice_rooms (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  public_id   text NOT NULL UNIQUE,
  name        text NOT NULL,
  kind        text NOT NULL CHECK (kind IN ('PUBLIC','PRIVATE','FACTION','INTERVIEW','CALL')),
  scope       text NOT NULL DEFAULT 'OOC' CHECK (scope IN ('OOC','IC')),
  owner_type  text NOT NULL DEFAULT 'COMMUNITY' CHECK (owner_type IN ('COMMUNITY','INSTITUTION','BUSINESS','GROUP','DIRECT','INTERVIEW')),
  owner_ref   text,
  category_id int REFERENCES chat_categories(id),
  max_participants int NOT NULL DEFAULT 25 CHECK (max_participants BETWEEN 2 AND 200),
  allow_video boolean NOT NULL DEFAULT true,
  allow_screen boolean NOT NULL DEFAULT true,
  min_rank_level int NOT NULL DEFAULT 0,
  required_perm text,
  speak_perm  text,
  call_key    text UNIQUE,
  archived    boolean NOT NULL DEFAULT false,
  created_by  uuid REFERENCES users(id),
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE voice_room_members (
  room_id uuid NOT NULL REFERENCES voice_rooms(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  PRIMARY KEY (room_id, user_id)
);
CREATE TABLE voice_sessions (                  -- tokenkiadás / csatlakozás nyoma (terhelés-statisztika); hang- vagy képanyagot NEM tárol
  id         bigserial PRIMARY KEY,
  room_id    uuid NOT NULL REFERENCES voice_rooms(id) ON DELETE CASCADE,
  user_id    uuid NOT NULL REFERENCES users(id),
  identity   text NOT NULL,
  issued_at  timestamptz NOT NULL DEFAULT now(),
  left_at    timestamptz
);
CREATE INDEX ON voice_sessions(room_id, issued_at DESC);
CREATE TABLE voice_calls (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  public_id   text NOT NULL UNIQUE,
  room_id     uuid NOT NULL REFERENCES voice_rooms(id),
  caller_id   uuid NOT NULL REFERENCES users(id),
  video       boolean NOT NULL DEFAULT false,
  status      text NOT NULL DEFAULT 'RINGING' CHECK (status IN ('RINGING','ACTIVE','ENDED','DECLINED','MISSED')),
  created_at  timestamptz NOT NULL DEFAULT now(),
  ended_at    timestamptz
);
CREATE TABLE voice_call_participants (
  call_id uuid NOT NULL REFERENCES voice_calls(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES users(id),
  status  text NOT NULL DEFAULT 'INVITED' CHECK (status IN ('INVITED','ACCEPTED','DECLINED','LEFT')),
  PRIMARY KEY (call_id, user_id)
);

-- ===================== ügyfélszolgálat =====================
CREATE TABLE tickets (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  public_id   text NOT NULL UNIQUE,
  user_id     uuid NOT NULL REFERENCES users(id),
  category    text NOT NULL CHECK (category IN ('BUG','COMPLAINT','PLAYER_REPORT','BAN_APPEAL','TECH','WHITELIST','ADMIN_HELP')),
  subject     text NOT NULL,
  priority    text NOT NULL DEFAULT 'NORMAL' CHECK (priority IN ('LOW','NORMAL','HIGH','URGENT')),
  status      text NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN','IN_PROGRESS','WAITING_USER','RESOLVED','CLOSED')),
  sensitive   boolean NOT NULL DEFAULT false,
  assignee_id uuid REFERENCES users(id),
  reported_user_id uuid REFERENCES users(id),
  first_response_at timestamptz,
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now(),
  closed_at   timestamptz
);
CREATE INDEX ON tickets(status, priority);
CREATE INDEX ON tickets(user_id);
CREATE TABLE ticket_messages (
  id          bigserial PRIMARY KEY,
  ticket_id   uuid NOT NULL REFERENCES tickets(id) ON DELETE CASCADE,
  author_id   uuid NOT NULL REFERENCES users(id),
  content     text NOT NULL,
  internal    boolean NOT NULL DEFAULT false,      -- belső jegyzet: a bejelentő NEM látja
  attachments jsonb NOT NULL DEFAULT '[]',
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE ticket_events (
  id         bigserial PRIMARY KEY,
  ticket_id  uuid NOT NULL REFERENCES tickets(id) ON DELETE CASCADE,
  actor_id   uuid REFERENCES users(id),
  kind       text NOT NULL,
  data       jsonb NOT NULL DEFAULT '{}',
  created_at timestamptz NOT NULL DEFAULT now()
);

-- ===================== whitelist-interjúközpont =====================
CREATE TABLE interview_slots (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  public_id      text NOT NULL UNIQUE,
  interviewer_id uuid NOT NULL REFERENCES users(id),
  starts_at      timestamptz NOT NULL,
  duration_min   int NOT NULL DEFAULT 20 CHECK (duration_min BETWEEN 5 AND 120),
  status         text NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN','BOOKED','CANCELLED','DONE')),
  application_id uuid REFERENCES whitelist_applications(id),
  interview_id   uuid REFERENCES interviews(id),
  created_at     timestamptz NOT NULL DEFAULT now(),
  UNIQUE (interviewer_id, starts_at)
);
CREATE UNIQUE INDEX interview_slots_one_booking ON interview_slots(application_id) WHERE status = 'BOOKED';
ALTER TABLE interviews ADD COLUMN slot_id uuid REFERENCES interview_slots(id);
ALTER TABLE interviews ADD COLUMN voice_room_id uuid REFERENCES voice_rooms(id);
ALTER TABLE interviews ADD COLUMN waiting_since timestamptz;
ALTER TABLE interviews ADD COLUMN scores jsonb NOT NULL DEFAULT '{}';

-- ===================== moderáció =====================
CREATE TABLE moderation_actions (
  id          bigserial PRIMARY KEY,
  public_id   text NOT NULL UNIQUE,
  target_user_id uuid NOT NULL REFERENCES users(id),
  kind        text NOT NULL CHECK (kind IN ('WARN','MUTE','RESTRICT','CHAT_BAN','MESSAGE_DELETE','KICK')),
  channel_id  uuid REFERENCES chat_channels(id),
  reason      text NOT NULL,
  expires_at  timestamptz,
  actor_id    uuid NOT NULL REFERENCES users(id),
  revoked_at  timestamptz,
  revoked_by  uuid REFERENCES users(id),
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ON moderation_actions(target_user_id, kind);
CREATE TABLE reports (
  id          bigserial PRIMARY KEY,
  public_id   text NOT NULL UNIQUE,
  reporter_id uuid NOT NULL REFERENCES users(id),
  target_user_id uuid REFERENCES users(id),
  message_id  bigint REFERENCES messages(id),
  post_id     bigint REFERENCES posts(id),
  category    text NOT NULL CHECK (category IN ('SPAM','HARASSMENT','HATE','CHEATING','ILLEGAL','OTHER')),
  reason      text NOT NULL,
  snapshot    jsonb NOT NULL DEFAULT '{}',          -- a jelentett tartalom pillanatképe (a jelentő által látott üzenet)
  status      text NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN','REVIEWING','ACTIONED','DISMISSED')),
  handled_by  uuid REFERENCES users(id),
  handled_at  timestamptz,
  note        text,
  created_at  timestamptz NOT NULL DEFAULT now()
);
-- privát beszélgetéshez CSAK jóváhagyott, indokolt, időkorlátos vizsgálattal lehet hozzáférni (négy szem elve)
CREATE TABLE dm_investigations (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  public_id   text NOT NULL UNIQUE,
  channel_id  uuid NOT NULL REFERENCES chat_channels(id),
  report_id   bigint REFERENCES reports(id),
  requester_id uuid NOT NULL REFERENCES users(id),
  reason      text NOT NULL,
  status      text NOT NULL DEFAULT 'REQUESTED' CHECK (status IN ('REQUESTED','APPROVED','DENIED','EXPIRED')),
  approver_id uuid REFERENCES users(id),
  decided_at  timestamptz,
  expires_at  timestamptz,
  created_at  timestamptz NOT NULL DEFAULT now(),
  CHECK (approver_id IS NULL OR approver_id <> requester_id)
);
CREATE TABLE moderation_log (
  id         bigserial PRIMARY KEY,
  actor_id   uuid REFERENCES users(id),
  action     text NOT NULL,
  target_type text, target_id text,
  data       jsonb NOT NULL DEFAULT '{}',
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE OR REPLACE FUNCTION moderation_log_append_only() RETURNS trigger AS $$
BEGIN RAISE EXCEPTION 'A moderációs napló nem módosítható és nem törölhető.' USING ERRCODE = 'check_violation'; END $$ LANGUAGE plpgsql;
CREATE TRIGGER moderation_log_no_edit BEFORE UPDATE OR DELETE ON moderation_log FOR EACH ROW EXECUTE FUNCTION moderation_log_append_only();

-- ===================== kiinduló közösségi tér =====================
INSERT INTO chat_categories(name, scope, position) VALUES ('NEMESIS Közösség','OOC',0), ('Segítség és információ','OOC',1), ('Budapest (IC)','IC',2);
INSERT INTO chat_channels(public_id, kind, scope, visibility, category_id, name, topic, position, write_perm) VALUES
  ('CH-000001','ANNOUNCEMENT','OOC','PUBLIC',(SELECT id FROM chat_categories WHERE name='NEMESIS Közösség'),'szerverhírek','Hivatalos NEMESIS hírek és frissítések',0,'connect.manage'),
  ('CH-000002','TEXT','OOC','PUBLIC',(SELECT id FROM chat_categories WHERE name='NEMESIS Közösség'),'általános','Közösségi beszélgetés (OOC)',1,NULL),
  ('CH-000003','TEXT','OOC','PUBLIC',(SELECT id FROM chat_categories WHERE name='Segítség és információ'),'segítségkérés','Kérdések és segítség új játékosoknak',0,NULL),
  ('CH-000004','ANNOUNCEMENT','OOC','PUBLIC',(SELECT id FROM chat_categories WHERE name='Segítség és információ'),'szabályzat','A NEMESIS RP szabályzata',1,'connect.manage'),
  ('CH-000005','TEXT','OOC','PUBLIC',(SELECT id FROM chat_categories WHERE name='Segítség és információ'),'hibajelentés','Rövid hibajelzések – részletes jelentés: Támogatás',2,NULL),
  ('CH-000006','TEXT','IC','PUBLIC',(SELECT id FROM chat_categories WHERE name='Budapest (IC)'),'városi-hírek','Játékbeli közösségi hírfal – karakterként írsz',0,NULL);
UPDATE connect_counters SET n = 6 WHERE prefix = 'CH';
INSERT INTO connect_counters(prefix, n) VALUES ('CH', 6) ON CONFLICT (prefix) DO UPDATE SET n = 6;
INSERT INTO voice_rooms(public_id, name, kind, scope, category_id, max_participants) VALUES
  ('VR-000001','Közösségi társalgó','PUBLIC','OOC',(SELECT id FROM chat_categories WHERE name='NEMESIS Közösség'),50),
  ('VR-000002','Segítségnyújtás','PUBLIC','OOC',(SELECT id FROM chat_categories WHERE name='Segítség és információ'),25);
INSERT INTO connect_counters(prefix, n) VALUES ('VR', 2);
