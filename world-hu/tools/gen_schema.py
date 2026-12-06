"""CORE 12.0 – a 0045 sémamigráció generátora (a meglévő journal_entries típuslistát kiegészíti AD_FEE / AD_REFUND típussal)."""
import re, os
API = os.path.join(os.path.dirname(__file__), '..', '..', 'apps', 'api')
import glob
lines = []
for f in sorted(glob.glob(os.path.join(API, 'migrations', '0*.sql'))):
    if os.path.basename(f) >= '0045': continue
    txt = open(f).read()
    lines += re.findall(r'ADD CONSTRAINT journal_entries_type_check CHECK \(type IN \((.*?)\)\);', txt, re.S)
line = lines[-1]   # a legutolsó érvényes típuslista (többsoros utasítás is)
types = re.findall(r"'([A-Z_]+)'", line) + ['AD_FEE', 'AD_REFUND']
tlist = ",".join("'" + t + "'" for t in types)
tc = ("ALTER TABLE journal_entries DROP CONSTRAINT IF EXISTS journal_entries_type_check;\n"
      "ALTER TABLE journal_entries ADD CONSTRAINT journal_entries_type_check CHECK (type IN (" + tlist + "));")
PLACE_KINDS = ['VARMEGYE','VAROS','KERULET','VAROSRESZ','FALU','UTCA','TER','SUGARUT','AUTOPALYA','FOUT','HID','IPARI','LAKOPARK','KIKOTO','REPULOTER','MEZOGAZD','TERMVED','SZIGET','VIZ','SZABADIDO','INTEZMENYI','SZOLGALTATASI_TERULET','BUSZMEGALLO','PARKOLO','TAXIALLOMAS']
INST = ['RENDORKAPITANYSAG','KULONLEGES_EGYSEG','MENTOALLOMAS','KORHAZ','SURGOSSEGI','TUZOLTOSAG','BIROSAG','UGYESZSEG','BV_INTEZET','KORMANYABLAK','VAROSHAZA','ONKORMANYZAT','ADOHATOSAG','KOZPONTI_BANK','AUTOSISKOLA','RENDORAKADEMIA','SZAKKEPZO','KOZLEKEDESI_HATOSAG','KOZUTKEZELO']
RETAIL = ['ELELMISZER','SZUPERMARKET','DOHANYBOLT','BENZINKUT','EV_TOLTO','GYOGYSZERTAR','RUHABOLT','ETTEREM','PEKSEG','KAVEZO','GYORSETTEREM','AUTOKERESKEDES','HASZNALTAUTO','AUTOSZERVIZ','AUTOMOSO','EPITOANYAG','BARKACS','BANKFIOK','BIZTOSITO','INGATLANIRODA','FUTARSZOLGALAT','FUVAROZO','SZALLODA','SZORAKOZOHELY','EDZOTEREM']
FUNCS = INST + RETAIL + ['LAKOEPULET','RAKTAR','GYAR','PARKOLOHAZ','EGYEB']
POINT_KINDS = ['BANK_UGYINTEZES','ATM','TANKOLAS','EV_TOLTES','BOLT_PENZTAR','JAVITAS','AUTOMOSAS','KORHAZ_FELVETEL','MDT_TERMINAL','KORMANYABLAK_UGYFELSZOLGALAT','BIROSAGI_IRODA','ADOUGYINTEZES','VIZSGAHELY','BUSZMEGALLO','TAXIALLOMAS','PARKOLO','JARMU_KIADO','MUNKAHELY','INFORMACIO']
AD_KINDS = ['OPLAKAT','BUSZMEGALLO','KIRAKAT','DIGITALIS','BENZINKUT','VAROSI_INFO','WEB','TELEFON','VALLALKOZAS']
q = lambda L: ",".join("'" + x + "'" for x in L)
tpl = open(os.path.join(os.path.dirname(__file__), 'schema.sql.tpl')).read()
out = (tpl.replace('@PLACE_KINDS@', q(PLACE_KINDS)).replace('@INST@', q(INST)).replace('@RETAIL@', q(RETAIL)).replace('@FUNCS@', q(FUNCS))
          .replace('@POINT_KINDS@', q(POINT_KINDS)).replace('@AD_KINDS@', q(AD_KINDS)).replace('@TYPECHECK@', tc))
open(os.path.join(API, 'migrations', '0045_core120_world_schema.sql'), 'w').write(out)
print('0045 kész,', len(types), 'főkönyvi típus')
