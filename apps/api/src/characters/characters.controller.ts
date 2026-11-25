import { Body, Controller, Get, Param, Patch, Post } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { CharactersService } from './characters.service';
import { AdminCharacterDto, CreateCharacterDto, UpdateCharacterDto } from './dto';
import { AuthUser, ClientIp, CurrentUser, RequirePerms } from '../common/auth.decorators';

@ApiTags('characters')
@Controller('characters')
export class CharactersController {
  constructor(private s: CharactersService) {}
  @Get() @RequirePerms('characters.own') list(@CurrentUser() u: AuthUser) { return this.s.list(u); }
  @Post() @RequirePerms('characters.own') create(@CurrentUser() u: AuthUser, @Body() d: CreateCharacterDto, @ClientIp() ip: string) { return this.s.create(u, d, ip); }
  @Get('lookup/:publicId') @RequirePerms('economy.use') lookup(@Param('publicId') id: string) { return this.s.lookup(id); }
  @Get(':id') get(@CurrentUser() u: AuthUser, @Param('id') id: string) { return this.s.get(u, id); }
  @Patch(':id') @RequirePerms('characters.own') update(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() d: UpdateCharacterDto) { return this.s.update(u, id, d); }
  @Patch(':id/admin') @RequirePerms('characters.manage') adminUpdate(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() d: AdminCharacterDto) { return this.s.adminUpdate(u, id, d); }
}
