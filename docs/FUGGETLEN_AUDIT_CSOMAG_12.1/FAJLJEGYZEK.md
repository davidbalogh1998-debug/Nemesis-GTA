# Fájljegyzék – biztonságkritikus fájlok (SHA-256)

Készült a `0a46d0db0547` commit munkakönyvtárából. Az auditor a saját példányán ellenőrizheti: `sha256sum <fájl>`.

## Hitelesítés, munkamenet, jogosultság

| Fájl | Sorok | SHA-256 |
|---|---:|---|
| `apps/api/src/auth/auth.service.ts` | 271 | `6e5b8622ba023ab801c810d1c4a09b8fca7c91c394c0a6bac5fe1eeb6fc892bb` |
| `apps/api/src/auth/auth.controller.ts` | 60 | `8764d2c2e15d568267ab56599e7f3740897a25d3a8dbb6981c536013f97b686d` |
| `apps/api/src/auth/dto.ts` | 18 | `de12919e5cd165a9f7755a17784373bf29052bfee498c32c1744c148052c81d8` |
| `apps/api/src/auth/auth.module.ts` | 11 | `0fa12e57dad468439eb3bd4b90afedfba53b8ee9cc38c8ce06f4511c7774e3a3` |
| `apps/api/src/common/auth.guard.ts` | 47 | `f087d6c84500139ef9d9105b7cb848f640780879f05912410d092d8a917bd757` |
| `apps/api/src/common/auth.decorators.ts` | 12 | `9493ecfa188b8978dee9d2aaf44d630e92528ba16cbe31e850b0d8411254cf9f` |
| `apps/api/src/common/roles.ts` | 37 | `cafc5a6ec24a04f04346d67a42cb800cd0d0b28fb0c11bc10914c0108b67aa17` |
| `apps/api/src/admin/admin.controller.ts` | 105 | `1664178eb655c0eed45a55296974e8139885c93498706cd36a90c2a1015889d3` |

## Konfiguráció, indulás, DB

| Fájl | Sorok | SHA-256 |
|---|---:|---|
| `apps/api/src/config/config.ts` | 126 | `67944cfd01bd6abaf30d71a90b084b3c3e9b3e1b05826eabf891f9e80430261e` |
| `apps/api/src/main.ts` | 111 | `8e2a750303badd68ae6afeafb0c84ae9be9d87f29dc200917acb44b17c2784c7` |
| `apps/api/src/db/db.service.ts` | 32 | `791d200f4da3450ecd06e0a41a4698c70e543ee9500423480f78ace3e2887a0a` |
| `apps/api/src/db/redis.service.ts` | 17 | `e3c21b6bcf0f8aa978df044a324d8b39719e695d4ca0a3ebf852c94d7d48eab9` |
| `apps/api/src/db/migrate.ts` | 72 | `57ebc82f8d3a9fe7782e65d830347839216a388afa7b5b94de9cab623af57864` |
| `apps/api/src/economy/devmoney.guard.ts` | 32 | `19793df7f827e11bca3012e8e256e0f42e08b6317cd9c01feb166c65a2f55d09` |
| `infra/postgres/app-role.sql` | 29 | `1a8985ca91f821165d1c08123caaaa4a34535939592ebbcb457fa28f63dd210c` |

## Főkönyv és pénzmozgás

| Fájl | Sorok | SHA-256 |
|---|---:|---|
| `apps/api/src/economy/ledger.service.ts` | 130 | `1334bdd8046640219c11ac30ed5feb9684d3ff5f56e20ef557871368fb19efc7` |
| `apps/api/src/economy/economy.service.ts` | 233 | `e8035fa445b4238088977806f5905ddb396f50f46e819dacc21cfe31634b5fb1` |
| `apps/api/src/economy/economy.controller.ts` | 39 | `b470bf320d0993fd97b2f4cacb102bff76643bb68caece67eb5725835c3cf7f6` |

## Külső adapterek (bridge, FiveM)

| Fájl | Sorok | SHA-256 |
|---|---:|---|
| `apps/api/src/biz/bridge.service.ts` | 135 | `4f8591113e912b8273dfb46b7eeb4b2a6612bd1f87dbcd8e7f03528ed936ce88` |
| `apps/api/src/fivem/fivem.service.ts` | 757 | `40e721eee82b9fe0784186711e96a0ebd48f3dd1dab1ac5202a0e059f6b88131` |
| `apps/api/src/fivem/fivem.controller.ts` | 39 | `156931120646ec1d8086a31a48fade9e2ce9d674a3bbc389166b54362ea0ecf7` |
| `fivem/resources/[nemesis]/nemesis-bridge/server/main.lua` | 286 | `e8062efdb53b676dacb5c9e9dc62ffc66947a76587b51cc5a0658d9d36c29b7b` |

## Valós idejű kommunikáció és fájlok

| Fájl | Sorok | SHA-256 |
|---|---:|---|
| `apps/api/src/connect/ws.gateway.ts` | 205 | `824191c9b5118f7b1ee2537a908ef0b9fc44f196d91826236fc54e9d2e281afc` |
| `apps/api/src/connect/files.service.ts` | 169 | `9c716a67db0833faa618c57096e2adf69d779661d18ad6dd93b3067b8e059f77` |
| `apps/api/src/connect/connect.controller.ts` | 138 | `98193c728cbaf27e1a5e46b74d7e2fe9014a45e0d9af1266a7519f2de5716de5` |
| `apps/api/src/mail/mail.service.ts` | 33 | `896c270b67d71d4c57b955f7267847f1aea3989e104f364f7b599d28d243e9fe` |

## Web és kiszolgálás

| Fájl | Sorok | SHA-256 |
|---|---:|---|
| `apps/web/src/app.js` | 3714 | `02c7e016b099f5ace7979452eb2e64da2c839b38956e983d5ca9f3e7a5bf9916` |
| `apps/web/src/world.js` | 244 | `ea894868b2db7e6b04c23115f5e0d0f1d927c475e626c460f8f71440efbdf895` |
| `apps/web/src/wf.js` | 256 | `9e520dd68755453d92688c4e90e021c4a97ce00c87c27ed89817bcd2b4fc6c02` |
| `apps/web/src/police.js` | 280 | `9e7d9d3eb2154f620dc447839ab56829b09781a183b5ec9daad17b182a217bd1` |
| `infra/caddy/Caddyfile` | 42 | `a10f7e499d84f56b16e09f5269b23d764bb50fd756e68cfb5b4f7e622e04a518` |
| `scripts/dev-proxy.js` | 52 | `5d4010e9c489db0c46d6fc3addc9416d673d7c866665e7c391b9ff25dc3d20f0` |
| `docker-compose.yml` | 117 | `d58c703c5929e6c8b00696aef729d7e901d9606ed922e2843549af8fb3240475` |
| `docker-compose.prod.yml` | 20 | `9e43a0aa11d202220781450d43be08df99ba4d4c85dd2df95be43ebf857c6ecf` |
| `apps/api/Dockerfile` | 23 | `ee1d260a98b3a6c64cf533f03e3934c05cda3ac2d7a7146770cac1567b1ce269` |
| `scripts/backup-loop.sh` | 22 | `001943fd03683e139563197e8d0283bc66a51d10ff1176d7dee7403882d6a3e1` |

## Párhuzamosság / DB-kapcsolatkészlet (3.9)

| Fájl | Sorok | SHA-256 |
|---|---:|---|
| `apps/api/src/life/life.core.ts` | 142 | `0f4fbe277398266c2db8b70ce2ad516bd839e554858d348c5ee5cfa40534a9e6` |
| `apps/api/src/life/vitals.service.ts` | 168 | `bee4342da0ea052e84df7cb9ed050e7190dc76cfa0f16bde4eb63278d6ba2a89` |
| `apps/api/src/life/phone.service.ts` | 438 | `2d28899e7e7ef3b17e611c91b65c6b93d3bbfd46570f6036760a05d11277ee02` |

## CORE 13.0 NUI (Player Experience)

| Fájl | Sorok | SHA-256 |
|---|---:|---|
| `apps/api/src/fivem/ui-ops.ts` | 147 | `ab8ba17f3cd69b50032089b074653c21a6ea936e218c5a6ea1820d37b64cac38` |
| `apps/api/test/core130.nui.e2e.spec.ts` | 204 | `685275a9b315fa1c3c9b75f3a260ae24ce0d324ad90e413b5974178b5e8b373b` |
| `fivem/resources/[nemesis-ui]/nemesis-ui/server/main.lua` | 133 | `1e4908aa31dded6f45225e8f08527147239e76137a56465bb89e90f3759dacae` |
| `fivem/resources/[nemesis-ui]/nemesis-ui/client/main.lua` | 205 | `42493acf5fef8b2ed2e7f820e7432e54e47aa2571124a104e0796a3f8688c9ef` |
| `fivem/resources/[nemesis-ui]/nemesis-ui/html/js/core.js` | 140 | `5a302e9d5a0d02fc023730dbb2fd8f92e4c35e530b0d0dfe1ab115384c04cee5` |
| `fivem/resources/[nemesis-ui]/nemesis-ui/html/js/preview.js` | 123 | `90f7ccff4061e0486212d4c14f5bb2b9b2c3a1fa54f2dc82d5d98b086f6908f1` |

## Biztonsági eszközök és tesztek

| Fájl | Sorok | SHA-256 |
|---|---:|---|
| `scripts/security/scan_secrets.py` | 92 | `3c90797995d2d69f0e32ef02668463b54fe9567a0389d25a3c7e0c893d39ed7d` |
| `scripts/security/xss_seed.py` | 29 | `137157ea1a5493d840569c464184ef6fbc5f72dbf0858c0edc582865eb15e49a` |
| `scripts/security/xss_crawl.js` | 40 | `f1416bb30880b85f07edd0998f691361fd7a7b2bde538e0ddd333cbd8ca3db4b` |
| `apps/api/test/core121.security.e2e.spec.ts` | 153 | `62c1ea35df7bcaac5c00401fa3d68d50556dada0f3a375eeff200d6a51cfda7b` |
| `apps/api/test/security.e2e.spec.ts` | 45 | `17fe93d78742b7131d99197eda85787550d405dbb978ea619a3c57091becc11b` |
| `apps/api/test/mail.smtp.spec.ts` | 86 | `775f49d3ece4518a6a3b9ad05d4ea2835a968463f75eb3708f684711c509cc25` |

