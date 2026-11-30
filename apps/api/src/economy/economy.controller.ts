import { Body, Controller, Get, HttpCode, Param, Post, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { EconomyService } from './economy.service';
import { LedgerService } from './ledger.service';
import { RedisService } from '../db/redis.service';
import { attachRedis, snapshot } from './ledger-metrics';
import { FreezeDto, GrantDto, MintDto, MoveDto, TransferDto } from './dto';
import { AuthUser, CurrentUser, RequirePerms } from '../common/auth.decorators';

@ApiTags('economy')
@Controller('economy')
export class EconomyController {
  constructor(private eco: EconomyService) {}
  @Get(':cid/summary') @RequirePerms('economy.use') summary(@CurrentUser() u: AuthUser, @Param('cid') cid: string) { return this.eco.summary(u, cid); }
  @Get(':cid/transactions') @RequirePerms('economy.use')
  history(@CurrentUser() u: AuthUser, @Param('cid') cid: string, @Query('kind') kind?: string, @Query('limit') limit?: string, @Query('before') before?: string, @Query('type') type?: 'in' | 'out') {
    return this.eco.history(u, cid, { kind, limit: limit ? +limit : undefined, before, type });
  }
  @Post(':cid/transfer') @HttpCode(200) @RequirePerms('economy.use')
  transfer(@CurrentUser() u: AuthUser, @Param('cid') cid: string, @Body() d: TransferDto) { return this.eco.transfer(u, cid, { ...d, amount: BigInt(d.amount) }); }
  @Post(':cid/move') @HttpCode(200) @RequirePerms('economy.use')
  move(@CurrentUser() u: AuthUser, @Param('cid') cid: string, @Body() d: MoveDto) { return this.eco.move(u, cid, d.op, BigInt(d.amount), d.idempotencyKey); }
}

@ApiTags('admin-economy')
@Controller('admin/economy')
export class AdminEconomyController {
  constructor(private eco: EconomyService, private ledger: LedgerService, redis: RedisService) { attachRedis(redis.client); }
  /** CORE 8.1: főkönyvi zárolási metrikák (LEDGER_METRICS=1 mellett gyűjt) – ?reset=1 a lekérdezés után nulláz */
  @Get('ledger-metrics') @RequirePerms('economy.read_all') metrics(@Query('reset') r?: string) { return snapshot(r === '1'); }
  @Get('stats') @RequirePerms('economy.read_all') stats() { return this.eco.stats(); }
  @Get('verify') @RequirePerms('economy.verify') verify() { return this.ledger.verify(); }
  @Post('mint') @HttpCode(200) @RequirePerms('economy.mint') mint(@CurrentUser() u: AuthUser, @Body() d: MintDto) { return this.eco.mint(u, BigInt(d.amount), d.reason, d.idempotencyKey); }
  @Post('grant') @HttpCode(200) @RequirePerms('economy.grant') grant(@CurrentUser() u: AuthUser, @Body() d: GrantDto) { return this.eco.grantOrCharge(u, 'GRANT', d.characterId, BigInt(d.amount), d.reason, d.idempotencyKey); }
  @Post('charge') @HttpCode(200) @RequirePerms('economy.charge') charge(@CurrentUser() u: AuthUser, @Body() d: GrantDto) { return this.eco.grantOrCharge(u, 'CHARGE', d.characterId, BigInt(d.amount), d.reason, d.idempotencyKey); }
  @Post('freeze') @HttpCode(200) @RequirePerms('economy.freeze') freeze(@CurrentUser() u: AuthUser, @Body() d: FreezeDto) { return this.eco.setFrozen(u, d.number, !!d.frozen, d.reason); }
  @Post('snapshot') @HttpCode(200) @RequirePerms('economy.verify') snapshot() { return this.eco.snapshot(); }
  @Post('interest/run') @HttpCode(200) @RequirePerms('economy.verify') interest() { return this.eco.accrueInterest(); }
}
