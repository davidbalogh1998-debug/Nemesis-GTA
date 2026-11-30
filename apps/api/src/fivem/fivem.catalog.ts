/**
 * NEMESIS CORE 9.5 – FiveM TESZTKATALÓGUS (GTA V térkép).
 *
 * Ez a katalógus KIZÁRÓLAG a FiveM fejlesztői tesztszerverhez tartozik. NEM módosítja a GTA VI-ra tervezett magyar
 * térképet és a webes helyszínkatalógust (map_locations): a FiveM-tesztadatbázisban a seed-dev.js ezekből külön
 * „FiveM teszt” helyszíneket hoz létre. A teljes magyarítás a 11.0 / 12.0 feladata.
 *
 * A koordináták a GTA V alaptérkép közismert pontjai (fejlesztői közösségi referencia). KALIBRÁLANDÓK: az első valódi
 * kliensteszten a /nmpos paranccsal ellenőrizd, és ha kell, FIVEM_CATALOG_FILE (JSON) felülírással javítsd – kódmódosítás nélkül.
 *
 * Játékon belüli feliratok / fényezés / rendszám ≠ webes katalógusbejegyzés: a „label” csak a játékbeli felirat és blip-név;
 * a webes modell- és tárgykatalógus változatlan. Saját textúrát, logót vagy licencelt eszközt a csomag NEM tartalmaz.
 */
import { readFileSync } from 'fs';

export type FPoint = { code: string; kind: string; label: string; street: string; x: number; y: number; z: number; h?: number; r: number; blip?: number; color?: number };

const BASE: FPoint[] = [
  { code: 'SPAWN_LEGIO', kind: 'SPAWN', label: 'Érkezési pont – Légió tér', street: 'Szabadság tér', x: 195.17, y: -933.77, z: 30.69, h: 144, r: 30 },
  { code: 'BANK_LEGIO', kind: 'BANK', label: 'NEMESIS Bank – Légió téri fiók', street: 'Andrássy út 12.', x: 149.46, y: -1040.46, z: 29.37, r: 6, blip: 108, color: 2 },
  { code: 'ATM_LEGIO', kind: 'ATM', label: 'Bankautomata', street: 'Andrássy út 10.', x: 147.47, y: -1035.77, z: 29.34, r: 3, blip: 277, color: 2 },
  { code: 'ABC_INNOCENCE', kind: 'GROCERY', label: 'Nagy ABC – Kossuth utca', street: 'Kossuth Lajos utca 24.', x: 25.74, y: -1347.30, z: 29.49, r: 8, blip: 52, color: 2 },
  { code: 'ABC_CLINTON', kind: 'GROCERY', label: 'Sarki Kisbolt – Petőfi utca', street: 'Petőfi Sándor utca 7.', x: 373.87, y: 325.89, z: 103.57, r: 8, blip: 52, color: 2 },
  { code: 'KUT_GROVE', kind: 'FUEL', label: 'Benzinkút – Rákóczi út', street: 'Rákóczi út 101.', x: -70.21, y: -1761.79, z: 29.53, r: 18, blip: 361, color: 1 },
  { code: 'KUT_MIRROR', kind: 'FUEL', label: 'Benzinkút – Dózsa György út', street: 'Dózsa György út 54.', x: 1181.38, y: -330.85, z: 69.32, r: 18, blip: 361, color: 1 },
  { code: 'AUTOHAZ', kind: 'DEALER', label: 'Pannon Autóház', street: 'Váci út 88.', x: -56.79, y: -1096.58, z: 26.42, r: 12, blip: 326, color: 3 },
  { code: 'AUTOHAZ_KIADO', kind: 'VEH_SPAWN', label: 'Autóház – átadóhely', street: 'Váci út 88.', x: -31.80, y: -1090.40, z: 26.42, h: 340, r: 10 },
  { code: 'PARKOLO_ALTA', kind: 'GARAGE', label: 'Parkolóház – Alkotmány utca', street: 'Alkotmány utca 3.', x: 215.80, y: -810.10, z: 30.73, h: 160, r: 14, blip: 357, color: 3 },
  { code: 'RENDORSEG', kind: 'POLICE', label: 'Rendőrkapitányság – Teve utca', street: 'Teve utca 4–6.', x: 441.00, y: -981.90, z: 30.69, r: 10, blip: 60, color: 29 },
  { code: 'RENDORSEG_GARAZS', kind: 'POLICE_VEH', label: 'Rendőrségi járműkiadó', street: 'Teve utca 4–6.', x: 407.90, y: -984.30, z: 29.27, h: 50, r: 10 },
  { code: 'TAXI_TELEP', kind: 'TAXI_DEPOT', label: 'Sárga Taxi – telephely', street: 'Hungária körút 30.', x: 903.90, y: -170.90, z: 74.08, r: 12, blip: 198, color: 5 },
  { code: 'TAXI_KIADO', kind: 'TAXI_VEH', label: 'Taxi-kiadó', street: 'Hungária körút 30.', x: 916.20, y: -163.30, z: 74.60, h: 200, r: 10 },
  { code: 'FUVAR_TELEP', kind: 'TRUCK_DEPOT', label: 'Alföld Fuvar – telephely (rakodó)', street: 'Csepeli kikötő 2.', x: 1197.00, y: -3253.00, z: 7.10, r: 25, blip: 477, color: 5 },
  { code: 'FUVAR_KIADO', kind: 'TRUCK_VEH', label: 'Teherautó-kiadó', street: 'Csepeli kikötő 2.', x: 1191.00, y: -3240.00, z: 6.03, h: 90, r: 12 },
  { code: 'RABLAS_ABC', kind: 'ROBBERY', label: 'Nagy ABC – kassza (fiktív esemény)', street: 'Kossuth Lajos utca 24.', x: 28.20, y: -1339.20, z: 29.50, r: 4 },
];

/** taxifuvar célpontjai (felvétel / leadás); a szerver a feladat azonosítójából választ */
const TAXI_POINTS: FPoint[] = [
  { code: 'T_KORHAZ', kind: 'TAXI_POINT', label: 'Szent Lukács Kórház', street: 'Üllői út 78.', x: 297.00, y: -584.00, z: 43.26, r: 15 },
  { code: 'T_REPTER', kind: 'TAXI_POINT', label: 'Repülőtér – indulási terminál', street: 'Ferihegyi gyorsforgalmi út 1.', x: -1037.00, y: -2737.00, z: 20.17, r: 18 },
  { code: 'T_STRAND', kind: 'TAXI_POINT', label: 'Tengerparti sétány', street: 'Balaton part 5.', x: -1223.00, y: -1491.00, z: 4.37, r: 18 },
  { code: 'T_TUKOR', kind: 'TAXI_POINT', label: 'Tükör park', street: 'Rózsák tere 2.', x: 1104.00, y: -643.00, z: 56.81, r: 18 },
  { code: 'T_LEGIO', kind: 'TAXI_POINT', label: 'Légió tér', street: 'Szabadság tér 1.', x: 215.00, y: -900.00, z: 30.69, r: 18 },
  { code: 'T_VINEWOOD', kind: 'TAXI_POINT', label: 'Színházi negyed', street: 'Nagymező utca 9.', x: 299.00, y: 196.00, z: 104.37, r: 18 },
];
/** kamionfuvar lerakóhelyei */
const TRUCK_POINTS: FPoint[] = [
  { code: 'L_ABC_RAKTAR', kind: 'TRUCK_DROP', label: 'Nagy ABC – központi raktár', street: 'Gyáli út 33.', x: 152.00, y: -1495.00, z: 29.14, r: 25 },
  { code: 'L_EPITO', kind: 'TRUCK_DROP', label: 'Építőanyag-telep', street: 'Soroksári út 120.', x: 1004.00, y: -2512.00, z: 28.30, r: 25 },
  { code: 'L_PIAC', kind: 'TRUCK_DROP', label: 'Nagybani piac', street: 'Nagykőrösi út 353.', x: -424.00, y: -1680.00, z: 19.03, r: 25 },
];

/** NEMESIS modellkód → GTA V alapjármű (csak alapjáték-modellek; saját vagy licencelt 3D-eszköz nincs a csomagban) */
export const VEHICLE_MAP: Record<string, { model: string; tankL: number; lPer100: number }> = {
  CSEPEL_250: { model: 'faggio2', tankL: 12, lPer100: 3 },
  PANNON_CITY: { model: 'blista', tankL: 40, lPer100: 6 },
  PANNON_SEDAN: { model: 'asea', tankL: 50, lPer100: 7 },
  DUNA_KOMBI: { model: 'regina', tankL: 55, lPer100: 7 },
  RABA_VAN: { model: 'speedo', tankL: 70, lPer100: 11 },
  ZEMPLEN_CLASSIC: { model: 'peyote', tankL: 55, lPer100: 12 },
  TISZA_SUV: { model: 'baller', tankL: 70, lPer100: 11 },
  MATRA_GT: { model: 'comet2', tankL: 60, lPer100: 12 },
  RABA_TRUCK: { model: 'mule', tankL: 200, lPer100: 30 },
  BALATON_RS: { model: 'sultan', tankL: 60, lPer100: 11 },
  HUNNIA_V12: { model: 'adder', tankL: 90, lPer100: 20 },
};
/** munkajárművek (nem kerülnek tulajdonba, a munkamenet végén eltűnnek). Fényezés: GTA V alapszín-indexek. */
export const WORK_VEHICLES: Record<string, { model: string; label: string; plate: string; colors: [number, number] }> = {
  TAXI: { model: 'taxi', label: 'Sárga Taxi', plate: 'TAXI', colors: [88, 88] },             // 88 = sárga
  TRUCK: { model: 'mule', label: 'Alföld Fuvar teherautó', plate: 'FUVAR', colors: [111, 0] },
  POLICE: { model: 'police', label: 'Rendőrség', plate: 'RENDOR', colors: [111, 64] },          // fehér–kék; a magyar felirat saját textúra nélkül csak névként jelenik meg
};

let cache: { points: FPoint[]; taxi: FPoint[]; truck: FPoint[] } | null = null;
export function catalog() {
  if (cache) return cache;
  let points = BASE, taxi = TAXI_POINTS, truck = TRUCK_POINTS;
  const f = process.env.FIVEM_CATALOG_FILE;
  if (f) {
    const j = JSON.parse(readFileSync(f, 'utf8'));
    const ok = (a: any) => Array.isArray(a) && a.every((p) => p && typeof p.code === 'string' && [p.x, p.y, p.z, p.r].every((n) => Number.isFinite(Number(n))));
    if (j.points && ok(j.points)) points = j.points; if (j.taxi && ok(j.taxi)) taxi = j.taxi; if (j.truck && ok(j.truck)) truck = j.truck;
  }
  cache = { points, taxi, truck };
  return cache;
}
export const point = (code: string) => catalog().points.find((p) => p.code === code);
export const pointsOf = (kind: string) => catalog().points.filter((p) => p.kind === kind);
export const dist = (a: { x: number; y: number; z?: number }, b: { x: number; y: number; z?: number }) => Math.hypot(a.x - b.x, a.y - b.y, (a.z ?? 0) - (b.z ?? 0) * (a.z === undefined ? 0 : 1));
export const dist2d = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot(a.x - b.x, a.y - b.y);
