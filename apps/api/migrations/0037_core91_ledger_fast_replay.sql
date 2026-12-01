-- CORE 9.1 – főkönyvi lánczár rövidítése az integritás gyengítése nélkül:
--  * a már könyvelt (visszajátszott) idempotens kérés a globális lánczár NÉLKÜL tér vissza (eddig a teljes sorban várt);
--  * a könyvelési logika, a hash-lánc, a sorzárak sorrendje és a zár alatti ellenőrzés bitre azonos a 0030-cal.
-- A 0030 nem módosul (alkalmazott, ellenőrzőösszeggel védett migráció); ez a függvény új változata.
CREATE OR REPLACE FUNCTION ledger_post(
  p_id uuid, p_key text, p_req text, p_type text, p_reason text, p_actor_user uuid, p_actor_char uuid, p_meta jsonb,
  p_accounts uuid[], p_amounts bigint[],
  p_stock_site uuid DEFAULT NULL, p_stock_item text DEFAULT NULL, p_stock_qty bigint DEFAULT NULL,
  p_stock_reason text DEFAULT NULL, p_stock_ref_type text DEFAULT NULL, p_stock_ref_id text DEFAULT NULL, p_stock_actor uuid DEFAULT NULL
) RETURNS jsonb AS $$
DECLARE
  ex journal_entries%ROWTYPE; a record; st record; prev text; ts timestamptz; h text; ln text; sq bigint; n int := 0;
  c0 timestamptz := clock_timestamp(); c1 timestamptz; c2 timestamptz; c3 timestamptz;
BEGIN
  -- CORE 9.1: gyors visszajátszás a globális lánczár NÉLKÜL. Ha a kulcs már véglegesen könyvelve van, a bejegyzés nem változhat
  -- (csak bővíthető napló), így zár nélkül is biztonságosan visszaadható. Ha még nincs, a lenti, ZÁR ALATTI ellenőrzés dönt
  -- (párhuzamos azonos kulcsú kéréseknél pontosan egy könyvelés jön létre – a viselkedés változatlan).
  SELECT * INTO ex FROM journal_entries WHERE idempotency_key = p_key;
  IF FOUND THEN
    IF ex.request_hash <> p_req THEN RAISE EXCEPTION 'IDEMPOTENCY_MISMATCH' USING ERRCODE = 'NL001'; END IF;
    RETURN jsonb_build_object('timing', jsonb_build_object('chainWaitMs', 0, 'rowWaitMs', 0, 'workMs', round(extract(epoch FROM clock_timestamp() - c0) * 1000, 3), 'fastReplay', true), 'replayed', true, 'id', ex.id, 'seq', ex.seq::text, 'hash', ex.hash, 'type', ex.type, 'reason', ex.reason,
      'createdAt', to_char(ex.created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
      'postings', (SELECT jsonb_agg(jsonb_build_object('accountId', account_id, 'amount', amount::text, 'balanceAfter', balance_after::text) ORDER BY id) FROM postings WHERE entry_id = ex.id));
  END IF;
  PERFORM pg_advisory_xact_lock(727002);
  c1 := clock_timestamp();
  SELECT * INTO ex FROM journal_entries WHERE idempotency_key = p_key;
  IF FOUND THEN
    IF ex.request_hash <> p_req THEN RAISE EXCEPTION 'IDEMPOTENCY_MISMATCH' USING ERRCODE = 'NL001'; END IF;
    RETURN jsonb_build_object('timing', jsonb_build_object('chainWaitMs', round(extract(epoch FROM c1 - c0) * 1000, 3), 'rowWaitMs', 0, 'workMs', round(extract(epoch FROM clock_timestamp() - c1) * 1000, 3)), 'replayed', true, 'id', ex.id, 'seq', ex.seq::text, 'hash', ex.hash, 'type', ex.type, 'reason', ex.reason,
      'createdAt', to_char(ex.created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
      'postings', (SELECT jsonb_agg(jsonb_build_object('accountId', account_id, 'amount', amount::text, 'balanceAfter', balance_after::text) ORDER BY id) FROM postings WHERE entry_id = ex.id));
  END IF;

  IF p_stock_site IS NOT NULL THEN
    UPDATE stock SET quantity = quantity - p_stock_qty, updated_at = now()
      WHERE site_id = p_stock_site AND item_code = p_stock_item AND quantity >= p_stock_qty
      RETURNING quantity, avg_cost INTO st;
    IF NOT FOUND THEN RAISE EXCEPTION 'INSUFFICIENT_STOCK' USING ERRCODE = 'NL003'; END IF;
    INSERT INTO stock_movements(site_id, item_code, delta, balance_after, reason, ref_type, ref_id, unit_cost, actor_user_id)
      VALUES (p_stock_site, p_stock_item, -p_stock_qty, st.quantity, p_stock_reason, p_stock_ref_type, p_stock_ref_id, st.avg_cost, p_stock_actor);
  END IF;

  c2 := clock_timestamp();
  FOR a IN SELECT la.id, la.balance, la.allow_negative, la.frozen, la.name, v.amt
           FROM unnest(p_accounts, p_amounts) AS v(id, amt) JOIN ledger_accounts la ON la.id = v.id
           ORDER BY la.id FOR UPDATE OF la LOOP
    n := n + 1;
    IF a.frozen AND p_type <> 'ADJUSTMENT' THEN RAISE EXCEPTION 'ACCOUNT_FROZEN|%', a.name USING ERRCODE = 'NL004'; END IF;
    IF a.balance + a.amt < 0 AND NOT a.allow_negative THEN RAISE EXCEPTION 'INSUFFICIENT_FUNDS|%|%', a.name, a.id USING ERRCODE = 'NL002'; END IF;
  END LOOP;
  IF n <> coalesce(array_length(p_accounts, 1), 0) THEN RAISE EXCEPTION 'ACCOUNT_NOT_FOUND' USING ERRCODE = 'NL005'; END IF;
  c3 := clock_timestamp();

  SELECT hash INTO prev FROM journal_entries ORDER BY seq DESC LIMIT 1;
  prev := coalesce(prev, 'GENESIS');
  ts := date_trunc('milliseconds', clock_timestamp());
  SELECT string_agg(v.id::text || ':' || v.amt::text, ',' ORDER BY v.id::text COLLATE "C") INTO ln FROM unnest(p_accounts, p_amounts) AS v(id, amt);
  h := encode(sha256(convert_to(prev || '|' || p_id::text || '|' || p_key || '|' || p_type || '|' || p_reason || '|' ||
       to_char(ts AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') || '|' || ln, 'UTF8')), 'hex');
  INSERT INTO journal_entries(id, idempotency_key, request_hash, type, reason, actor_user_id, actor_character_id, metadata, prev_hash, hash, created_at)
    VALUES (p_id, p_key, p_req, p_type, p_reason, p_actor_user, p_actor_char, coalesce(p_meta, '{}'::jsonb), prev, h, ts) RETURNING seq INTO sq;
  INSERT INTO postings(entry_id, account_id, amount, balance_after)
    SELECT p_id, la.id, v.amt, la.balance + v.amt FROM unnest(p_accounts, p_amounts) WITH ORDINALITY AS v(id, amt, o) JOIN ledger_accounts la ON la.id = v.id ORDER BY v.o;
  UPDATE ledger_accounts la SET balance = la.balance + v.amt FROM unnest(p_accounts, p_amounts) AS v(id, amt) WHERE la.id = v.id;
  RETURN jsonb_build_object('timing', jsonb_build_object('chainWaitMs', round(extract(epoch FROM c1 - c0) * 1000, 3), 'stockMs', round(extract(epoch FROM c2 - c1) * 1000, 3),
      'rowWaitMs', round(extract(epoch FROM c3 - c2) * 1000, 3), 'workMs', round(extract(epoch FROM clock_timestamp() - c3) * 1000, 3)), 'replayed', false, 'id', p_id, 'seq', sq::text, 'hash', h, 'type', p_type, 'reason', p_reason,
    'createdAt', to_char(ts AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
    'postings', (SELECT jsonb_agg(jsonb_build_object('accountId', account_id, 'amount', amount::text, 'balanceAfter', balance_after::text) ORDER BY id) FROM postings WHERE entry_id = p_id));
END $$ LANGUAGE plpgsql;
