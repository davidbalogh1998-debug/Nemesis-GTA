-- CORE ENGINE 3.0 – további auditálhatósági védelmek (a stock_movements / shipment_events védelme a 0005-ben van).
CREATE TRIGGER trade_events_no_update BEFORE UPDATE OR DELETE ON trade_events FOR EACH ROW EXECUTE FUNCTION ledger_append_only();
CREATE TRIGGER bridge_events_no_update BEFORE UPDATE OR DELETE ON bridge_events FOR EACH ROW EXECUTE FUNCTION ledger_append_only();
CREATE TRIGGER payslips_no_delete BEFORE DELETE ON payslips FOR EACH ROW EXECUTE FUNCTION ledger_append_only();
CREATE OR REPLACE FUNCTION eco_id_immutable() RETURNS trigger AS $$
BEGIN
  IF NEW.id <> OLD.id OR NEW.public_id <> OLD.public_id THEN
    RAISE EXCEPTION 'Az azonosító nem módosítható (%).', TG_TABLE_NAME USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$ LANGUAGE plpgsql;
CREATE TRIGGER shipments_ids BEFORE UPDATE ON shipments FOR EACH ROW EXECUTE FUNCTION eco_id_immutable();
CREATE TRIGGER loans_ids BEFORE UPDATE ON loans FOR EACH ROW EXECUTE FUNCTION eco_id_immutable();
CREATE TRIGGER contracts_ids BEFORE UPDATE ON employment_contracts FOR EACH ROW EXECUTE FUNCTION eco_id_immutable();
