-- CORE 7.2 – a 7.1-es terhelési visszaesés kivizsgálása alapján (TELJESITMENY_8.0 / CORE72_JAVITASI_JELENTES)
-- A telefonos szálak listája a tagságot szám szerint keresi; index nélkül a tábla méretével lineárisan lassult.
CREATE INDEX IF NOT EXISTS phone_thread_members_number_active_idx ON phone_thread_members (number, thread_id) WHERE left_at IS NULL;
-- csatornalista: szervezeti csatornák tulajdonos szerint (a nem-tag szervezetek csatornái SQL-ben szűrve)
CREATE INDEX IF NOT EXISTS chat_channels_owner_idx ON chat_channels (owner_type, owner_ref);
