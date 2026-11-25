import { IsBoolean, IsEmail, IsInt, IsOptional, IsString, Length, Matches, Max, Min } from 'class-validator';
const PW = /^(?=.*[A-Za-zÁÉÍÓÖŐÚÜŰáéíóöőúüű])(?=.*\d).{10,128}$/;
export class RegisterDto {
  @IsEmail({}, { message: 'Érvénytelen e-mail-cím.' }) email: string;
  @Matches(/^[A-Za-z0-9_.-]{3,24}$/, { message: 'A felhasználónév 3–24 karakter: betű, szám, _ . -' }) username: string;
  @Matches(PW, { message: 'A jelszó legalább 10 karakter, betűt és számot is tartalmazzon.' }) password: string;
  @IsInt() @Min(1900) @Max(2100) birthYear: number;
  @IsBoolean() acceptRules: boolean;
}
export class TokenDto { @IsString() @Length(10, 200) token: string; }
export class EmailDto { @IsEmail({}, { message: 'Érvénytelen e-mail-cím.' }) email: string; }
export class LoginDto { @IsString() @Length(3, 254) login: string; @IsString() @Length(1, 128) password: string; }
export class MfaLoginDto { @IsString() mfaToken: string; @IsString() @Length(6, 20) code: string; }
export class ResetPasswordDto { @IsString() token: string; @Matches(PW, { message: 'A jelszó legalább 10 karakter, betűt és számot is tartalmazzon.' }) password: string; }
export class ChangePasswordDto { @IsString() current: string; @Matches(PW, { message: 'A jelszó legalább 10 karakter, betűt és számot is tartalmazzon.' }) password: string; }
export class CodeDto { @IsString() @Length(6, 6) code: string; }
export class Disable2faDto { @IsString() password: string; @IsString() @Length(6, 20) code: string; }
export class RefreshDto { @IsOptional() @IsString() refreshToken?: string; }
