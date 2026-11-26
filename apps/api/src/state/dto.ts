import { Type } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsBoolean, IsIn, IsInt, IsNumber, IsObject, IsOptional, IsString, Length, Matches, Max, Min, ValidateNested } from 'class-validator';

const AMOUNT = /^[1-9][0-9]{0,15}$/;
const AMOUNT0 = /^[0-9]{1,16}$/;
const LAW = /^[A-Za-z]{2,8}-\d{1,4}$/;
const KEY = { message: 'Hiányzó vagy érvénytelen idempotencia-kulcs.' };
const REASON = { message: 'Az indoklás kötelező (5–300 karakter).' };
const PAY = ['CASH', 'CHECKING'] as const;

class Char { @IsString() @Length(3, 64) characterId: string; }
class Pay extends Char { @IsOptional() @IsIn(PAY as any) payFrom?: 'CASH' | 'CHECKING'; }
class Reason { @IsString() @Length(5, 300, REASON) reason: string; }

export class CharDto extends Char {}
export class PayDto extends Pay {}
export class DecideDto extends Char { @IsBoolean() approve: boolean; @IsOptional() @IsString() @Length(0, 1000) note?: string; }
export class AcceptDto extends Char { @IsBoolean() accept: boolean; }
export class AcceptPayDto extends Pay { @IsBoolean() accept: boolean; }
export class NoteDto extends Char { @IsString() @Length(3, 1000) note: string; }

// ---------- intézmények / frakciók ----------
export class HireDto extends Char { @IsString() @Length(3, 64) target: string; @IsString() @Length(1, 30) rankId: string; @IsOptional() @IsString() @Length(2, 20) badge?: string; }
export class SetRankDto extends Char { @IsString() @Length(1, 30) rankId: string; @IsString() @Length(5, 300, REASON) reason: string; }
export class RemoveMemberDto extends Char { @IsString() @Length(5, 300, REASON) reason: string; }
export class DutyStartDto extends Char { @IsOptional() @IsString() @Length(2, 40) institutionId?: string; @IsOptional() @IsString() @Length(2, 20) callsign?: string; @IsOptional() @IsString() @Length(3, 40) unitId?: string; }
export class AddAssetDto extends Char { @IsString() @Length(2, 30) kind: string; @IsString() @Length(2, 80) name: string; @IsOptional() @IsString() @Length(1, 60) serial?: string; }
export class AssignAssetDto extends Char { @IsOptional() @IsString() @Length(3, 64) to?: string | null; }
export class ProcureDto extends Char {
  @IsString() @Length(3, 64) businessId: string; @IsString() @Length(3, 64) siteId: string; @IsString() @Length(2, 40) itemCode: string;
  @IsInt() @Min(1) @Max(10000) quantity: number; @Matches(AMOUNT) unitPrice: string; @IsString() @Length(8, 100, KEY) idempotencyKey: string;
}
// owner
export class OwnerInstDto extends Reason {
  @IsOptional() @IsString() @Length(3, 120) name?: string; @IsOptional() @IsString() @Length(2, 40) shortName?: string; @IsOptional() @IsString() @Length(3, 64) locationId?: string;
  @IsOptional() @Matches(AMOUNT0) monthlyBudget?: string; @IsOptional() @IsString() @Length(0, 5000) rules?: string; @IsOptional() @IsIn(['ACTIVE', 'SUSPENDED']) status?: 'ACTIVE' | 'SUSPENDED';
}
export class OwnerRankDto extends Reason {
  @IsOptional() @IsString() @Length(1, 30) rankId?: string; @Matches(/^[A-Z0-9_]{2,30}$/) code: string; @IsString() @Length(2, 60) name: string;
  @IsInt() @Min(1) @Max(100) level: number; @Matches(AMOUNT0) salaryHourly: string; @IsArray() @ArrayMaxSize(40) @IsString({ each: true }) permissions: string[]; @IsOptional() @IsBoolean() active?: boolean;
}
export class OwnerMemberDto extends Reason { @IsString() @Length(3, 64) target: string; @IsString() @Length(1, 30) rankId: string; @IsOptional() @IsBoolean() leader?: boolean; @IsOptional() @IsString() @Length(2, 20) badge?: string; }
export class OwnerLeaderDto extends Reason { @IsBoolean() leader: boolean; }
export class OwnerRemoveDto extends Reason {}
export class AllocateDto extends Reason { @Matches(AMOUNT) amount: string; @IsString() @Length(8, 100, KEY) idempotencyKey: string; }
export class OverdueRunDto extends Reason {}
export class KeyDto { @IsString() @Length(8, 100, KEY) idempotencyKey: string; }
export class InstVehicleDto extends Reason { @IsString() @Length(2, 40) modelCode: string; @IsString() @Length(8, 100, KEY) idempotencyKey: string; }
export class LawDto extends Reason {
  @Matches(LAW, { message: 'A jogszabály kódja pl. NBTK-12.' }) code: string; @IsIn(['TRAFFIC', 'MISDEMEANOR', 'CRIMINAL', 'CIVIL']) category: string;
  @IsString() @Length(3, 200) title: string; @IsOptional() @IsString() @Length(0, 5000) description?: string;
  @Matches(AMOUNT0) fineMin: string; @Matches(AMOUNT0) fineMax: string; @IsInt() @Min(0) @Max(525600) jailMin: number; @IsInt() @Min(0) @Max(525600) jailMax: number;
  @IsInt() @Min(0) @Max(20) licensePoints: number; @IsOptional() @IsBoolean() repeal?: boolean;
}

// ---------- Ügyfélkapu ----------
export class ApplyDocDto extends Pay {
  @Matches(/^[A-Z_]{3,30}$/) typeCode: string; @IsOptional() @IsString() @Length(3, 64) vehicleId?: string;
  @IsOptional() @IsObject() payload?: Record<string, string>; @IsString() @Length(8, 100, KEY) idempotencyKey: string;
}
export class DocStatusDto extends Char { @IsIn(['SUSPENDED', 'REVOKED', 'VALID']) status: 'SUSPENDED' | 'REVOKED' | 'VALID'; @IsString() @Length(3, 300) note: string; }
export class VerifyDto {
  @IsString() @Length(5, 40) publicId: string; @IsOptional() @IsObject() data?: any; @IsOptional() @IsString() @Length(10, 200) signature?: string;
  @IsOptional() @IsString() @Length(5, 40) issuedAt?: string; @IsOptional() @IsString() @Length(0, 40) expiresAt?: string | null;
}
export class BookDto extends Char { @IsString() @Length(2, 40) institutionId: string; @IsString() @Length(10, 40) slotAt: string; @IsString() @Length(3, 200) purpose: string; }
export class ComplainDto extends Char {
  @IsIn(['COMPLAINT', 'APPEAL']) kind: 'COMPLAINT' | 'APPEAL'; @IsOptional() @IsString() @Length(2, 40) institutionId?: string;
  @IsOptional() @IsIn(['FINE', 'DOCUMENT', 'APPLICATION', 'OTHER']) targetType?: string; @IsOptional() @IsString() @Length(3, 40) targetId?: string; @IsString() @Length(10, 5000) text: string;
}
export class DecideComplaintDto extends Char { @IsBoolean() accept: boolean; @IsString() @Length(3, 2000) response: string; }
export class DeclareDto extends Char { @Matches(/^\d{4}-(0[1-9]|1[0-2])$/) period: string; @Matches(AMOUNT0) otherIncome: string; }
export class TransferStartDto extends Char { @IsString() @Length(3, 64) vehicleId: string; @IsString() @Length(3, 64) to: string; }

// ---------- rendőrség ----------
export class CaseDto extends Char {
  @IsString() @Length(3, 200) title: string; @IsOptional() @IsString() @Length(0, 5000) description?: string; @IsOptional() @IsString() @Length(2, 40) category?: string;
  @IsOptional() @IsInt() @Min(1) @Max(5) priority?: number; @IsOptional() @IsString() @Length(0, 200) address?: string;
  @IsOptional() @IsNumber() x?: number; @IsOptional() @IsNumber() y?: number; @IsOptional() @IsString() @Length(3, 40) callId?: string;
}
export class CaseNoteDto extends Char { @IsString() @Length(2, 5000) text: string; @IsOptional() @IsIn(['OPEN', 'INVESTIGATING', 'SUBMITTED', 'CLOSED']) status?: string; }
export class ParticipantDto extends Char { @IsIn(['SUSPECT', 'VICTIM', 'WITNESS', 'OFFICER', 'OTHER']) role: string; @IsOptional() @IsString() @Length(3, 64) target?: string; @IsOptional() @IsString() @Length(2, 100) name?: string; }
export class EvidenceDto extends Char { @IsString() @Length(2, 40) kind: string; @IsString() @Length(3, 2000) description: string; @IsOptional() @IsString() @Length(0, 200) location?: string; }
export class EvidenceMoveDto extends Char { @IsIn(['IN_STORAGE', 'IN_COURT', 'RETURNED', 'DESTROYED']) status: 'IN_STORAGE' | 'IN_COURT' | 'RETURNED' | 'DESTROYED'; @IsString() @Length(3, 300) note: string; }
export class StatementDto extends Char { @IsOptional() @IsString() @Length(3, 64) witness?: string; @IsOptional() @IsString() @Length(2, 100) witnessName?: string; @IsString() @Length(5, 10000) text: string; }
export class ReportDto extends Char { @IsString() @Length(3, 200) subject: string; @IsString() @Length(10, 5000) text: string; @IsOptional() @IsString() @Length(0, 200) address?: string; }
export class FineDto extends Char {
  @IsString() @Length(3, 64) target: string; @Matches(LAW) lawCode: string; @Matches(AMOUNT) amount: string; @IsString() @Length(3, 300) reason: string;
  @IsOptional() @IsString() @Length(10, 40) offenseAt?: string; @IsOptional() @IsString() @Length(2, 16) plate?: string; @IsOptional() @IsString() @Length(3, 40) caseId?: string;
}
export class WarrantDto extends Char { @IsString() @Length(3, 64) target: string; @IsIn(['ARREST', 'SEARCH']) kind: 'ARREST' | 'SEARCH'; @IsString() @Length(5, 2000) reason: string; @IsOptional() @IsString() @Length(3, 40) caseId?: string; }
export class BoloDto extends Char {
  @IsIn(['WANTED_PERSON', 'MISSING_PERSON', 'STOLEN_VEHICLE']) kind: 'WANTED_PERSON' | 'MISSING_PERSON' | 'STOLEN_VEHICLE'; @IsOptional() @IsString() @Length(3, 64) target?: string;
  @IsOptional() @IsString() @Length(2, 16) plate?: string; @IsString() @Length(3, 2000) description: string; @IsOptional() @IsString() @Length(3, 40) caseId?: string;
}
export class ArrestDto extends Char {
  @IsString() @Length(3, 64) target: string; @IsOptional() @IsArray() @ArrayMaxSize(10) @Matches(LAW, { each: true }) charges?: string[];
  @IsOptional() @IsString() @Length(3, 40) caseId?: string; @IsOptional() @IsString() @Length(0, 200) location?: string; @IsOptional() @IsString() @Length(10, 40) offenseAt?: string;
}

// ---------- diszpécser ----------
export class Call112Dto extends Char {
  @IsIn(['POLICE', 'EMS', 'FIRE']) service: 'POLICE' | 'EMS' | 'FIRE'; @IsString() @Length(5, 1000) description: string;
  @IsNumber() @Min(-100000) @Max(100000) x: number; @IsNumber() @Min(-100000) @Max(100000) y: number; @IsOptional() @IsString() @Length(0, 200) address?: string;
}
export class AssignDto extends Char { @IsString() @Length(2, 40) unit: string; }
export class CallStatusDto extends Char { @IsIn(['EN_ROUTE', 'ON_SCENE', 'CLOSED', 'CANCELLED']) status: 'EN_ROUTE' | 'ON_SCENE' | 'CLOSED' | 'CANCELLED'; @IsOptional() @IsString() @Length(0, 1000) outcome?: string; @IsOptional() @IsInt() @Min(1) @Max(5) priority?: number; }
export class MessageDto extends Char { @IsString() @Length(1, 1000) text: string; }
export class UnitDto extends Char { @Matches(/^[A-Za-z0-9-]{2,20}$/) callsign: string; @IsIn(['PATROL', 'AMBULANCE', 'FIRE_ENGINE', 'MOTORCYCLE', 'COMMAND']) kind: string; @IsOptional() @IsString() @Length(2, 16) plate?: string; }
export class PositionDto extends Char { @IsNumber() @Min(-100000) @Max(100000) x: number; @IsNumber() @Min(-100000) @Max(100000) y: number; }
export class SimulateDto extends Char { @IsOptional() @IsInt() @Min(1) @Max(10) calls?: number; }

// ---------- egészségügy ----------
class Supply { @IsString() @Length(2, 40) item: string; @IsInt() @Min(1) @Max(50) qty: number; }
export class MedRecordDto extends Char { @IsOptional() @IsIn(['0+', '0-', 'A+', 'A-', 'B+', 'B-', 'AB+', 'AB-']) bloodType?: string; @IsOptional() @IsString() @Length(0, 500) icAllergies?: string; @IsOptional() @IsString() @Length(0, 5000) icNotes?: string; }
export class MedEventDto extends Char {
  @IsString() @Length(3, 64) patient: string; @IsIn(['INJURY', 'EXAM', 'TREATMENT', 'SURGERY']) kind: 'INJURY' | 'EXAM' | 'TREATMENT' | 'SURGERY';
  @IsString() @Length(3, 200) title: string; @IsOptional() @IsString() @Length(0, 5000) description?: string; @IsOptional() @IsInt() @Min(1) @Max(5) severity?: number;
  @IsOptional() @IsString() @Length(3, 40) callId?: string; @IsOptional() @IsArray() @ArrayMaxSize(10) @ValidateNested({ each: true }) @Type(() => Supply) supplies?: Supply[];
}
export class PrescribeDto extends Char { @IsString() @Length(3, 64) patient: string; @IsString() @Length(2, 40) itemCode: string; @IsInt() @Min(1) @Max(20) quantity: number; @IsOptional() @IsString() @Length(0, 500) instructions?: string; @IsOptional() @IsInt() @Min(1) @Max(90) validDays?: number; }
export class InsuranceDto extends Pay { @IsString() @Length(8, 100, KEY) idempotencyKey: string; }

// ---------- igazságszolgáltatás ----------
export class FileCaseDto extends Char {
  @IsIn(['CRIMINAL', 'MISDEMEANOR', 'CIVIL']) kind: 'CRIMINAL' | 'MISDEMEANOR' | 'CIVIL'; @IsString() @Length(3, 200) title: string; @IsOptional() @IsString() @Length(0, 5000) description?: string;
  @IsString() @Length(3, 64) defendant: string; @IsOptional() @IsArray() @ArrayMaxSize(10) @Matches(LAW, { each: true }) charges?: string[]; @IsOptional() @IsString() @Length(10, 40) offenseAt?: string;
  @IsOptional() @Matches(AMOUNT0) claimAmount?: string; @IsOptional() @IsString() @Length(3, 40) policeCaseId?: string; @IsOptional() @IsString() @Length(3, 40) arrestId?: string;
}
export class ManageCaseDto extends Char {
  @IsOptional() @IsString() @Length(3, 64) judge?: string; @IsOptional() @IsString() @Length(3, 64) defense?: string; @IsOptional() @IsString() @Length(10, 40) hearingAt?: string;
  @IsOptional() @IsString() @Length(3, 40) evidenceId?: string; @IsOptional() @IsString() @Length(3, 10000) minutes?: string;
}
export class BailDto extends Char { @Matches(AMOUNT) amount: string; }
export class VerdictDto extends Char {
  @IsIn(['GUILTY', 'NOT_GUILTY', 'LIABLE', 'NOT_LIABLE', 'DISMISSED']) outcome: 'GUILTY' | 'NOT_GUILTY' | 'LIABLE' | 'NOT_LIABLE' | 'DISMISSED';
  @IsOptional() @Matches(AMOUNT0) fineAmount?: string; @IsOptional() @IsInt() @Min(0) @Max(525600) jailMinutes?: number; @IsOptional() @Matches(AMOUNT0) damagesAmount?: string;
  @IsOptional() @IsInt() @Min(0) @Max(525600) paroleAfterMinutes?: number; @IsString() @Length(10, 10000) reasoning: string; @IsOptional() @IsBoolean() waiveAppeal?: boolean;
}
export class AppealDto extends Char { @IsString() @Length(10, 5000) reason: string; }
export class DecideAppealDto extends Char { @IsBoolean() accept: boolean; @IsString() @Length(3, 2000) note: string; }

// ---------- büntetés-végrehajtás ----------
export class PrisonWorkDto extends Char { @IsString() @Length(3, 200) task: string; @IsInt() @Min(1) @Max(240) minutes: number; }
export class VisitDto extends Char { @IsString() @Length(3, 64) inmate: string; @IsIn(['FAMILY', 'LAWYER']) kind: 'FAMILY' | 'LAWYER'; @IsString() @Length(10, 40) scheduledAt: string; }

// ---------- közlekedés ----------
export class KreszStartDto extends Pay { @IsIn(['A', 'B', 'C']) category: string; }
export class KreszSubmitDto extends Char { @IsObject() answers: Record<string, number>; }
export class DrivingTestDto extends Char { @IsString() @Length(3, 64) candidate: string; @IsIn(['A', 'B', 'C']) category: string; @IsBoolean() passed: boolean; @IsOptional() @IsString() @Length(0, 1000) notes?: string; }
export class RegistrationDto extends Char { @IsIn(['ACTIVE', 'SUSPENDED', 'DEREGISTERED']) status: 'ACTIVE' | 'SUSPENDED' | 'DEREGISTERED'; @IsString() @Length(5, 300, REASON) reason: string; }
export class ParkingDto extends Pay { @IsString() @Length(3, 64) vehicleId: string; @IsString() @Length(1, 40) zone: string; }
export class RevokeLicenseDto extends Char { @IsString() @Length(3, 64) target: string; @IsString() @Length(5, 300, REASON) reason: string; }
