import { BRIDGE_TYPES_V1 } from './bridge.service';
import { Type } from 'class-transformer';
import { ArrayMaxSize, ArrayMinSize, IsArray, IsBoolean, IsIn, IsInt, IsObject, IsOptional, IsString, Length, Matches, Max, Min, ValidateNested } from 'class-validator';

const AMOUNT = /^[1-9][0-9]{0,15}$/;
const AMOUNT0 = /^[0-9]{1,16}$/;
const KEY = { message: 'Hiányzó vagy érvénytelen idempotencia-kulcs.' };
const PERIOD = /^\d{4}-(0[1-9]|1[0-2])$/;
class Char { @IsString() @Length(3, 64) characterId: string; }
class CharKey extends Char { @IsString() @Length(8, 100, KEY) idempotencyKey: string; }
class Reason { @IsString() @Length(5, 300, { message: 'Az indoklás kötelező (5–300 karakter).' }) reason: string; }

// ---------- vállalkozás ----------
export class FoundDto extends CharKey {
  @IsString() @Length(3, 80) name: string;
  @IsIn(['EV', 'KFT', 'BT', 'ZRT']) legalForm: string;
  @Matches(AMOUNT, { message: 'A jegyzett tőke pozitív egész NFt.' }) capital: string;
  @IsString() @Length(3, 64) hqLocationId: string;
  @IsOptional() @IsArray() @ArrayMaxSize(10) @IsString({ each: true }) activities?: string[];
}
export class AddSiteDto extends Char { @IsString() @Length(3, 64) locationId: string; @IsIn(['HQ', 'WAREHOUSE', 'FACTORY', 'SHOP', 'OFFICE', 'FARM']) kind: string; @IsOptional() @IsString() @Length(2, 80) name?: string; }
export class LicenseDto extends CharKey { @IsString() @Length(3, 40) type: string; }
export class AmountKeyDto extends CharKey { @Matches(AMOUNT) amount: string; }
export class OfferSharesDto extends Char { @Matches(/^NB-\d{4,8}$/i) to: string; @IsInt() @Min(1) @Max(10000) shareBps: number; @Matches(AMOUNT0) price: string; }
export class DecideDto extends Char { @IsBoolean() accept: boolean; }
export class OptDecideDto { @IsOptional() @IsString() @Length(3, 64) characterId?: string; @IsBoolean() accept: boolean; }
export class ManagerDto extends Char { @Matches(/^NB-\d{4,8}$/i) target: string; @IsBoolean() manager: boolean; }
export class ForSaleDto extends Char { @IsOptional() @Matches(AMOUNT) price: string | null; }
export class BuyBizDto extends CharKey { @IsOptional() @Matches(AMOUNT) expectedPrice?: string; }
export class CharKeyDto extends CharKey {}
export class CharDto extends Char {}

// ---------- termelés ----------
export class ImportDto extends CharKey { @IsString() @Length(2, 40) sourceCode: string; @IsInt() @Min(1) @Max(100000) quantity: number; @IsString() @Length(3, 64) siteId: string; @IsOptional() @Matches(AMOUNT) expectedUnitPrice?: string; }
export class ProduceDto extends CharKey { @IsString() @Length(2, 40) recipeCode: string; @IsInt() @Min(1) @Max(100) batches: number; @IsString() @Length(3, 64) siteId: string; @IsOptional() @IsString() @Length(3, 64) outputSiteId?: string; }

// ---------- logisztika ----------
class ShipItem { @IsString() @Length(2, 40) item: string; @IsInt() @Min(1) @Max(1000000) qty: number; }
export class ShipmentDto extends CharKey {
  @IsString() @Length(3, 64) fromSiteId: string; @IsString() @Length(3, 64) toSiteId: string;
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(20) @ValidateNested({ each: true }) @Type(() => ShipItem) items: ShipItem[];
  @Matches(AMOUNT) fee: string; @IsOptional() @Matches(AMOUNT0) goodsValue?: string;
  @IsInt() @Min(1) @Max(720) deadlineHours: number; @IsOptional() @IsString() @Length(3, 64) carrierBusinessId?: string;
}
export class AcceptShipDto extends Char { @IsString() @Length(3, 64) carrierBusinessId: string; }
export class PickupDto extends Char { @IsOptional() @IsString() @Length(36, 36) vehicleId?: string; }
export class DeliverDto extends Char { @IsOptional() @IsInt() @Min(0) @Max(100) damagePct?: number; }
export class ReceiveDto extends Char { @IsOptional() @IsString() @Length(8, 100) idempotencyKey?: string; }
export class CancelShipDto extends Char { @IsOptional() @IsString() @Length(0, 300) reason?: string; }

// ---------- kiskereskedelem ----------
export class OpenShopDto extends Char { @IsString() @Length(3, 64) siteId: string; @IsString() @Length(3, 30) shopType: string; @IsString() @Length(2, 80) name: string; }
export class PriceDto extends Char { @IsString() @Length(2, 40) itemCode: string; @IsOptional() @Matches(AMOUNT) price: string | null; }
export class RetailBuyDto extends CharKey { @IsString() @Length(2, 40) itemCode: string; @IsInt() @Min(1) @Max(100) quantity: number; @IsIn(['CASH', 'CARD']) payMethod: 'CASH' | 'CARD'; @IsOptional() @Matches(AMOUNT) expectedPrice?: string; }

// ---------- munka ----------
export class PostingDto {
  @IsOptional() @IsString() @Length(3, 64) characterId?: string; @IsOptional() @IsString() @Length(3, 64) businessId?: string;
  @IsString() @Length(2, 30) jobCode: string; @IsOptional() @IsString() @Length(3, 100) title?: string; @IsOptional() @IsString() @Length(0, 2000) description?: string;
  @IsOptional() @Matches(AMOUNT) rate?: string; @IsOptional() @IsInt() @Min(1) @Max(100) slots?: number; @IsOptional() @IsString() @Length(3, 64) locationId?: string; @IsOptional() @IsString() @Length(0, 80) workHours?: string;
  // CORE 9.0 WORKFORCE – foglalkoztatási feltételek
  @IsOptional() @IsIn(['FULL', 'PART', 'CASUAL']) employmentType?: 'FULL' | 'PART' | 'CASUAL'; @IsOptional() @IsInt() @Min(1) @Max(48) weeklyHours?: number; @IsOptional() @IsInt() @Min(0) @Max(90) trialDays?: number;
  @IsOptional() @IsInt() @Min(0) @Max(3000) commissionBps?: number; @IsOptional() @IsString() @Length(2, 30) profession?: string;
}
export class ApplyDto extends Char { @IsOptional() @IsString() @Length(0, 1000) message?: string; }
export class EndContractDto extends Char { @IsOptional() @IsString() @Length(0, 300) reason?: string; }
export class MockShiftDto extends Char { @IsString() @Length(3, 64) contractId: string; @IsIn(['START', 'END']) action: 'START' | 'END'; @IsOptional() @IsInt() @Min(0) @Max(10000) units?: number; @IsOptional() @IsInt() @Min(0) @Max(960) minutes?: number; }

// ---------- bank ----------
export class LoanApplyDto extends CharKey { @IsString() @Length(2, 30) productCode: string; @Matches(AMOUNT) amount: string; @IsInt() @Min(1) @Max(360) termMonths: number; @IsOptional() @IsString() @Length(3, 64) businessId?: string; @IsOptional() @IsString() @Length(3, 64) collateralId?: string; }
export class LoanPreviewDto { @IsString() @Length(2, 30) productCode: string; @Matches(AMOUNT) amount: string; @IsInt() @Min(1) @Max(360) termMonths: number; }
export class CardDto extends Char { @IsOptional() @IsIn(['ACTIVE', 'BLOCKED', 'CANCELLED']) status?: 'ACTIVE' | 'BLOCKED' | 'CANCELLED'; @IsOptional() @Matches(AMOUNT) dailyLimit?: string; }

// ---------- tulajdonosi / állami ----------
export class CapitalizeDto extends Reason { @Matches(AMOUNT) amount: string; @IsString() @Length(8, 100, KEY) idempotencyKey: string; @IsOptional() @IsString() @Length(2, 10) bankCode?: string; }
export class BankUpdateDto extends Reason { @IsOptional() @Matches(AMOUNT0) minReserve?: string; @IsOptional() @IsInt() @Min(100) @Max(10000) maxExposureBps?: number; }
export class GovPayDto extends Reason { @IsIn(['PROCUREMENT', 'SUBSIDY']) kind: 'PROCUREMENT' | 'SUBSIDY'; @IsString() @Length(3, 64) businessId: string; @Matches(AMOUNT) amount: string; @IsString() @Length(3, 200) description: string; @IsString() @Length(8, 100, KEY) idempotencyKey: string; }
export class FineDto extends Reason { @IsOptional() @IsString() @Length(3, 64) businessId?: string; @IsOptional() @IsString() @Length(3, 64) characterId?: string; @Matches(AMOUNT) amount: string; @IsString() @Length(8, 100, KEY) idempotencyKey: string; }
export class BudgetDto extends Reason { @Matches(PERIOD) period: string; @IsString() @Length(2, 80) category: string; @IsIn(['IN', 'OUT']) direction: 'IN' | 'OUT'; @Matches(AMOUNT0) planned: string; }
export class PeriodDto { @Matches(PERIOD, { message: 'Időszak: ÉÉÉÉ-HH.' }) period: string; }
export class BizStatusDto extends Reason { @IsIn(['ACTIVE', 'SUSPENDED']) status: 'ACTIVE' | 'SUSPENDED'; }
export class CatalogPatchDto extends Reason { @IsObject() changes: Record<string, any>; }
export class CatalogCreateDto extends Reason { @IsObject() data: Record<string, any>; }
export class BridgeClientDto extends Reason { @IsString() @Length(3, 60) name: string; @IsIn(['MOCK', 'LIVE', 'FIVEM_DEV']) mode: 'MOCK' | 'LIVE' | 'FIVEM_DEV'; }

// ---------- Game Bridge ----------
export class BridgeEventDto {
  @IsString() @Length(8, 100) eventId: string;
  @IsIn(['1']) apiVersion: string;
  @IsIn(BRIDGE_TYPES_V1) type: string;
  @IsString() @Length(10, 40) occurredAt: string;
  @IsObject() payload: Record<string, any>;
}
