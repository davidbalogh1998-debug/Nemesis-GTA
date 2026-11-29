import { Type } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsDefined, IsBoolean, IsIn, IsInt, IsNumber, IsObject, IsOptional, IsString, Length, Matches, Max, Min, ValidateNested } from 'class-validator';
const AMOUNT = /^[1-9][0-9]{0,15}$/;
const KEY = { message: 'Hiányzó vagy érvénytelen idempotencia-kulcs.' };
class CharKey { @IsString() @Length(3, 64) characterId: string; @IsString() @Length(8, 100, KEY) idempotencyKey: string; }

export class BuyVehicleDto extends CharKey {
  @IsString() @Length(2, 40) modelCode: string;
  @IsOptional() @IsString() @Length(2, 20) color?: string;
  /** Opcionális: a kliens által látott ár. Ha eltér a szerverárától, a vásárlás 409-cel megáll. Árat a kliens NEM állíthat be. */
  @IsOptional() @Matches(AMOUNT) expectedPrice?: string;
}
export class GiftVehicleDto { @IsString() @Length(3, 64) characterId: string; @Matches(/^NB-\d{4,8}$/i, { message: 'A címzett azonosítója NB-… formátumú.' }) to: string; @IsOptional() @IsString() @Length(0, 200) note?: string; }
export class ParkDto { @IsString() @Length(3, 64) characterId: string; @IsOptional() @IsString() @Length(3, 64) propertyId?: string | null; }
export class InsureDto extends CharKey { @IsInt() @Min(1) @Max(365) days: number; }

export class BuyPropertyDto extends CharKey { @IsOptional() @Matches(AMOUNT) expectedPrice?: string; }
export class CharKeyDto extends CharKey {}
export class EndLeaseDto extends CharKey { @IsOptional() @IsBoolean() keepDeposit?: boolean; @IsOptional() @IsString() @Length(0, 300) reason?: string; }

export class ShopBuyDto extends CharKey { @IsString() @Length(2, 40) itemCode: string; @IsInt() @Min(1) @Max(100) quantity: number; @IsOptional() @IsIn(['CASH', 'CHECKING']) payFrom?: 'CASH' | 'CHECKING'; }
export class ItemTransferDto extends CharKey {
  @IsString() @Length(36, 36) instanceId: string; @IsInt() @Min(1) @Max(100000) quantity: number;
  @IsOptional() @IsString() @Length(36, 36) toContainerId?: string;
  @IsOptional() @Matches(/^NB-\d{4,8}$/i, { message: 'A címzett azonosítója NB-… formátumú.' }) to?: string;
}

export class CreateListingDto {
  @IsString() @Length(3, 64) characterId: string;
  @IsIn(['VEHICLE', 'PROPERTY', 'ITEM', 'RENTAL']) assetType: 'VEHICLE' | 'PROPERTY' | 'ITEM' | 'RENTAL';
  @IsString() @Length(3, 64) assetId: string;
  @IsOptional() @IsInt() @Min(1) @Max(100000) quantity?: number;
  @Matches(AMOUNT, { message: 'Az ár pozitív egész NFt.' }) price: string;
  @IsOptional() @Matches(/^[0-9]{1,15}$/) deposit?: string;
  @IsOptional() @IsInt() @Min(1) @Max(90) periodDays?: number;
  @IsString() @Length(3, 120) title: string;
  @IsOptional() @IsString() @Length(0, 2000) description?: string;
}
export class BuyListingDto extends CharKey { @IsOptional() @Matches(AMOUNT) expectedPrice?: string; }
export class OfferDto { @IsString() @Length(3, 64) characterId: string; @Matches(AMOUNT) amount: string; @IsOptional() @IsString() @Length(0, 300) message?: string; }
export class DecideOfferDto { @IsString() @Length(3, 64) characterId: string; @IsIn(['ACCEPT', 'REJECT', 'WITHDRAW']) decision: 'ACCEPT' | 'REJECT' | 'WITHDRAW'; }

class PropertyBlock {
  @IsOptional() @IsIn(['HOUSE', 'APARTMENT', 'GARAGE', 'COMMERCIAL']) kind?: string;
  @Matches(/^[0-9]{1,15}$/) listPrice: string;
  @IsOptional() @IsBoolean() forSale?: boolean;
  @IsOptional() @IsInt() @Min(0) @Max(50) rooms?: number;
  @IsOptional() @IsInt() @Min(1) @Max(100000) sizeM2?: number;
  @IsOptional() @IsInt() @Min(0) @Max(100) garageCapacity?: number;
  @IsOptional() @IsNumber() @Min(0) @Max(100000) storageKg?: number;
  @IsOptional() @Matches(/^[0-9]{1,12}$/) utilitiesMonthly?: string;
}
export class LocationDto {
  @IsIn(['PROPERTY', 'APARTMENT', 'GARAGE', 'SHOP', 'BANK', 'ATM', 'POLICE', 'HOSPITAL', 'FUEL', 'DEALERSHIP', 'WAREHOUSE', 'FACTORY', 'WORKPLACE', 'ADMIN_AREA', 'JEWELRY', 'CASINO', 'TERRITORY']) type: string;
  @IsString() @Length(2, 120) name: string;
  @IsOptional() @IsString() @Length(0, 200) address?: string;
  @IsOptional() @IsString() @Length(0, 80) settlement?: string;
  @IsOptional() @IsString() @Length(0, 20) district?: string | null;
  @IsNumber() @Min(0) @Max(1100) x: number;
  @IsNumber() @Min(0) @Max(1100) y: number;
  @IsOptional() @IsArray() @ArrayMaxSize(200) area?: [number, number][] | null;
  @IsOptional() @Matches(/^[0-9]{1,15}$/) price?: string | null;
  @IsOptional() @IsIn(['ACTIVE', 'CLOSED', 'HIDDEN']) status?: string;
  @IsOptional() @IsIn(['PUBLIC', 'STAFF']) visibility?: string;
  @IsOptional() @IsString() @Length(0, 60) requiredPermission?: string | null;
  @IsOptional() @IsObject() metadata?: Record<string, unknown>;
  @IsOptional() @ValidateNested() @Type(() => PropertyBlock) property?: PropertyBlock | null;
  @IsOptional() @IsString() @Length(0, 300) reason?: string;
}
export class UpdateLocationDto {
  @IsOptional() @IsIn(['PROPERTY', 'APARTMENT', 'GARAGE', 'SHOP', 'BANK', 'ATM', 'POLICE', 'HOSPITAL', 'FUEL', 'DEALERSHIP', 'WAREHOUSE', 'FACTORY', 'WORKPLACE', 'ADMIN_AREA', 'JEWELRY', 'CASINO', 'TERRITORY']) type?: string;
  @IsOptional() @IsString() @Length(2, 120) name?: string;
  @IsOptional() @IsString() @Length(0, 200) address?: string;
  @IsOptional() @IsString() @Length(0, 80) settlement?: string;
  @IsOptional() @IsString() @Length(0, 20) district?: string | null;
  @IsOptional() @IsNumber() @Min(0) @Max(1100) x?: number;
  @IsOptional() @IsNumber() @Min(0) @Max(1100) y?: number;
  @IsOptional() @IsArray() @ArrayMaxSize(200) area?: [number, number][] | null;
  @IsOptional() @Matches(/^[0-9]{1,15}$/) price?: string | null;
  @IsOptional() @IsIn(['ACTIVE', 'CLOSED', 'HIDDEN']) status?: string;
  @IsOptional() @IsIn(['PUBLIC', 'STAFF']) visibility?: string;
  @IsOptional() @IsString() @Length(0, 60) requiredPermission?: string | null;
  @IsOptional() @IsObject() metadata?: Record<string, unknown>;
  @IsOptional() @ValidateNested() @Type(() => PropertyBlock) property?: PropertyBlock;
  @IsString() @Length(3, 300, { message: 'A módosítás indoklása kötelező.' }) reason: string;
}
export class ReasonDto { @IsString() @Length(3, 300) reason: string; }
export class SettingDto { @IsDefined() value: any; @IsString() @Length(3, 300, { message: 'A módosítás indoklása kötelező (3–300 karakter).' }) reason: string; }
export class TaxRunDto { @IsIn(['PROPERTY', 'VEHICLE']) kind: 'PROPERTY' | 'VEHICLE'; @Matches(/^\d{4}-(0[1-9]|1[0-2])$/) period: string; }
