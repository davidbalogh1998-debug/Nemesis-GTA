import { Body, Controller, Get, HttpCode, NotFoundException, Param, Patch, Post, Query, Res } from '@nestjs/common';
import { existsSync, readFileSync } from 'fs';
import { join, normalize } from 'path';
import { ASSETS_DIR } from './paths';
import { ApiTags } from '@nestjs/swagger';
import { AuthUser, CurrentUser, Public, RequirePerms } from '../common/auth.decorators';
import { HuService } from './hu.service';

/** CORE 11.0 – Magyarosítás: nyilvános katalógus-adatok és játékos-ügyintézés */
@ApiTags('hungarian')
@Controller('hu')
export class HuController {
  constructor(private s: HuService) {}
  @Get('brands') @Public() brands() { return this.s.brands(); }
  /** az eszközcsomag képei a webes katalógushoz (csak PNG/SVG, csak az assets-hu könyvtárból, letiltott eszköz nem szolgálható ki) */
  @Get('files/:dir/:id/:file') @Public() async file(@Param('dir') dir: string, @Param('id') id: string, @Param('file') file: string, @Res() res: any) {
    if (!['brands', 'emblems', 'liveries', 'plates', 'uniforms'].includes(dir) || !/^[A-Z0-9_]{2,40}$/.test(id) || !/^[a-z0-9_]{2,40}\.(png|svg)$/.test(file)) throw new NotFoundException();
    const pre = { brands: 'HU-BRAND-', emblems: 'HU-EMBLEM-', liveries: 'HU-LIVERY-', plates: 'HU-PLATE-', uniforms: 'HU-UNIFORM-' } as any;
    if (!(await this.s.isServable(pre[dir] + id))) throw new NotFoundException();
    const p = join(ASSETS_DIR, normalize(`${dir}/${id}/${file}`)); if (!p.startsWith(ASSETS_DIR) || !existsSync(p)) throw new NotFoundException();
    res.setHeader('Content-Type', file.endsWith('.svg') ? 'image/svg+xml' : 'image/png'); res.setHeader('Cache-Control', 'public, max-age=300'); res.setHeader('X-Content-Type-Options', 'nosniff');
    if (file.endsWith('.svg')) res.setHeader('Content-Security-Policy', "default-src 'none'; style-src 'unsafe-inline'");
    res.send(readFileSync(p));
  }
  @Get('plates/templates') @Public() plates() { return this.s.plateTemplates(); }
  @Get('uniforms') @Public() uniforms() { return this.s.uniforms(); }
  @Post('plates/request') @HttpCode(200) @RequirePerms('assets.own') plateReq(@CurrentUser() u: AuthUser, @Body() d: any) { return this.s.plateRequest(u, d); }
  @Get('plates/vehicles/:id') @RequirePerms('assets.own') plateHist(@CurrentUser() u: AuthUser, @Param('id') id: string, @Query('characterId') cid: string) { return this.s.plateHistory(u, cid, id); }
  @Post('service-vehicles/:id/checkout') @HttpCode(200) @RequirePerms('assets.own') checkout(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() d: any) { return this.s.checkoutServiceVehicle(u, id, d); }
}

/** Owner Control Center – Magyarosítás: márkák, eszközök (verzió, licenc, méret, ellenőrzés, engedélyezés), katalógus-ellenőrzés */
@ApiTags('owner')
@Controller('owner/hu')
export class HuOwnerController {
  constructor(private s: HuService) {}
  @Get('assets') @RequirePerms('economy.manage') assets(@Query() q: any) { return this.s.assets(q); }
  @Post('assets/import') @HttpCode(200) @RequirePerms('economy.manage') imp(@CurrentUser() u: AuthUser, @Body() d: any) { return this.s.importManifest(u, d); }
  @Post('assets/verify') @HttpCode(200) @RequirePerms('economy.manage') verifyAll(@CurrentUser() u: AuthUser) { return this.s.verifyAll(u); }
  @Post('assets/:id/verify') @HttpCode(200) @RequirePerms('economy.manage') verify(@Param('id') id: string) { return this.s.verify(null, id); }
  @Post('assets/:id/enabled') @HttpCode(200) @RequirePerms('economy.manage') enable(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() d: any) { return this.s.setEnabled(u, id, d); }
  @Patch('brands/:code') @RequirePerms('economy.manage') brand(@CurrentUser() u: AuthUser, @Param('code') code: string, @Body() d: any) { return this.s.updateBrand(u, code, d); }
  @Get('catalog-check') @RequirePerms('economy.manage') check() { return this.s.catalogCheck(); }
}
