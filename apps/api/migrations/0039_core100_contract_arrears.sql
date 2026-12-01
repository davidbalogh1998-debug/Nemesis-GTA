-- CORE 10.0 – elmaradt részletek: egy részlet többször is elmaradhat (minden esedékességkor új késedelmi tétel),
-- ezért a késedelmi díj egyedisége az esedékességi időponthoz kötött, nem a sorszámhoz. A befizetett részlet sorszáma továbbra is egyedi.
ALTER TABLE vehicle_contract_payments ADD COLUMN due_at timestamptz;
ALTER TABLE vehicle_contract_payments DROP CONSTRAINT vehicle_contract_payments_contract_id_kind_seq_key;
CREATE UNIQUE INDEX vehicle_contract_payments_paid_seq ON vehicle_contract_payments (contract_id, seq) WHERE kind = 'RESZLET';
CREATE UNIQUE INDEX vehicle_contract_payments_late_due ON vehicle_contract_payments (contract_id, due_at) WHERE kind = 'KESEDELMI_DIJ';
