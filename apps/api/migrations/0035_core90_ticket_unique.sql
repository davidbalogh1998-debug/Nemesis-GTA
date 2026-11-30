-- CORE 9.0 javító migráció: a buszjegy és a főkönyvi tétel 1:1 (a terheléses teszt párhuzamos, azonos kulcsú kéréseinél
-- egy fizetéshez két jegysor keletkezhetett – pénz nem duplikálódott). A meglévő többletsorok (csak érvényesítetlenek) törlése,
-- majd egyedi index. Az érvényesített jegyet nem töröljük.
DELETE FROM bus_tickets t USING bus_tickets k
  WHERE t.entry_id = k.entry_id AND t.entry_id IS NOT NULL AND t.validated_at IS NULL AND (k.validated_at IS NOT NULL OR k.id < t.id);
CREATE UNIQUE INDEX IF NOT EXISTS bus_tickets_entry_uq ON bus_tickets(entry_id) WHERE entry_id IS NOT NULL;
