import { Pool } from 'pg';
import { Injectable } from '@nestjs/common';
import { DbService } from '../db/db.service';
import { config } from '../config/config';
import { bad, notFound } from './errors';
import { AuditService } from './audit.service';

/**
 * Tulajdonos által szabályozható gazdasági beállítások.
 * Az érték az adatbázisban él (economy_settings); ha még nincs sor, a környezeti/alapértelmezett érték érvényes.
 * Minden módosítás indoklással és időbélyeggel az economy_settings_history (csak bővíthető) táblába kerül.
 */
type Def = { label: string; group: string; kind: 'int' | 'json'; min?: number; max?: number; unit?: string; def: () => any; help?: string };
const n = (v: bigint | number) => Number(v);
export const SETTINGS: Record<string, Def> = {
  starting_cash:          { group: 'Induló támogatás', label: 'Induló készpénz', kind: 'int', min: 0, max: 100_000_000, unit: 'NFt', def: () => n(config.economy.startingCash) },
  starting_bank:          { group: 'Induló támogatás', label: 'Induló bankszámla-egyenleg', kind: 'int', min: 0, max: 1_000_000_000, unit: 'NFt', def: () => n(config.economy.startingBank) },
  mint_limit_per_op:      { group: 'Pénzkibocsátás', label: 'Egy kibocsátás felső határa', kind: 'int', min: 1, max: 1e15, unit: 'NFt', def: () => 100_000_000_000 },
  mint_limit_daily:       { group: 'Pénzkibocsátás', label: 'Napi kibocsátási keret', kind: 'int', min: 1, max: 1e15, unit: 'NFt', def: () => 500_000_000_000 },
  base_rate_bps:          { group: 'Kamatok', label: 'Jegybanki alapkamat', kind: 'int', min: 0, max: 5000, unit: 'bp', def: () => 650, help: '100 bp = 1%' },
  savings_rate_bps:       { group: 'Kamatok', label: 'Megtakarítási kamat (éves)', kind: 'int', min: 0, max: 5000, unit: 'bp', def: () => config.economy.savingsRateBps },
  transfer_tax_bps:       { group: 'Adók és díjak', label: 'Átutalási illeték', kind: 'int', min: 0, max: 2000, unit: 'bp', def: () => config.economy.transferTaxBps },
  marketplace_fee_bps:    { group: 'Adók és díjak', label: 'Piactéri tranzakciós díj (eladót terheli)', kind: 'int', min: 0, max: 3000, unit: 'bp', def: () => 200 },
  property_tax_bps:       { group: 'Adók és díjak', label: 'Ingatlanadó (éves, értékarányos)', kind: 'int', min: 0, max: 2000, unit: 'bp', def: () => 50 },
  vehicle_tax_bps:        { group: 'Adók és díjak', label: 'Gépjárműadó (éves, értékarányos)', kind: 'int', min: 0, max: 2000, unit: 'bp', def: () => 100 },
  business_tax_bps:       { group: 'Adók és díjak', label: 'Társasági adó', kind: 'int', min: 0, max: 5000, unit: 'bp', def: () => 900 },
  vehicle_insurance_daily:{ group: 'Adók és díjak', label: 'Kötelező biztosítás napidíja', kind: 'int', min: 0, max: 1_000_000, unit: 'NFt', def: () => 1500 },
  min_wage_hourly:        { group: 'Munka', label: 'Minimálbér (óradíj)', kind: 'int', min: 0, max: 1_000_000, unit: 'NFt', def: () => 1800 },
  job_salaries:           { group: 'Munka', label: 'Munkakörök órabére', kind: 'json', def: () => ({ 'Rendőr': 3200, 'Mentőtiszt': 3100, 'Taxisofőr': 2200, 'Szerelő': 2600, 'Futár': 2000, 'Bolti eladó': 1900 }) },
  state_aid_monthly:      { group: 'Állami támogatások', label: 'Havi szociális támogatás munkanélkülieknek', kind: 'int', min: 0, max: 10_000_000, unit: 'NFt', def: () => 0 },
  max_single_transfer:    { group: 'Kereskedelmi szabályok', label: 'Egy átutalás felső határa', kind: 'int', min: 1, max: 1e15, unit: 'NFt', def: () => n(config.economy.maxSingleTransfer) },
  market_max_active_listings: { group: 'Kereskedelmi szabályok', label: 'Aktív hirdetések száma karakterenként', kind: 'int', min: 1, max: 500, def: () => 20 },
  market_max_price_multiplier:{ group: 'Kereskedelmi szabályok', label: 'Hirdetési ár felső határa (katalógusár ×)', kind: 'int', min: 1, max: 1000, def: () => 20 },
  market_min_price_percent:   { group: 'Kereskedelmi szabályok', label: 'Hirdetési ár alsó határa (katalógusár %)', kind: 'int', min: 0, max: 100, def: () => 0, help: 'Pénzmosás elleni küszöb; 0 = nincs' },
  // ---------- CORE 3.0 ----------
  income_tax_bps:         { group: 'Adók és díjak', label: 'Személyi jövedelemadó', kind: 'int', min: 0, max: 5000, unit: 'bp', def: () => 1500 },
  employee_contrib_bps:   { group: 'Adók és díjak', label: 'Munkavállalói járulék', kind: 'int', min: 0, max: 5000, unit: 'bp', def: () => 1850 },
  employer_contrib_bps:   { group: 'Adók és díjak', label: 'Munkáltatói járulék (szocho)', kind: 'int', min: 0, max: 5000, unit: 'bp', def: () => 1300 },
  vat_bps:                { group: 'Adók és díjak', label: 'Általános forgalmi adó (áfa)', kind: 'int', min: 0, max: 5000, unit: 'bp', def: () => 2700 },
  business_founding_fee:  { group: 'Vállalkozások', label: 'Cégalapítási díj', kind: 'int', min: 0, max: 100_000_000, unit: 'NFt', def: () => 50000 },
  min_capital_ev:         { group: 'Vállalkozások', label: 'Minimális alaptőke – egyéni vállalkozás', kind: 'int', min: 0, max: 1e12, unit: 'NFt', def: () => 100000 },
  min_capital_kft:        { group: 'Vállalkozások', label: 'Minimális alaptőke – Kft.', kind: 'int', min: 0, max: 1e12, unit: 'NFt', def: () => 3000000 },
  min_capital_bt:         { group: 'Vállalkozások', label: 'Minimális alaptőke – Bt.', kind: 'int', min: 0, max: 1e12, unit: 'NFt', def: () => 300000 },
  min_capital_zrt:        { group: 'Vállalkozások', label: 'Minimális alaptőke – Zrt.', kind: 'int', min: 0, max: 1e12, unit: 'NFt', def: () => 20000000 },
  max_businesses_per_character: { group: 'Vállalkozások', label: 'Vezetett cégek száma karakterenként', kind: 'int', min: 1, max: 50, def: () => 3 },
  license_fee:            { group: 'Vállalkozások', label: 'Engedély díja (1 év)', kind: 'int', min: 0, max: 100_000_000, unit: 'NFt', def: () => 75000 },
  default_site_rent:      { group: 'Vállalkozások', label: 'Állami telephely havi bérleti díja (alap)', kind: 'int', min: 0, max: 100_000_000, unit: 'NFt', def: () => 150000 },
  energy_price_kwh:       { group: 'Termelés', label: 'Ipari energiaár', kind: 'int', min: 0, max: 100000, unit: 'NFt', def: () => 70, help: 'NFt / kWh' },
  production_speed_pct:   { group: 'Termelés', label: 'Gyártási idő szorzója', kind: 'int', min: 1, max: 10000, def: () => 100, help: '100 = a receptben megadott idő' },
  production_min_workers: { group: 'Termelés', label: 'Gyártáshoz szükséges minimális alkalmazott', kind: 'int', min: 0, max: 100, def: () => 1 },
  dynamic_pricing_enabled:{ group: 'Dinamikus árazás', label: 'Nyersanyagárak dinamikus módosítása (0/1)', kind: 'int', min: 0, max: 1, def: () => 1 },
  dynamic_price_max_step_bps: { group: 'Dinamikus árazás', label: 'Napi maximális ármozgás', kind: 'int', min: 0, max: 5000, unit: 'bp', def: () => 500 },
  cpi_min_transactions:   { group: 'Statisztika', label: 'Árindexhez szükséges minimális ügyletszám termékenként', kind: 'int', min: 1, max: 10000, def: () => 5 },
  shipment_min_fee:       { group: 'Logisztika', label: 'Minimális fuvardíj', kind: 'int', min: 0, max: 100_000_000, unit: 'NFt', def: () => 5000 },
  shipment_delivery_min:  { group: 'Logisztika', label: 'Szállítás minimális ideje (valós perc)', kind: 'int', min: 0, max: 1440, def: () => 0 },
  bank_credit_creation_limit: { group: 'Bank', label: 'Hitelből történő pénzteremtés felső határa', kind: 'int', min: 0, max: 1e15, unit: 'NFt', def: () => 0, help: '0 = tilos; a hitel csak a bank tartalékából folyósítható' },
  loan_grace_days:        { group: 'Bank', label: 'Késedelmi türelmi idő', kind: 'int', min: 0, max: 60, def: () => 3, help: 'nap' },
  loan_default_after_missed: { group: 'Bank', label: 'Nemteljesítés ennyi elmaradt részlet után', kind: 'int', min: 1, max: 24, def: () => 3 },
  auto_charges_enabled:   { group: 'Ütemező', label: 'Adók és havi díjak automatikus beszedése', kind: 'int', min: 0, max: 1, def: () => 0, help: '0 = kikapcsolva (alap): ingatlan-, gépjármű- és vállalkozási adó, telephelydíj csak kézzel. 1 = bekapcsolva: az első terhelés a bekapcsolás UTÁN kezdődő első teljes időszakra történik, visszamenőleg soha.' },
  auto_payroll_enabled:   { group: 'Ütemező', label: 'Automatikus bérfizetés', kind: 'int', min: 0, max: 1, def: () => 1, help: 'A lezárt műszakok bérét a munkáltató számlájáról fizeti ki (pénzt nem teremt).' },
  payroll_period_days:    { group: 'Munka', label: 'Automatikus bérfizetés gyakorisága', kind: 'int', min: 1, max: 31, def: () => 7, help: 'nap' },
  // ===== CORE 4.0 – állam és közszolgáltatások =====
  fine_due_days:          { group: 'Állam – bírságok', label: 'Bírság befizetési határideje', kind: 'int', min: 1, max: 90, def: () => 14, help: 'nap' },
  fine_late_surcharge_bps:{ group: 'Állam – bírságok', label: 'Késedelmes bírság pótléka végrehajtáskor', kind: 'int', min: 0, max: 10000, unit: 'bp', def: () => 2000 },
  chat_msgs_per_window:      { group: 'Connect – chat', label: 'Üzenetkorlát felhasználónként (10 mp)', kind: 'int', min: 1, max: 100, def: () => 8 },
  chat_max_length:        { group: 'Connect – chat', label: 'Üzenet max. hossza', kind: 'int', min: 100, max: 8000, def: () => 4000, help: 'karakter' },
  chat_max_links:         { group: 'Connect – chat', label: 'Hivatkozás / üzenet', kind: 'int', min: 0, max: 20, def: () => 5 },
  chat_retention_days:    { group: 'Connect – adatmegőrzés', label: 'Nyilvános üzenetek megőrzése', kind: 'int', min: 0, max: 3650, def: () => 0, help: 'nap; 0 = nincs automatikus törlés' },
  dm_retention_days:      { group: 'Connect – adatmegőrzés', label: 'Privát üzenetek megőrzése', kind: 'int', min: 0, max: 3650, def: () => 365, help: 'nap; 0 = nincs automatikus törlés' },
  upload_max_mb:          { group: 'Connect – fájlok', label: 'Fájl / kép max. mérete', kind: 'int', min: 1, max: 100, def: () => 10, help: 'MB' },
  upload_max_video_mb:    { group: 'Connect – fájlok', label: 'Videó max. mérete', kind: 'int', min: 1, max: 100, def: () => 50, help: 'MB' },
  upload_quota_mb:        { group: 'Connect – fájlok', label: 'Tárhelykeret felhasználónként', kind: 'int', min: 10, max: 100000, def: () => 500, help: 'MB' },
  upload_per_hour:        { group: 'Connect – fájlok', label: 'Feltöltés / óra felhasználónként', kind: 'int', min: 1, max: 1000, def: () => 60 },
  fines_overdue_enabled:  { group: 'Állam – bírságok', label: 'Lejárt bírság késedelmi pótléka (OVERDUE)', kind: 'int', min: 0, max: 1, def: () => 0, help: '1 = a határidőn túli bírság OVERDUE lesz, egyszeri pótlékkal' },
  fines_auto_collect_enabled:{ group: 'Állam – bírságok', label: 'Lejárt bírság automatikus behajtása', kind: 'int', min: 0, max: 1, def: () => 0, help: 'ALAPBÓL KI. 1 = türelmi idő után a bankszámláról (csak teljes fedezetnél)' },
  fine_collect_grace_days:{ group: 'Állam – bírságok', label: 'Türelmi idő automatikus behajtás előtt', kind: 'int', min: 0, max: 90, def: () => 7, help: 'nap az OVERDUE állapot után' },
  license_points_limit:   { group: 'Közlekedés', label: 'Büntetőpont-határ (jogosítvány bevonása)', kind: 'int', min: 1, max: 50, def: () => 12 },
  license_points_days:    { group: 'Közlekedés', label: 'Büntetőpont elévülése', kind: 'int', min: 1, max: 3650, def: () => 365, help: 'nap' },
  kresz_exam_fee:         { group: 'Közlekedés', label: 'KRESZ-vizsga díja', kind: 'int', min: 0, max: 1_000_000, unit: 'NFt', def: () => 5000 },
  kresz_pass_pct:         { group: 'Közlekedés', label: 'KRESZ-vizsga sikeres határa', kind: 'int', min: 1, max: 100, def: () => 80, help: '%' },
  vehicle_transfer_fee:   { group: 'Közlekedés', label: 'Gépjármű-átírási illeték', kind: 'int', min: 0, max: 10_000_000, unit: 'NFt', def: () => 10000 },
  inspection_fee:         { group: 'Közlekedés', label: 'Műszaki vizsga díja', kind: 'int', min: 0, max: 1_000_000, unit: 'NFt', def: () => 12000 },
  parking_permit_days:    { group: 'Közlekedés', label: 'Parkolási engedély érvényessége', kind: 'int', min: 1, max: 730, def: () => 365, help: 'nap' },
  prison_time_mode:       { group: 'Büntetés-végrehajtás', label: 'Büntetési idő számítása', kind: 'int', min: 0, max: 1, def: () => 0, help: '0 = valós idő (kijelentkezés nem állítja meg); 1 = csak online jelenlét számít (kijelentkezéskor megáll, nem telik)' },
  prison_work_credit_pct: { group: 'Büntetés-végrehajtás', label: 'Börtönmunka beszámítása', kind: 'int', min: 0, max: 100, def: () => 50, help: 'a ledolgozott idő ennyi %-a csökkenti a hátralévő büntetést' },
  appeal_window_minutes:  { group: 'Igazságszolgáltatás', label: 'Fellebbezési határidő', kind: 'int', min: 1, max: 100_000, def: () => 1440, help: 'valós perc az ítélet után' },
  medical_exam_fee:       { group: 'Egészségügy', label: 'Vizsgálat díja', kind: 'int', min: 0, max: 10_000_000, unit: 'NFt', def: () => 15000 },
  medical_treatment_fee:  { group: 'Egészségügy', label: 'Kezelés díja', kind: 'int', min: 0, max: 10_000_000, unit: 'NFt', def: () => 30000 },
  medical_surgery_fee:    { group: 'Egészségügy', label: 'Műtét díja', kind: 'int', min: 0, max: 100_000_000, unit: 'NFt', def: () => 250000 },
  insurance_coverage_bps: { group: 'Egészségügy', label: 'Egészségbiztosítás fedezete', kind: 'int', min: 0, max: 10000, unit: 'bp', def: () => 8000 },
  insurance_monthly_fee:  { group: 'Egészségügy', label: 'Egészségbiztosítás havi díja', kind: 'int', min: 0, max: 10_000_000, unit: 'NFt', def: () => 8000 },
  dispatch_sim_enabled:   { group: 'Diszpécser', label: 'Szimulált események engedélyezése (fejlesztés)', kind: 'int', min: 0, max: 1, def: () => 1, help: 'Élesben a szimuláció a beállítástól függetlenül tiltott.' },
  // ===== CORE 6.0 – NEMESIS LIFE (életvitel) =====
  life_hunger_per_hour:   { group: 'Életvitel – szükségletek', label: 'Éhség csökkenése (online óránként)', kind: 'int', min: 0, max: 50, def: () => 4, help: 'pont / óra játékban töltött idő alatt (100 = jóllakott). 4 → kb. 20 óra játékidő alatt fogy el.' },
  life_thirst_per_hour:   { group: 'Életvitel – szükségletek', label: 'Szomjúság (hidratáltság csökkenése, online óránként)', kind: 'int', min: 0, max: 50, def: () => 6 },
  life_energy_per_hour:   { group: 'Életvitel – szükségletek', label: 'Energia csökkenése (online óránként)', kind: 'int', min: 0, max: 50, def: () => 3 },
  life_fatigue_per_hour:  { group: 'Életvitel – szükségletek', label: 'Fáradtság növekedése (online óránként)', kind: 'int', min: 0, max: 50, def: () => 4 },
  life_hygiene_per_hour:  { group: 'Életvitel – szükségletek', label: 'Higiénia csökkenése (online óránként)', kind: 'int', min: 0, max: 50, def: () => 2 },
  life_stress_relief_per_hour: { group: 'Életvitel – szükségletek', label: 'Stressz természetes csökkenése (online óránként)', kind: 'int', min: 0, max: 50, def: () => 2 },
  life_stamina_regen_per_hour: { group: 'Életvitel – szükségletek', label: 'Állóképesség visszatöltődése (online óránként)', kind: 'int', min: 0, max: 200, def: () => 60 },
  life_offline_protection:{ group: 'Életvitel – szükségletek', label: 'Kijelentkezett karakter védelme', kind: 'int', min: 0, max: 1, def: () => 1, help: '1 = kijelentkezve SEMMI nem változik (nem éhezik, nem veszít életerőt). Alap: 1.' },
  life_needs_health_floor:{ group: 'Életvitel – szükségletek', label: 'Szükségletek miatti életerő-alsó határ', kind: 'int', min: 1, max: 100, def: () => 25, help: 'Éhség/szomjúság miatt az életerő ez alá nem mehet – a szükségletek önmagukban soha nem ölnek.' },
  life_needs_damage_per_hour: { group: 'Életvitel – szükségletek', label: 'Életerő-csökkenés üres éhség/szomjúság esetén (óránként)', kind: 'int', min: 0, max: 50, def: () => 3 },
  life_heal_per_hour:     { group: 'Életvitel – gyógyulás', label: 'Természetes gyógyulás (online óránként)', kind: 'int', min: 0, max: 50, def: () => 4, help: 'Csak ha nincs aktív sérülés, és az éhség/szomjúság 30 felett van.' },
  life_bac_burn_per_hour: { group: 'Életvitel – gyógyulás', label: 'Véralkohol lebomlása (ezrelék × 100 / óra)', kind: 'int', min: 1, max: 100, def: () => 15, help: '15 = 0,15 ezrelék / óra (valós időben, a kijelentkezés is számít).' },
  life_downed_timeout_min:{ group: 'Életvitel – gyógyulás', label: 'Ellátásra várás ideje kórházba szállítás előtt', kind: 'int', min: 1, max: 240, def: () => 15, help: 'perc; utána a karakter a kórházban tér magához (vagyonvesztés nélkül).' },
  life_hospital_fee:      { group: 'Életvitel – gyógyulás', label: 'Kórházi felvétel díja (ellátás nélküli magához térés)', kind: 'int', min: 0, max: 10_000_000, unit: 'NFt', def: () => 25000 },
  life_fracture_heal_hours:{ group: 'Életvitel – gyógyulás', label: 'Csonttörés gyógyulási ideje kezelés után', kind: 'int', min: 1, max: 720, def: () => 24, help: 'valós óra; rehabilitáció rövidíti' },
  life_spoiled_food_illness:{ group: 'Életvitel – étel', label: 'Romlott étel megbetegít (0/1)', kind: 'int', min: 0, max: 1, def: () => 1 },
  skill_xp_multiplier_pct:{ group: 'Életvitel – képességek', label: 'Tapasztalati pont szorzó', kind: 'int', min: 0, max: 1000, def: () => 100, help: '%' },
  skill_daily_cap_pct:    { group: 'Életvitel – képességek', label: 'Napi XP-plafon szorzó', kind: 'int', min: 1, max: 1000, def: () => 100, help: '% a képességenkénti napi plafonhoz' },
  skill_repeat_penalty_pct:{ group: 'Életvitel – képességek', label: 'Ismétlési csökkentés (ugyanaz a tevékenység egy órán belül)', kind: 'int', min: 0, max: 100, def: () => 30, help: '% csökkenés ismétlésenként – AFK/ismétléses farmolás ellen' },
  edu_requirements_enabled:{ group: 'Életvitel – oktatás', label: 'Munkakörök képesítési követelménye (0/1)', kind: 'int', min: 0, max: 1, def: () => 1 },
  edu_institution_requirements_enabled:{ group: 'Életvitel – oktatás', label: 'Intézményi felvétel képesítéshez kötése (rendőrség/mentők) (0/1)', kind: 'int', min: 0, max: 1, def: () => 0, help: 'Alap: 0 (a 4.0 viselkedése). 1 = rendőrséghez Rendőrakadémia, mentőkhöz Mentőápoló-képzés kell.' },
  edu_fee_multiplier_pct: { group: 'Életvitel – oktatás', label: 'Képzési és vizsgadíjak szorzója', kind: 'int', min: 0, max: 1000, def: () => 100, help: '%' },
  utility_billing_enabled:{ group: 'Életvitel – lakás', label: 'Közüzemi fogyasztás számlázása (0/1)', kind: 'int', min: 0, max: 1, def: () => 0, help: 'Alap: 0 – a fogyasztás mérése fut, terhelés nincs.' },
  utility_kwh_price:      { group: 'Életvitel – lakás', label: 'Lakossági áramár', kind: 'int', min: 0, max: 10000, unit: 'NFt', def: () => 60, help: 'NFt / kWh' },
  utility_water_price_kobmeter: { group: 'Életvitel – lakás', label: 'Víz- és csatornadíj', kind: 'int', min: 0, max: 100000, unit: 'NFt', def: () => 900, help: 'NFt / m³' },
  furniture_repair_cost_pct:{ group: 'Életvitel – lakás', label: 'Bútorjavítás díja (a katalógusár %-a / 100% kopás)', kind: 'int', min: 0, max: 100, def: () => 20 },
  phone_sim_fee:          { group: 'Életvitel – telefon', label: 'SIM-kártya / új előfizetés díja', kind: 'int', min: 0, max: 1_000_000, unit: 'NFt', def: () => 5000 },
  phone_sim_replace_fee:  { group: 'Életvitel – telefon', label: 'SIM-csere (megtartott számmal) díja', kind: 'int', min: 0, max: 1_000_000, unit: 'NFt', def: () => 3000 },
  phone_voice_enabled:    { group: 'Életvitel – telefon', label: 'Telefonos hanghívás engedélyezése (0/1)', kind: 'int', min: 0, max: 1, def: () => 0, help: 'CSAK valódi, tesztelt hangszolgáltatás (LiveKit) mellett kapcsold be. Alap: 0.' },
  phone_sms_per_minute:   { group: 'Életvitel – telefon', label: 'SMS-korlát percenként', kind: 'int', min: 1, max: 120, def: () => 20 },
  review_daily_limit:     { group: 'Életvitel – hírnév', label: 'Értékelések száma naponta karakterenként', kind: 'int', min: 1, max: 100, def: () => 10 },
  review_min_account_days:{ group: 'Életvitel – hírnév', label: 'Teljes súlyú értékeléshez szükséges fiókkor', kind: 'int', min: 0, max: 365, def: () => 3, help: 'nap; fiatalabb fiók értékelése fél súllyal számít' },
  divorce_wait_days:      { group: 'Életvitel – kapcsolatok', label: 'Egyoldalú válás várakozási ideje', kind: 'int', min: 0, max: 90, def: () => 3, help: 'nap' },
  // ---------- CORE 7.0 – NEMESIS UNDERWORLD (fiktív bűnözési játékmechanikák) ----------
  crime_enabled:            { group: 'Alvilág – általános', label: 'Bűnözési rendszer engedélyezve (0/1)', kind: 'int', min: 0, max: 1, def: () => 1 },
  crime_daily_payout_cap:   { group: 'Alvilág – általános', label: 'Napi összes bűnözési kifizetés felső korlátja', kind: 'int', min: 0, max: 10_000_000_000, unit: 'NFt', def: () => 50_000_000, help: 'Az NPC-gazdaságból (államkincstár) kifizethető napi összeg – inflációs védelem.' },
  crime_min_police_on_duty: { group: 'Alvilág – általános', label: 'Minimális szolgálatban lévő rendőr (globális alsó határ)', kind: 'int', min: 0, max: 50, def: () => 0, help: 'Az egyes eseményeknél külön is megadható; a nagyobb érvényes.' },
  crime_player_property_loot:{ group: 'Alvilág – általános', label: 'Betörésnél a játékos tárgyai is elvihetők (0/1)', kind: 'int', min: 0, max: 1, def: () => 0, help: 'Alap: 0 – csak NPC-zsákmány; a tulajdonos ekkor is értesítést kap.' },
  crime_stage_attempts:     { group: 'Alvilág – általános', label: 'Fejtörő-kísérletek lépésenként', kind: 'int', min: 1, max: 20, def: () => 6 },
  crime_evidence_retention_h:{ group: 'Alvilág – bizonyítékok', label: 'Begyűjtetlen nyom megőrzése (alap)', kind: 'int', min: 1, max: 720, def: () => 72, help: 'óra; eseménytípusonként felülírható' },
  gang_found_fee:           { group: 'Alvilág – csoportok', label: 'Banda alapítási díja', kind: 'int', min: 0, max: 100_000_000, unit: 'NFt', def: () => 250000 },
  org_found_fee:            { group: 'Alvilág – csoportok', label: 'Bűnszervezet alapítási díja', kind: 'int', min: 0, max: 1_000_000_000, unit: 'NFt', def: () => 2000000 },
  org_found_min_rep:        { group: 'Alvilág – csoportok', label: 'Szervezetalapításhoz szükséges egyéni bűnözői hírnév', kind: 'int', min: 0, max: 1000, def: () => 50 },
  group_invite_hours:       { group: 'Alvilág – csoportok', label: 'Meghívás érvényessége', kind: 'int', min: 1, max: 720, def: () => 48, help: 'óra' },
  laundering_fee_pct:       { group: 'Alvilág – illegális gazdaság', label: 'Tisztázás díja', kind: 'int', min: 0, max: 90, def: () => 25, help: '%' },
  laundering_daily_cap:     { group: 'Alvilág – illegális gazdaság', label: 'Napi tisztázási keret karakterenként', kind: 'int', min: 0, max: 1_000_000_000, unit: 'NFt', def: () => 500000 },
  laundering_delay_min:     { group: 'Alvilág – illegális gazdaság', label: 'Tisztázás átfutási ideje', kind: 'int', min: 0, max: 10080, def: () => 60, help: 'perc' },
  blackmarket_price_sensitivity:{ group: 'Alvilág – illegális gazdaság', label: 'Feketepiaci árérzékenység (kereslet)', kind: 'int', min: 0, max: 100, def: () => 15, help: '% áremelkedés egységnyi csúszó keresletre' },
  territory_reward_cycle_h: { group: 'Alvilág – területek', label: 'Területi jutalom ciklusa', kind: 'int', min: 1, max: 720, def: () => 24, help: 'óra' },
  territory_control_min:    { group: 'Alvilág – területek', label: 'Irányításhoz szükséges befolyás', kind: 'int', min: 1, max: 10000, def: () => 100 },
  territory_decay_per_cycle:{ group: 'Alvilág – területek', label: 'Befolyás csökkenése ciklusonként', kind: 'int', min: 0, max: 100, def: () => 10, help: '%' },
  race_house_cut_max_bps:   { group: 'Alvilág – versenyek', label: 'Szervezői jutalék felső határa', kind: 'int', min: 0, max: 5000, def: () => 2000, help: 'bázispont' },
  // ---- CORE 7.1: gazdasági egyensúly ----
  crime_weekly_payout_cap:  { group: 'Alvilág – gazdasági egyensúly', label: 'Heti összes NPC-kibocsátás felső korlátja', kind: 'int', min: 0, max: 50_000_000_000, unit: 'NFt', def: () => 200_000_000, help: 'Az utolsó 7 játéknap minden bűnözési kibocsátása (jutalom, felvásárlás, területi jutalom) együtt.' },
  police_offduty_access:    { group: 'Rendőrség', label: 'Rendőrségi adatbázisok szolgálaton kívül is elérhetők', kind: 'int', min: 0, max: 1, def: () => 0, help: '0 = csak szolgálatban (8.0 alapértelmezés).' },
  police_custody_max_min:   { group: 'Rendőrség', label: 'Őrizet leghosszabb ideje (játékidő)', kind: 'int', min: 10, max: 4320, unit: 'perc', def: () => 240 },
  police_lawyer_wait_min:   { group: 'Rendőrség', label: 'Kért ügyvédre várakozás a kihallgatás előtt', kind: 'int', min: 0, max: 240, unit: 'perc', def: () => 15 },
  speed_fine_base:          { group: 'Rendőrség', label: 'Gyorshajtás alapbírsága', kind: 'int', min: 0, max: 10_000_000, unit: 'NFt', def: () => 15000 },
  speed_fine_per_kmh:       { group: 'Rendőrség', label: 'Gyorshajtás bírsága km/h-nként a tűréshatár felett', kind: 'int', min: 0, max: 1_000_000, unit: 'NFt', def: () => 1000 },
  speed_tolerance_kmh:      { group: 'Rendőrség', label: 'Sebességmérés tűréshatára', kind: 'int', min: 0, max: 50, unit: 'km/h', def: () => 5 },
  impound_fee_base:         { group: 'Rendőrség', label: 'Lefoglalt jármű kiadási alapdíja', kind: 'int', min: 0, max: 10_000_000, unit: 'NFt', def: () => 15000 },
  impound_fee_daily:        { group: 'Rendőrség', label: 'Lefoglalt jármű tárolási díja naponta', kind: 'int', min: 0, max: 1_000_000, unit: 'NFt', def: () => 5000 },
  camera_retention_days:    { group: 'Rendőrség', label: 'Kamerafelvétel-esemény alapértelmezett megőrzése', kind: 'int', min: 1, max: 365, unit: 'nap', def: () => 7 },
  crime_char_cap_auto:      { group: 'Alvilág – gazdasági egyensúly', label: 'Karakterenkénti keret automatikus (referenciabérhez kötött)', kind: 'int', min: 0, max: 1, def: () => 1, help: '1 = a napi keret a referencia legális napi nettó bér × szorzó; 0 = a kézi napi / heti érték érvényes.' },
  crime_char_cap_factor_pct: { group: 'Alvilág – gazdasági egyensúly', label: 'Napi keret a referenciabér %-ában', kind: 'int', min: 0, max: 1000, unit: '%', def: () => 80, help: 'CORE 8.1: 80 – a gyenge rendőri jelenlétű szimulációban a vegyes (bűn + munka) út órajövedelme ≈ a szakképzett nettó bér 1,05-szöröse' },
  crime_highrisk_min_risk:  { group: 'Alvilág – gazdasági egyensúly', label: 'Nagy kockázatú esemény: minimális kockázati szint', kind: 'int', min: 1, max: 5, def: () => 4, help: 'Ettől a kockázati szinttől az esemény a külön heti keretből fizet (bankrablás, pénzszállító, kaszinó, ékszerbolt).' },
  crime_highrisk_weekly_factor_pct: { group: 'Alvilág – gazdasági egyensúly', label: 'Nagy kockázatú események heti kerete a referencia napi nettó bér %-ában', kind: 'int', min: 0, max: 5000, unit: '%', def: () => 300 },
  economy_skilled_percentile: { group: 'Alvilág – gazdasági egyensúly', label: 'Képzett civil munka referencia-percentilise (órabéres munkakörök)', kind: 'int', min: 50, max: 100, unit: '%', def: () => 75 },
  crime_char_weekly_days:   { group: 'Alvilág – gazdasági egyensúly', label: 'Heti keret = napi keret × nap', kind: 'int', min: 1, max: 7, unit: 'nap', def: () => 5 },
  economy_reference_hourly_wage: { group: 'Alvilág – gazdasági egyensúly', label: 'Referencia legális órabér (0 = órabéres munkakörök mediánja)', kind: 'int', min: 0, max: 1_000_000, unit: 'NFt', def: () => 0 },
  economy_reference_hours:  { group: 'Alvilág – gazdasági egyensúly', label: 'Referencia napi munkaidő', kind: 'int', min: 1, max: 16, unit: 'óra', def: () => 8 },
  laundering_minigame_fee_cut_pct: { group: 'Alvilág – illegális gazdaság', label: 'Pénzügyi minijáték sikere: díjcsökkentés', kind: 'int', min: 0, max: 100, unit: '%', def: () => 20 },
  laundering_minigame_fail_delay_min: { group: 'Alvilág – illegális gazdaság', label: 'Pénzügyi minijáték kudarca: késleltetés', kind: 'int', min: 0, max: 1440, unit: 'perc', def: () => 30 },
  crime_char_daily_cap:     { group: 'Alvilág – gazdasági egyensúly', label: 'Karakterenkénti napi illegális kibocsátás', kind: 'int', min: 0, max: 1_000_000_000, unit: 'NFt', def: () => 400_000, help: 'Egy karakter egy játéknapon ennél több NPC-forrású illegális bevételt nem kaphat.' },
  crime_char_weekly_cap:    { group: 'Alvilág – gazdasági egyensúly', label: 'Karakterenkénti heti illegális kibocsátás', kind: 'int', min: 0, max: 5_000_000_000, unit: 'NFt', def: () => 1_800_000, help: 'Az utolsó 7 játéknap.' },
  crime_newbie_min_age_h:   { group: 'Alvilág – gazdasági egyensúly', label: 'Kezdővédelem: karakter minimális kora bűnözéshez', kind: 'int', min: 0, max: 720, unit: 'óra', def: () => 24, help: 'Ennél fiatalabb karakter nem tervezhet / nem csatlakozhat bűnözési eseményhez (alt-farmolás ellen is).' },
  crime_victim_protect_h:   { group: 'Alvilág – gazdasági egyensúly', label: 'Kezdővédelem: áldozatként védett időszak', kind: 'int', min: 0, max: 720, unit: 'óra', def: () => 72, help: 'Ennél fiatalabb karakter ingatlana és járműve nem lehet célpont.' },
  crime_repeat_decay_pct:   { group: 'Alvilág – gazdasági egyensúly', label: 'Ismétlési jutalomcsökkenés', kind: 'int', min: 0, max: 90, unit: '%', def: () => 20, help: 'Ugyanaz a típus ugyanazon a játéknapon: minden ismétlés ennyivel kevesebb jutalmat ad.' },
  crime_repeat_floor_pct:   { group: 'Alvilág – gazdasági egyensúly', label: 'Ismétlési jutalom alsó határa', kind: 'int', min: 0, max: 100, unit: '%', def: () => 30, help: '' },
  crime_repeat_cooldown_pct:{ group: 'Alvilág – gazdasági egyensúly', label: 'Ismétlési várakozás-növekedés', kind: 'int', min: 0, max: 500, unit: '%', def: () => 50, help: 'Ugyanaz a típus ugyanazon a napon: minden ismétlés ennyivel hosszabb várakozást kap.' },
  crime_police_base_pct:    { group: 'Alvilág – gazdasági egyensúly', label: 'Jutalom szolgálatban lévő rendőr nélkül', kind: 'int', min: 0, max: 100, unit: '%', def: () => 60, help: 'Kevés rendőr = kisebb kockázat = kisebb jutalom.' },
  crime_police_step_pct:    { group: 'Alvilág – gazdasági egyensúly', label: 'Jutalomnövekedés szolgálatban lévő rendőrönként', kind: 'int', min: 0, max: 100, unit: '%', def: () => 10, help: 'A szorzó legfeljebb 100%.' },
  // ---- CORE 7.1: börtönélet ----
  prison_good_conduct_pct:  { group: 'Büntetés-végrehajtás', label: 'Jó magaviselet jóváírása', kind: 'int', min: 0, max: 50, unit: '%', def: () => 10, help: 'Fegyelmi esemény nélkül letöltött idő ennyi %-a jóváírásként (a tulajdonos szabályozza).' },
  prison_good_conduct_min_conduct: { group: 'Büntetés-végrehajtás', label: 'Jó magaviselet: minimális magatartás-pont', kind: 'int', min: 0, max: 100, def: () => 60, help: '' },
  prison_work_daily_max_min:{ group: 'Büntetés-végrehajtás', label: 'Napi börtönmunka felső határa', kind: 'int', min: 0, max: 720, unit: 'perc', def: () => 240, help: 'Ennél több munka egy játéknapon nem számít be (farmolás ellen).' },
  prison_work_requires_presence: { group: 'Büntetés-végrehajtás', label: 'Munkához játékbeli jelenlét szükséges', kind: 'int', min: 0, max: 1, def: () => 0, help: '1 = a műszak kezdésekor és lezárásakor a karakternek a játékban kell lennie (Game Bridge jelenlét).' },
  prison_routine_enforced:  { group: 'Büntetés-végrehajtás', label: 'Napi rutin kötelező', kind: 'int', min: 0, max: 1, def: () => 1, help: '1 = a tevékenységek csak a napi rutin megfelelő idősávjában végezhetők.' },
  prison_discipline_max_add_min: { group: 'Büntetés-végrehajtás', label: 'Fegyelmi meghosszabbítás felső határa eseményenként', kind: 'int', min: 0, max: 1440, unit: 'perc', def: () => 120, help: '' },
  prison_commissary_daily_cap: { group: 'Büntetés-végrehajtás', label: 'Börtönbolt napi költési kerete', kind: 'int', min: 0, max: 1_000_000, unit: 'NFt', def: () => 5000, help: '' },
  prison_training_daily_max:{ group: 'Büntetés-végrehajtás', label: 'Napi edzések száma', kind: 'int', min: 0, max: 10, def: () => 2, help: '' },
  reintegration_days:       { group: 'Büntetés-végrehajtás', label: 'Visszailleszkedési program hossza', kind: 'int', min: 0, max: 60, unit: 'nap', def: () => 7, help: '0 = nincs automatikus program.' },
  criminal_record_expunge_days: { group: 'Büntetés-végrehajtás', label: 'Mentesítés: várakozási idő az utolsó ítélettől', kind: 'int', min: 1, max: 3650, unit: 'nap', def: () => 30, help: 'Sikeres visszailleszkedési programmal a fele.' },
  wf_require_shift:         { group: 'Munkaerő (WORKFORCE)', label: 'Feladat csak aktív, jelenléttel igazolt műszakban (0/1)', kind: 'int', min: 0, max: 1, def: () => 1, help: 'AFK-farmolás és hamis munkavégzés ellen.' },
  wf_activity_max_min:      { group: 'Munkaerő (WORKFORCE)', label: 'Egy aktivitás-esemény legfeljebb ennyi percet igazol', kind: 'int', min: 1, max: 15, unit: 'perc', def: () => 5 },
  wf_presence_timeout_min:  { group: 'Munkaerő (WORKFORCE)', label: 'Jelenlét-igazolás határideje webes műszakkezdés után', kind: 'int', min: 1, max: 60, unit: 'perc', def: () => 10 },
  wf_idle_end_min:          { group: 'Munkaerő (WORKFORCE)', label: 'Aktivitás nélkül ennyi perc után a műszak lezárul', kind: 'int', min: 5, max: 240, unit: 'perc', def: () => 30 },
  wf_casual_max_hours:      { group: 'Munkaerő (WORKFORCE)', label: 'Alkalmi munka heti óraszám-korlátja', kind: 'int', min: 1, max: 40, unit: 'óra', def: () => 20 },
  wf_part_time_max_hours:   { group: 'Munkaerő (WORKFORCE)', label: 'Részmunkaidő heti óraszám-korlátja', kind: 'int', min: 1, max: 39, unit: 'óra', def: () => 30 },
  wf_bonus_max_pct:         { group: 'Munkaerő (WORKFORCE)', label: 'Prémium felső határa a havi alapbér %-ában', kind: 'int', min: 0, max: 500, unit: '%', def: () => 100 },
  wf_taxi_base:             { group: 'Munkaerő – díjak', label: 'Taxi alapdíj', kind: 'int', min: 0, max: 100000, unit: 'NFt', def: () => 700 },
  wf_taxi_per_km:           { group: 'Munkaerő – díjak', label: 'Taxi kilométerdíj', kind: 'int', min: 0, max: 100000, unit: 'NFt/km', def: () => 400 },
  wf_taxi_per_min:          { group: 'Munkaerő – díjak', label: 'Taxi percdíj', kind: 'int', min: 0, max: 100000, unit: 'NFt/perc', def: () => 100 },
  wf_taxi_max_fare:         { group: 'Munkaerő – díjak', label: 'Taxi viteldíj felső határa', kind: 'int', min: 1000, max: 1000000, unit: 'NFt', def: () => 40000 },
  wf_courier_base_fee:      { group: 'Munkaerő – díjak', label: 'Futárdíj alap (magáncsomag)', kind: 'int', min: 0, max: 100000, unit: 'NFt', def: () => 1500 },
  wf_courier_max_attempts:  { group: 'Munkaerő – díjak', label: 'Kézbesítési kísérletek száma visszaküldés előtt', kind: 'int', min: 1, max: 5, def: () => 2 },
  wf_tow_base_fee:          { group: 'Munkaerő – díjak', label: 'Autómentés alapdíja', kind: 'int', min: 0, max: 500000, unit: 'NFt', def: () => 18000 },
  wf_broker_fee_bps:        { group: 'Munkaerő – díjak', label: 'Ingatlanközvetítői díj (alap)', kind: 'int', min: 0, max: 1000, unit: 'bp', def: () => 300 },
  wf_insurance_premium_month: { group: 'Munkaerő – díjak', label: 'Gépjármű-biztosítás díja (30 nap)', kind: 'int', min: 0, max: 1000000, unit: 'NFt', def: () => 12000 },
  wf_service_max_real_seconds: { group: 'Munkaerő – díjak', label: 'Szervizmunka minimális valós ideje (felső korlát)', kind: 'int', min: 0, max: 3600, unit: 'mp', def: () => 600, help: 'A munkalap munkaideje percenként 1 mp, legfeljebb ennyi.' },
  wf_warranty_days:         { group: 'Munkaerő – díjak', label: 'Szervizgarancia', kind: 'int', min: 0, max: 365, unit: 'nap', def: () => 30 },
  wf_service_min_labor_rate: { group: 'Munkaerő – díjak', label: 'Szerviz minimális munkadíja', kind: 'int', min: 0, max: 100000, unit: 'NFt/óra', def: () => 4000 },
  wf_price_min_pct:         { group: 'Munkaerő – díjak', label: 'Szabad árazás alsó határa a referenciaár %-ában', kind: 'int', min: 1, max: 100, unit: '%', def: () => 50 },
  wf_price_max_pct:         { group: 'Munkaerő – díjak', label: 'Szabad árazás felső határa a referenciaár %-ában', kind: 'int', min: 100, max: 1000, unit: '%', def: () => 300 },
  demand_enabled:           { group: 'Munkaerő – NPC-kereslet', label: 'Keresletvezérelt NPC-megrendelések (0/1)', kind: 'int', min: 0, max: 1, def: () => 1 },
  demand_daily_budget_cap:  { group: 'Munkaerő – NPC-kereslet', label: 'Napi NPC-kereslet felső korlátja (a keresleti alapból)', kind: 'int', min: 0, max: 10_000_000_000, unit: 'NFt', def: () => 5_000_000 },
  demand_tax_recycle_bps:   { group: 'Munkaerő – NPC-kereslet', label: 'Az előző napi adóbevétel visszaforgatása a keresleti alapba', kind: 'int', min: 0, max: 10000, unit: 'bp', def: () => 2000, help: 'Pénzt nem teremt: a NAV adóbevételi számlájáról csoportosít át.' },
  demand_order_ttl_h:       { group: 'Munkaerő – NPC-kereslet', label: 'NPC-megrendelés érvényessége', kind: 'int', min: 1, max: 168, unit: 'óra', def: () => 24 },
  demand_test_only_profiles: { group: 'Munkaerő – NPC-kereslet', label: 'Csak tesztkörnyezeti NPC-profilok engedélyezése (0/1)', kind: 'int', min: 0, max: 1, def: () => 0, help: 'Élesben tiltott (NPC taxiutas, NPC vontatás).' },
  land_lease_days:          { group: 'Munkaerő – termelés', label: 'Földbérlet időszaka', kind: 'int', min: 1, max: 90, unit: 'nap', def: () => 7 },
  insolvency_grace_days:    { group: 'Munkaerő (WORKFORCE)', label: 'Fizetésképtelenségi türelmi idő', kind: 'int', min: 1, max: 60, unit: 'nap', def: () => 7 },
  suspicious_transfer_threshold: { group: 'Kereskedelmi szabályok', label: 'Gyanús tranzakció küszöb', kind: 'int', min: 1, max: 1e15, unit: 'NFt', def: () => 50_000_000 },
  // CORE 9.5 – FiveM fejlesztői tesztszerver (csak FIVEM_PREVIEW=on és megjelölt tesztadatbázis mellett hat)
  fivem_fuel_price_l:     { group: 'FiveM teszt', label: 'Tesztüzemanyag literára', kind: 'int', min: 1, max: 100000, unit: 'NFt', def: () => 620, help: 'A kiállított összeg a kincstárba kerül (pénzt nem teremt).' },
  fivem_pair_ttl_s:       { group: 'FiveM teszt', label: 'Párosítókód élettartama', kind: 'int', min: 60, max: 900, unit: 'mp', def: () => 300 },
  fivem_session_timeout_s:{ group: 'FiveM teszt', label: 'Munkamenet elévülése szívverés nélkül', kind: 'int', min: 30, max: 900, unit: 'mp', def: () => 90 },
  fivem_max_speed_ms:     { group: 'FiveM teszt', label: 'Hihető legnagyobb sebesség (pozícióellenőrzés)', kind: 'int', min: 20, max: 200, unit: 'm/s', def: () => 85 },
  fivem_escape_m:         { group: 'FiveM teszt', label: 'Fiktív esemény – menekülési távolság', kind: 'int', min: 50, max: 2000, unit: 'm', def: () => 150 },
  // CORE 9.6 – NPC-taxiutas éles használata (alapból KI; csak az ellenőrzések lezárása után kapcsolható)
  demand_taxi_live:       { group: 'Munkaerő – NPC-kereslet', label: 'Fedezett NPC-taxiutas élesben (0/1)', kind: 'int', min: 0, max: 1, def: () => 0, help: 'CORE 9.6: tulajdonosi döntés; az ellenőrzések lezárásáig 0.' },
  demand_taxi_daily_budget: { group: 'Munkaerő – NPC-kereslet', label: 'NPC-taxi napi keret', kind: 'int', min: 0, max: 1_000_000_000, unit: 'NFt', def: () => 2_000_000 },
  demand_taxi_weekly_budget:{ group: 'Munkaerő – NPC-kereslet', label: 'NPC-taxi heti keret', kind: 'int', min: 0, max: 5_000_000_000, unit: 'NFt', def: () => 10_000_000 },
  demand_taxi_per_driver: { group: 'Munkaerő – NPC-kereslet', label: 'NPC-taxi megrendelés elérhető sofőrönként (napi)', kind: 'int', min: 0, max: 50, def: () => 3 },
  // CORE 10.0 – járművek
  auto_used_margin_bps:   { group: 'Járművek – kereskedelem', label: 'Használtautó-kereskedés árrése', kind: 'int', min: 0, max: 5000, unit: 'bp', def: () => 1500 },
  auto_tradein_bps:       { group: 'Járművek – kereskedelem', label: 'Beszámítási érték a piaci érték %-ában', kind: 'int', min: 0, max: 10000, unit: 'bp', def: () => 7000 },
  auto_scrap_bps:         { group: 'Járművek – kereskedelem', label: 'Roncsérték a katalógusár %-ában', kind: 'int', min: 0, max: 3000, unit: 'bp', def: () => 600 },
  auto_test_drive_min:    { group: 'Járművek – kereskedelem', label: 'Tesztvezetés hossza', kind: 'int', min: 5, max: 120, unit: 'perc', def: () => 15 },
  auto_rental_bps_day:    { group: 'Járművek – kereskedelem', label: 'Bérleti díj naponta a katalógusár %-ában', kind: 'int', min: 1, max: 1000, unit: 'bp', def: () => 60 },
  auto_rental_min_day:    { group: 'Járművek – kereskedelem', label: 'Minimális napi bérleti díj', kind: 'int', min: 0, max: 1_000_000, unit: 'NFt', def: () => 6000 },
  auto_rental_deposit_bps:{ group: 'Járművek – kereskedelem', label: 'Bérlési kaució a katalógusár %-ában', kind: 'int', min: 0, max: 5000, unit: 'bp', def: () => 1000 },
  auto_installment_rate_bps:{ group: 'Járművek – finanszírozás', label: 'Kereskedői részletfizetés éves kamata', kind: 'int', min: 0, max: 5000, unit: 'bp', def: () => 1290 },
  auto_installment_min_down_bps:{ group: 'Járművek – finanszírozás', label: 'Minimális önrész', kind: 'int', min: 0, max: 10000, unit: 'bp', def: () => 2000 },
  auto_finance_max_periods:{ group: 'Járművek – finanszírozás', label: 'Részletek legnagyobb száma (hetente)', kind: 'int', min: 1, max: 260, def: () => 52 },
  auto_lease_rate_bps:    { group: 'Járművek – finanszírozás', label: 'Lízing éves díja', kind: 'int', min: 0, max: 5000, unit: 'bp', def: () => 990 },
  auto_lease_residual_bps:{ group: 'Járművek – finanszírozás', label: 'Lízing maradványérték', kind: 'int', min: 0, max: 8000, unit: 'bp', def: () => 3000 },
  auto_late_fee_bps:      { group: 'Járművek – finanszírozás', label: 'Késedelmi díj a részlet %-ában', kind: 'int', min: 0, max: 5000, unit: 'bp', def: () => 500 },
  auto_grace_hours:       { group: 'Járművek – finanszírozás', label: 'Türelmi idő esedékesség után', kind: 'int', min: 0, max: 720, unit: 'óra', def: () => 48 },
  auto_repossess_after_missed:{ group: 'Járművek – finanszírozás', label: 'Visszavétel ennyi elmaradt részlet után', kind: 'int', min: 1, max: 20, def: () => 3 },
  starter_lease_enabled:  { group: 'Járművek – állami kezdőautó', label: 'Állami kezdőautó-lízing (0/1)', kind: 'int', min: 0, max: 1, def: () => 0 },
  starter_lease_model:    { group: 'Járművek – állami kezdőautó', label: 'Kezdőautó típusa (modellkód)', kind: 'json', def: () => ({ code: 'PANNON_START' }) },
  starter_lease_weekly:   { group: 'Járművek – állami kezdőautó', label: 'Heti lízingdíj', kind: 'int', min: 0, max: 1_000_000, unit: 'NFt', def: () => 9500 },
  starter_lease_weeks:    { group: 'Járművek – állami kezdőautó', label: 'Futamidő (hét) – utána megvásárolható', kind: 'int', min: 4, max: 260, def: () => 52 },
  starter_lease_max_char_age_days:{ group: 'Járművek – állami kezdőautó', label: 'Csak ennél fiatalabb karakter igényelheti', kind: 'int', min: 1, max: 365, unit: 'nap', def: () => 30 },
  fuel_price_benzin:      { group: 'Járművek – üzemanyag', label: 'Benzin alapára (állami kút)', kind: 'int', min: 1, max: 100000, unit: 'NFt/l', def: () => 620 },
  fuel_price_dizel:       { group: 'Járművek – üzemanyag', label: 'Dízel alapára (állami kút)', kind: 'int', min: 1, max: 100000, unit: 'NFt/l', def: () => 600 },
  fuel_price_kwh:         { group: 'Járművek – üzemanyag', label: 'Villamos töltés ára', kind: 'int', min: 1, max: 100000, unit: 'NFt/kWh', def: () => 140 },
  fuel_dynamic_max_bps:   { group: 'Járművek – üzemanyag', label: 'Dinamikus felár legfeljebb (alacsony készletnél)', kind: 'int', min: 0, max: 10000, unit: 'bp', def: () => 3000 },
  fuel_state_daily_delivery_l:{ group: 'Járművek – üzemanyag', label: 'Állami kutak napi szállítása kutanként', kind: 'int', min: 0, max: 10_000_000, unit: 'l', def: () => 6000 },
  auto_wear_per_thousand_km:   { group: 'Járművek – kopás', label: 'Kopás 1000 km-enként (százalékpont)', kind: 'json', def: () => ({ engine: 0.35, gearbox: 0.2, brakes: 1.2, tires: 1.0, battery: 0.15, body: 0 }) },
  auto_oil_interval_km:   { group: 'Járművek – kopás', label: 'Olajcsere-intervallum', kind: 'int', min: 1000, max: 100000, unit: 'km', def: () => 15000 },
  auto_max_speed_kmh:     { group: 'Járművek – kopás', label: 'Hihető legnagyobb átlagsebesség (km-óra-ellenőrzés)', kind: 'int', min: 50, max: 600, unit: 'km/h', def: () => 320 },
  auto_key_copy_fee:      { group: 'Járművek – használat', label: 'Pótkulcs díja', kind: 'int', min: 0, max: 1_000_000, unit: 'NFt', def: () => 12000 },
  res_regen_factor_pct:   { group: 'Munkaerő – nyersanyag', label: 'Lelőhelyek regenerációs szorzója', kind: 'int', min: 0, max: 1000, unit: '%', def: () => 100 },
  res_stock_ceiling:      { group: 'Munkaerő – nyersanyag', label: 'Kitermelés felső készletplafonja telephelyenként (0 = nincs; keresletalapú termelés)', kind: 'int', min: 0, max: 10_000_000, unit: 'db/kg', def: () => 0 },
  plate_fee_change:       { group: 'Járművek – rendszám', label: 'Rendszámcsere díja', kind: 'int', min: 0, max: 10_000_000, unit: 'NFt', def: () => 8000 },
  plate_fee_lost:         { group: 'Járművek – rendszám', label: 'Elveszett rendszám pótlásának díja', kind: 'int', min: 0, max: 10_000_000, unit: 'NFt', def: () => 12000 },
  plate_fee_vanity:       { group: 'Járművek – rendszám', label: 'Egyedi rendszám díja', kind: 'int', min: 0, max: 100_000_000, unit: 'NFt', def: () => 150000 },
  ad_max_days:            { group: 'Világ – reklám', label: 'Egy hirdetés leghosszabb megjelenése', kind: 'int', min: 1, max: 90, unit: 'nap', def: () => 30 },
  ins_pricing_mode:       { group: 'Járművek – biztosítás', label: 'Díjszámítás (1 = értékarányos, kategória + kártörténet; 0 = régi fix napidíj)', kind: 'int', min: 0, max: 1, def: () => 1 },
  ins_params:             { group: 'Járművek – biztosítás', label: 'Értékarányos díjparaméterek (KGFB alapdíj kategóriánként, értékhányad, casco-díjtétel, csomagok, bonus-malus)', kind: 'json', def: () => require('../automotive/insurance.pricing').DEFAULT_INS },
  auto_casco_bps_month:     { group: 'Járművek – biztosítás', label: 'Casco díja 30 napra a piaci érték %-ában', kind: 'int', min: 0, max: 2000, unit: 'bp', def: () => 120 },
  auto_casco_deductible_bps:{ group: 'Járművek – biztosítás', label: 'Casco önrész a kár %-ában', kind: 'int', min: 0, max: 5000, unit: 'bp', def: () => 1000 },
  auto_claim_max_age_days:{ group: 'Járművek – biztosítás', label: 'Kárbejelentés legkésőbb', kind: 'int', min: 1, max: 365, unit: 'nap', def: () => 14 },
  vignette_prices:        { group: 'Járművek – útdíj', label: 'Matrica árai', kind: 'json', def: () => ({ HETI: 3500, HAVI: 6500, EVES: 52000 }) },
  toll_unpaid_surcharge:  { group: 'Járművek – útdíj', label: 'Fizetetlen útdíj pótdíja', kind: 'int', min: 0, max: 1_000_000, unit: 'NFt', def: () => 15000 },
};

@Injectable()
export class SettingsService {
  private cache: { at: number; map: Map<string, any> } | null = null;
  private inflight: Promise<Map<string, any>> | null = null;
  /**
   * Saját, 1 kapcsolatos olvasó-pool: a beállítások frissítése SOHA nem vár a fő kapcsolatkészletre.
   * (Korábban egy telített poolnál a tranzakciók közben kért beállítás-frissítés pool-holtpontot okozhatott.)
   */
  private pool = new Pool({ connectionString: config.databaseUrl, max: 1, idleTimeoutMillis: 30000, application_name: 'nemesis-settings' });
  constructor(private dbs: DbService, private audit: AuditService) {}

  private fetch() {
    if (!this.inflight) this.inflight = (async () => {
      try {
        const rows = (await this.pool.query('SELECT key, value FROM economy_settings')).rows;
        const map = new Map<string, any>(rows.map((r: any) => [r.key, r.value]));
        this.cache = { at: Date.now(), map };
        return map;
      } finally { this.inflight = null; }
    })();
    return this.inflight;
  }
  /** Gyorsítótár 5 mp-ig friss; utána a régi értéket adja vissza, és a háttérben frissít (egyszerre egy lekérdezés). */
  private async load() {
    if (this.cache) {
      if (Date.now() - this.cache.at >= 5000) this.fetch().catch(() => null);
      return this.cache.map;
    }
    return this.fetch();
  }
  async onModuleDestroy() { await this.pool.end().catch(() => null); }
  invalidate() { this.cache = null; }

  async get<T = any>(key: keyof typeof SETTINGS | string): Promise<T> {
    const d = SETTINGS[key]; if (!d) throw new Error(`Ismeretlen beállítás: ${key}`);
    const m = await this.load();
    return (m.has(key) ? m.get(key) : d.def()) as T;
  }
  async int(key: string): Promise<number> { return Number(await this.get(key)); }
  async big(key: string): Promise<bigint> { return BigInt(Math.trunc(Number(await this.get(key)))); }

  async all() {
    const m = await this.load();
    const rows = await this.dbs.db.selectFrom('economy_settings').select(['key', 'updated_at', 'updated_by']).execute();
    const meta = new Map(rows.map((r) => [r.key, r]));
    return Object.entries(SETTINGS).map(([key, d]) => ({ key, group: d.group, label: d.label, kind: d.kind, unit: d.unit || null, min: d.min ?? null, max: d.max ?? null, help: d.help || null,
      value: m.has(key) ? m.get(key) : d.def(), isDefault: !m.has(key), updatedAt: meta.get(key)?.updated_at || null }));
  }

  async set(actorId: string, key: string, value: any, reason: string) {
    const d = SETTINGS[key]; if (!d) throw notFound('SETTING_NOT_FOUND', 'Nincs ilyen beállítás.');
    if (!reason || reason.trim().length < 3) throw bad('REASON_REQUIRED', 'A módosítás indoklása kötelező.');
    if (d.kind === 'int') {
      if (typeof value === 'string' && /^-?\d+$/.test(value)) value = Number(value);
      if (typeof value !== 'number' || !Number.isSafeInteger(value)) throw bad('BAD_VALUE', 'Egész számot adj meg.');
      if ((d.min !== undefined && value < d.min) || (d.max !== undefined && value > d.max)) throw bad('OUT_OF_RANGE', `Az érték ${d.min} és ${d.max} között lehet.`);
    } else {
      if (typeof value !== 'object' || value === null || Array.isArray(value)) throw bad('BAD_VALUE', 'Objektumot adj meg.');
      for (const [k, v] of Object.entries(value)) if (typeof v !== 'number' || !Number.isSafeInteger(v) || v < 0 || k.length > 60) throw bad('BAD_VALUE', 'Minden munkakörhöz nemnegatív egész órabért adj meg.');
    }
    const old = await this.get(key);
    await this.dbs.tx(async (t) => {
      await t.insertInto('economy_settings').values({ key, value: JSON.stringify(value), updated_by: actorId })
        .onConflict((oc) => oc.column('key').doUpdateSet({ value: JSON.stringify(value), updated_by: actorId, updated_at: new Date() })).execute();
      await t.insertInto('economy_settings_history').values({ key, old_value: JSON.stringify(old), new_value: JSON.stringify(value), reason: reason.trim(), actor_user_id: actorId }).execute();
      await this.audit.log('settings.update', { actor: actorId, targetType: 'setting', targetId: key, data: { old, new: value, reason } }, t);
    });
    this.invalidate();
    return { key, value };
  }

  history(key?: string, limit = 100) {
    let q = this.dbs.db.selectFrom('economy_settings_history as h').innerJoin('users as u', 'u.id', 'h.actor_user_id')
      .select(['h.id', 'h.key', 'h.old_value', 'h.new_value', 'h.reason', 'h.created_at', 'u.username']).orderBy('h.id', 'desc').limit(Math.min(limit, 500));
    if (key) q = q.where('h.key', '=', key);
    return q.execute();
  }
}
