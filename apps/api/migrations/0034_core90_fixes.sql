-- CORE 9.0 javító migráció (a 0032/0033 már alkalmazott – checksum-védett –, ezért külön): a 0033 képzéseinek engedélytípusai,
-- a munkafolyamatok készletmozgási okkódjai és a céges flottajárművek tulajdonosi feltétele.
ALTER TABLE character_licenses DROP CONSTRAINT IF EXISTS character_licenses_type_check;
ALTER TABLE character_licenses ADD CONSTRAINT character_licenses_type_check CHECK (type IN (
  'SZEMELYI', 'JOGOSITVANY_A', 'JOGOSITVANY_B', 'JOGOSITVANY_C', 'FEGYVER', 'PILOTA', 'HAJO', 'VALLALKOZOI', 'VADASZ', 'HORGASZ', 'GEPKEZELO', 'TARGONCA',
  'MENTOS_KEPESITES', 'ORVOSI_ENGEDELY', 'RENDOR_VIZSGA', 'AUTOSZERELO_KEPESITES', 'VENDEGLATO', 'SZAKACS',
  'EPITOIPARI_KEPESITES', 'VILLANYSZERELO_KEPESITES', 'HALASZJEGY', 'VAGYONOR_IGAZOLVANY', 'INGATLAN_KEPESITES', 'BIZTOSITASI_KEPESITES', 'KONYVELOI_KEPESITES'));

-- a munkafolyamatok készletmozgásai saját okkóddal (a CORE 3.1 kódlista bővítése)
ALTER TABLE stock_movements DROP CONSTRAINT IF EXISTS stock_movements_reason_check;
ALTER TABLE stock_movements ADD CONSTRAINT stock_movements_reason_check CHECK (reason IN (
  'IMPORT', 'PRODUCTION_IN', 'PRODUCTION_OUT', 'SHIPMENT_OUT', 'SHIPMENT_IN', 'SHIPMENT_RETURN', 'SHIPMENT_LOSS', 'RETAIL_SALE', 'TRANSFER_IN', 'TRANSFER_OUT', 'ADJUSTMENT', 'INSTITUTION_SALE',
  'WORK_CONSUME', 'WORK_OUTPUT', 'WORK_RETURN', 'WORK_ISSUE', 'PURCHASE_IN', 'B2B_OUT'));

-- céges flottajármű (Business 2.0): pontosan egy tulajdonos – karakter, intézmény VAGY vállalkozás
ALTER TABLE vehicles DROP CONSTRAINT IF EXISTS vehicles_one_owner;
ALTER TABLE vehicles ADD CONSTRAINT vehicles_one_owner CHECK (num_nonnulls(owner_character_id, owner_institution_id, owner_business_id) = 1);
