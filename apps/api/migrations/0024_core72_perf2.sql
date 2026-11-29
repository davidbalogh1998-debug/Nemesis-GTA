-- CORE 7.2 – Connect olvasatlan-számlálás: fedő részleges index (index-only scan, kupac-olvasás nélkül)
CREATE INDEX IF NOT EXISTS messages_unread_cover_idx ON messages (channel_id, id) INCLUDE (author_user_id, mentions) WHERE deleted_at IS NULL;
