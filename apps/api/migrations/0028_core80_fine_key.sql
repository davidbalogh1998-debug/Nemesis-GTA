-- CORE 8.0: a közlekedési bírság idempotenciája indexelt, egyedi kulccsal (a korábbi „[kulcs]” szövegjelölés
-- index nélküli LIKE-kereséssel járt, ami a bírságtábla növekedésével lassult). A 4.0 bírságok kulcs nélküliek maradnak.
ALTER TABLE fines ADD COLUMN idempotency_key text;
CREATE UNIQUE INDEX fines_idempotency_key_uq ON fines (idempotency_key) WHERE idempotency_key IS NOT NULL;
