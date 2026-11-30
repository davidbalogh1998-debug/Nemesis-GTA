import { Module, OnModuleInit } from '@nestjs/common';
import { LifeModule } from '../life/life.module';
import { StateModule } from '../state/state.module';
import { BizModule } from '../biz/biz.module';
import { ModuleRegistry } from '../life/sdk/registry.service';
import { TimeService } from '../biz/time.service';
import { BridgeService, BRIDGE_TYPES_V1 } from '../biz/bridge.service';
import { InstitutionsService } from '../state/institutions.service';
import { PrisonService } from '../state/prison.service';
import { PoliceCore } from './police.core';
import { PoliceOrgService } from './org.service';
import { PatrolService } from './patrol.service';
import { TrafficService } from './traffic.service';
import { CustodyService } from './custody.service';
import { InvestigationService } from './investigation.service';
import { CommandService } from './command.service';
import { PoliceController, PoliceOwnerController } from './police.controller';
import { bad } from '../common/errors';

export const POLICE_BRIDGE_TYPES = ['UNIT_POSITION', 'SPEED_EVENT', 'PLATE_READ', 'CAMERA_EVENT'];
const V = '8.0.0-dev', T = 'test/core80.e2e.spec.ts';

@Module({
  imports: [LifeModule, StateModule, BizModule],
  controllers: [PoliceController, PoliceOwnerController],
  providers: [PoliceCore, PoliceOrgService, PatrolService, TrafficService, CustodyService, InvestigationService, CommandService],
  exports: [PoliceCore, CustodyService, TrafficService],
})
export class PoliceModule implements OnModuleInit {
  constructor(private reg: ModuleRegistry, private time: TimeService, private bridge: BridgeService, private org: PoliceOrgService, private pat: PatrolService, private tr: TrafficService,
    private cu: CustodyService, private inv: InvestigationService, private prison: PrisonService) {}
  async onModuleInit() {
    const spec: [string, string, string, string[], string, string[], string[], string[]][] = [
      // id, publicName, name, deps, leírás, események, jogok, játékadapter-események
      ['police.org', 'nemesis-police-org', 'Rendőrségi szervezet és karrier', ['core.sdk'], 'Egységek (kapitányság, járőr, közlekedés, bűnügy, nyomozók, különleges, belső ellenőrzés, akadémia), beosztás, rendfokozat, képzés és virtuális vizsga, előléptetés (négy szem), értékelés, fegyelmi, felfüggesztés; szolgálathoz kötött jogok.',
        ['POLICE_PROMOTION', 'POLICE_DUTY'], ['ic:police.unit.manage', 'ic:police.promote', 'ic:police.review', 'ic:police.discipline', 'ic:police.training'], []],
      ['police.patrol', 'nemesis-police-patrol', 'Járőrözés és diszpécser', ['police.org'], 'Járőregység (hívójel, jármű, terület, státusz), eseményhez rendelés, erősítéskérés, szolgálati jelentés, műszaknapló, élő diszpécsertábla; bűnözési riasztási szabályok.',
        ['dispatch_units', 'dispatch_backup_requests'], ['ic:police.mdt', 'ic:dispatch.view', 'ic:dispatch.manage'], ['UNIT_POSITION {characterId, x, y}']],
      ['police.radio', 'nemesis-police-radio', 'Szolgálati rádió (Connect)', ['police.org'], 'Connect-csatornák szolgálathoz és egységtípushoz kötött hozzáféréssel; a hangforgalom (LiveKit) ellenőrizetlen.', ['chat_messages'], ['ic:dispatch.radio'], []],
      ['police.traffic', 'nemesis-police-traffic', 'Közlekedésrendészet', ['police.org'], 'Igazoltatás, okmány- és biztosítás-ellenőrzés, traffipax, rendszámfelismerés, körözött járművek, bírság és büntetőpont (4.0), baleset, lefoglalás, autómentő, telephely, kiadás.',
        ['traffic_stops', 'traffic_speed_events', 'anpr_events', 'vehicle_impounds'], ['ic:police.traffic', 'ic:police.traffic.camera', 'ic:police.impound.release'], ['SPEED_EVENT {camera, plate, speed, at}', 'PLATE_READ {camera|unit, plate, at}']],
      ['police.custody', 'nemesis-police-custody', 'Rendőri intézkedés és őrizet', ['police.org'], 'Intézkedési állapotgép jogalappal, eseménynaplóval: igazoltatás, elfogás, bilincs (adapterfüggő), motozás, lefoglalás (másolat nélkül), előállítás, őrizet (max. idő), ügyvéd, kihallgatás, szabadon engedés, bírósági átadás, bv.',
        ['police_action_events'], ['ic:police.custody', 'state.manage (OOC vészkioldás, belső ellenőrzéssel)'], ['(tervezett) fizikai bilincselés / mozgatás']],
      ['police.investigation', 'nemesis-police-investigation', 'Nyomozás és bizonyítékok', ['police.org'], 'Bűnügyi ügyek (4.0) bővítése: nyomozók, idővonal, fiktív ujjlenyomat- és DNS-azonosító, szabályosan rögzített minták összevetése, fotó, bizonyítéklánc (hash-lánc), ügyészi továbbítás, lezárás.',
        ['case_timeline', 'evidence_audit'], ['ic:police.investigate', 'ic:police.investigate.lead', 'ic:police.lab'], []],
      ['police.cameras', 'nemesis-police-cameras', 'Rendőrségi kamerák', ['police.org'], 'Térfigyelő kamerák katalógusa és térképi helye, testkamera, autókamera, rendszámolvasó események, bizonyítékhoz rendelés, megőrzési idő – csak játékbeli eseménymetaadat.',
        ['camera_recordings', 'camera_access_log'], ['ic:police.camera'], ['CAMERA_EVENT {camera|unit, sourceKind, eventKind, at}']],
      ['police.special', 'nemesis-police-special', 'Különleges műveleti egység', ['police.org', 'police.patrol'], 'Különleges jogok, felszerelés, egységvezetés, fiktív túszhelyzet / tárgyalás események, műveleti jelentés – valós taktikai tartalom nélkül.',
        ['special_incident_log'], ['ic:police.special', 'ic:police.special.command'], []],
      ['police.equipment', 'nemesis-police-equipment', 'Rendőrségi felszerelés', ['police.org'], 'Eszközkatalógus belső NEMESIS azonosítóval, magyar névvel, kategóriával, jogosultsággal, licenc- és integrációs állapottal; szolgálati kivétel / visszavétel.',
        ['police_equipment_checkouts'], ['ic:police.equipment'], []],
      ['police.ia', 'nemesis-police-ia', 'Belső ellenőrzés', ['police.org'], 'Panasz, automatikus jelzés (lejárt őrizet, rendőrrel szembeni intézkedés, OOC beavatkozás), vizsgálat, szolgálati tevékenység betekintése, megállapítás.',
        ['ia_case_log'], ['ic:police.ia'], []],
      ['police.mdt', 'nemesis-police-mdt', 'MDT 2.0', ['police.org'], 'Prémium rendőrségi MDT: vezérlőpult, egységek, riasztások, keresés, körözések, intézkedések, bírságok, ügyek, bizonyítékok, nyomozások, kihallgatások, lefoglalások, fogvatartottak, jelentések, kommunikáció, képzések.',
        [], ['ic:police.mdt'], []],
    ];
    await this.reg.load(spec.map(([id, pub, name, deps, desc, emits, perms, ad]) => ({
      manifest: { id, publicName: pub, name, version: V, dependencies: Object.fromEntries(deps.map((x) => [x, x === 'core.sdk' ? '^6.0.0-dev' : '^8.0.0-dev'])), description: desc,
        events: { emits, consumes: [] }, permissions: perms, gameAdapter: { events: ad, status: ad.length ? 'MOCK_ONLY' : 'NONE', note: ad.length ? 'nem működő GTA VI script – csak Mock adapterrel, elkülönített tesztkörnyezetben tesztelve' : undefined },
        settings: [], tests: [`${T}`], docs: `docs/modulok/${pub}.md` },
      register: () => {},
    })) as any);

    // szolgálati horgok, befogadás
    // statikus horog-lista: újrainicializáláskor (pl. teszt-újraindítás) a korábbi példány horgát lecseréljük, nem duplikáljuk
    const tag = (f: any) => Object.assign(f, { __police: true });
    InstitutionsService.hooks.start = InstitutionsService.hooks.start.filter((h: any) => !h.__police);
    InstitutionsService.hooks.end = InstitutionsService.hooks.end.filter((h: any) => !h.__police);
    InstitutionsService.hooks.start.push(tag((t: any, c: string, type: string) => this.org.onDutyStart(t, c, type)));
    InstitutionsService.hooks.end.push(tag((t: any, c: string, d: string) => this.org.onDutyEnd(t, c, d)));
    this.prison.hooks.afterAdmit.push(async (t, i, fresh) => { if (fresh) await this.cu.onPrisonAdmit(t, i.character_id); });

    // Game Bridge v1 bővítés
    for (const x of POLICE_BRIDGE_TYPES) if (!BRIDGE_TYPES_V1.includes(x)) BRIDGE_TYPES_V1.push(x);
    const b = this.bridge, src = (cl: any) => (cl.mode === 'MOCK' ? 'MOCK_ADAPTER' : 'GAME_BRIDGE') as any;
    b.extensions.UNIT_POSITION = async (cl, ev) => { const { ch } = await b.target(cl, ev.payload.characterId); return this.pat.bridgePosition(ch.id, Number(ev.payload.x), Number(ev.payload.y), src(cl)); };
    b.extensions.SPEED_EVENT = async (cl, ev) => this.tr.bridgeSpeed(cl, ev);
    b.extensions.PLATE_READ = async (cl, ev) => this.tr.bridgePlate(cl, ev);
    b.extensions.CAMERA_EVENT = async (cl, ev) => { if (!ev.payload) throw bad('BRIDGE_PAYLOAD', 'payload kötelező.'); return this.inv.bridgeCamera(cl, ev); };

    // ütem: lejárt őrizet, kamera-megőrzés
    this.time.handlers.POLICE_TICK = async () => ({ custody: await this.cu.tick(), cameras: await this.inv.purge() });
    this.time.planners.push(async (now) => { const slot = Math.floor(now.getTime() / 300000); return [{ kind: 'POLICE_TICK', run_at: now, payload: { slot }, idem_key: `police:tick:${slot}` }]; });
  }
}
