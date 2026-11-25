import { IsIn, IsOptional, IsString, Length, Matches } from 'class-validator';
const AMOUNT = /^[1-9][0-9]{0,15}$/;
export class TransferDto {
  @IsString() @Length(4, 40) to: string;
  @Matches(AMOUNT, { message: 'Az összeg pozitív egész szám (NFt).' }) amount: string;
  @IsOptional() @IsString() @Length(0, 80) reference?: string;
  @IsString() @Length(8, 100) idempotencyKey: string;
}
export class MoveDto {
  @IsIn(['CASH_DEPOSIT', 'CASH_WITHDRAW', 'SAVINGS_DEPOSIT', 'SAVINGS_WITHDRAW']) op: 'CASH_DEPOSIT' | 'CASH_WITHDRAW' | 'SAVINGS_DEPOSIT' | 'SAVINGS_WITHDRAW';
  @Matches(AMOUNT, { message: 'Az összeg pozitív egész szám (NFt).' }) amount: string;
  @IsString() @Length(8, 100) idempotencyKey: string;
}
export class MintDto { @Matches(AMOUNT) amount: string; @IsString() @Length(3, 150) reason: string; @IsString() @Length(8, 100) idempotencyKey: string; }
export class GrantDto { @Matches(/^NB-\d{4,8}$/i) characterId: string; @Matches(AMOUNT) amount: string; @IsString() @Length(3, 150) reason: string; @IsString() @Length(8, 100) idempotencyKey: string; }
export class FreezeDto { @Matches(/^NFT-\d{4,}-\d{4}-\d{4}$/) number: string; frozen: boolean; @IsString() @Length(3, 150) reason: string; }
