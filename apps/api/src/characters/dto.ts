import { IsDateString, IsIn, IsOptional, IsString, IsUrl, Length, Matches } from 'class-validator';
const NAME = /^[A-ZÁÉÍÓÖŐÚÜŰ][a-záéíóöőúüű]+(?:[ -][A-ZÁÉÍÓÖŐÚÜŰ][a-záéíóöőúüű]+)*$/;
export class CreateCharacterDto {
  @Matches(NAME, { message: 'A vezetéknév nagybetűvel kezdődő magyar név legyen.' }) @Length(2, 40) lastName: string;
  @Matches(NAME, { message: 'A keresztnév nagybetűvel kezdődő magyar név legyen.' }) @Length(2, 40) firstName: string;
  @IsDateString({}, { message: 'Érvénytelen születési dátum.' }) birthDate: string;
  @IsIn(['FERFI', 'NO', 'EGYEB']) gender: 'FERFI' | 'NO' | 'EGYEB';
  @IsOptional() @IsString() @Length(2, 40) nationality?: string;
  @IsString() @Length(5, 120) address: string;
  @IsOptional() @IsString() @Length(0, 4000) backstory?: string;
  @IsOptional() @IsString() @Length(2, 80) education?: string;
}
export class UpdateCharacterDto {
  @IsOptional() @IsString() @Length(5, 120) address?: string;
  @IsOptional() @IsUrl({ protocols: ['https'], require_protocol: true }) photoUrl?: string;
  @IsOptional() @IsString() @Length(0, 4000) backstory?: string;
}
export class AdminCharacterDto {
  @IsOptional() @Matches(NAME) lastName?: string;
  @IsOptional() @Matches(NAME) firstName?: string;
  @IsOptional() @IsIn(['ACTIVE', 'LOCKED', 'DECEASED', 'ARCHIVED']) status?: 'ACTIVE' | 'LOCKED' | 'DECEASED' | 'ARCHIVED';
  @IsOptional() @IsString() @Length(2, 80) job?: string;
  @IsString() @Length(3, 150) reason: string;
}
