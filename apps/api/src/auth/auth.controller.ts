import { Body, Controller, Delete, Get, HttpCode, Param, Post, Req, Res } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import type { Request, Response } from 'express';
import { AuthService, Ctx } from './auth.service';
import { ChangePasswordDto, CodeDto, Disable2faDto, EmailDto, LoginDto, MfaLoginDto, RefreshDto, RegisterDto, ResetPasswordDto, TokenDto } from './dto';
import { AuthUser, ClientIp, CurrentUser, Public } from '../common/auth.decorators';
import { config } from '../config/config';

const COOKIE = 'nem_rt';
const ctx = (req: Request, ip: string): Ctx => ({ ip, ua: req.headers['user-agent'] as string });
const native = (req: Request) => req.headers['x-nemesis-client'] === 'native';

@ApiTags('auth')
@Controller('auth')
export class AuthController {
  constructor(private auth: AuthService) {}

  private setCookie(res: Response, rt: string) {
    res.cookie(COOKIE, rt, { httpOnly: true, sameSite: 'strict', secure: config.cookieSecure, path: '/api/auth', maxAge: config.refreshTtlDays * 86400000 });
  }
  private out(req: Request, res: Response, r: { accessToken: string; refreshToken: string; expiresIn: number }) {
    this.setCookie(res, r.refreshToken);
    return native(req) ? r : { accessToken: r.accessToken, expiresIn: r.expiresIn };
  }

  @Public() @Post('register') register(@Body() d: RegisterDto, @Req() req: Request, @ClientIp() ip: string) { return this.auth.register(d, ctx(req, ip)); }
  @Public() @Post('verify-email') @HttpCode(200) verify(@Body() d: TokenDto) { return this.auth.verifyEmail(d.token); }
  @Public() @Post('resend-verification') @HttpCode(200) resend(@Body() d: EmailDto, @Req() req: Request, @ClientIp() ip: string) { return this.auth.resendVerification(d.email, ctx(req, ip)); }

  @Public() @Post('login') @HttpCode(200)
  async login(@Body() d: LoginDto, @Req() req: Request, @Res({ passthrough: true }) res: Response, @ClientIp() ip: string) {
    const r: any = await this.auth.login(d, ctx(req, ip));
    return r.mfaRequired ? r : this.out(req, res, r);
  }
  @Public() @Post('login/mfa') @HttpCode(200)
  async loginMfa(@Body() d: MfaLoginDto, @Req() req: Request, @Res({ passthrough: true }) res: Response, @ClientIp() ip: string) {
    return this.out(req, res, await this.auth.loginMfa(d, ctx(req, ip)));
  }
  @Public() @Post('refresh') @HttpCode(200)
  async refresh(@Body() d: RefreshDto, @Req() req: Request, @Res({ passthrough: true }) res: Response, @ClientIp() ip: string) {
    const rt = (req as any).cookies?.[COOKIE] || d.refreshToken;
    return this.out(req, res, await this.auth.refresh(rt, ctx(req, ip)));
  }
  @Post('logout') @HttpCode(200)
  async logout(@CurrentUser() u: AuthUser, @Res({ passthrough: true }) res: Response) { res.clearCookie(COOKIE, { path: '/api/auth' }); return this.auth.logout(u.sid); }
  @Post('logout-all') @HttpCode(200)
  async logoutAll(@CurrentUser() u: AuthUser, @Res({ passthrough: true }) res: Response) { res.clearCookie(COOKIE, { path: '/api/auth' }); await this.auth.revokeAll(u.id, 'LOGOUT_ALL'); return { ok: true }; }

  @Get('me') me(@CurrentUser() u: AuthUser) { return this.auth.me(u.id); }
  @Get('sessions') sessions(@CurrentUser() u: AuthUser) { return this.auth.sessions(u.id, u.sid); }
  @Delete('sessions/:id') async revoke(@CurrentUser() u: AuthUser, @Param('id') id: string) { await this.auth.revokeSession(id, 'USER_REVOKED', u.id); return { ok: true }; }

  @Public() @Post('forgot-password') @HttpCode(200) forgot(@Body() d: EmailDto, @Req() req: Request, @ClientIp() ip: string) { return this.auth.forgotPassword(d.email, ctx(req, ip)); }
  @Public() @Post('reset-password') @HttpCode(200) reset(@Body() d: ResetPasswordDto, @Req() req: Request, @ClientIp() ip: string) { return this.auth.resetPassword(d.token, d.password, ctx(req, ip)); }
  @Post('password') @HttpCode(200) change(@CurrentUser() u: AuthUser, @Body() d: ChangePasswordDto) { return this.auth.changePassword(u.id, u.sid, d.current, d.password); }

  @Post('2fa/setup') @HttpCode(200) setup(@CurrentUser() u: AuthUser) { return this.auth.setup2fa(u.id); }
  @Post('2fa/enable') @HttpCode(200) enable(@CurrentUser() u: AuthUser, @Body() d: CodeDto) { return this.auth.enable2fa(u.id, d.code); }
  @Post('2fa/disable') @HttpCode(200) disable(@CurrentUser() u: AuthUser, @Body() d: Disable2faDto) { return this.auth.disable2fa(u.id, d.password, d.code); }
}
