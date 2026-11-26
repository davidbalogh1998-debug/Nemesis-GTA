import { ArrayMaxSize, IsArray, IsBoolean, IsIn, IsInt, IsObject, IsOptional, IsString, Length, Matches, Max, Min } from 'class-validator';

const REASON = { message: 'Az indoklás kötelező (5–500 karakter).' };
const UUID = /^[0-9a-fA-F-]{36}$/;
class Reason { @IsString() @Length(5, 500, REASON) reason: string; }

export class DmDto {
  @IsIn(['OOC', 'IC']) scope: 'OOC' | 'IC';
  @IsOptional() @IsArray() @ArrayMaxSize(9) @Matches(UUID, { each: true }) userIds?: string[];
  @IsOptional() @IsArray() @ArrayMaxSize(9) @IsString({ each: true }) characterIds?: string[];
  @IsOptional() @IsString() @Length(3, 64) asCharacter?: string;
  @IsOptional() @IsString() @Length(1, 60) name?: string;
}
export class SendDto {
  @IsString() @Length(8, 64) clientMsgId: string;
  @IsOptional() @IsString() @Length(0, 8000) content?: string;
  @IsOptional() @IsString() @Matches(/^\d{1,18}$/) replyTo?: string;
  @IsOptional() @IsArray() @ArrayMaxSize(10) @Matches(UUID, { each: true }) attachments?: string[];
}
export class EditDto { @IsString() @Length(1, 8000) content: string; }
export class DeleteDto { @IsOptional() @IsString() @Length(0, 300) reason?: string; }
export class ReactDto { @IsString() @Length(1, 16) emoji: string; @IsBoolean() on: boolean; }
export class OnDto { @IsBoolean() on: boolean; }
export class ReadDto { @IsString() @Matches(/^\d{1,18}$/) lastId: string; }
export class PurposeDto { @IsIn(['CHAT', 'AVATAR', 'COVER', 'TICKET', 'POST']) purpose: string; }
export class ProfileDto {
  @IsOptional() @IsString() @Length(0, 40) displayName?: string;
  @IsOptional() @IsString() @Length(0, 1000) bio?: string;
  @IsOptional() avatarFileId?: string | null;
  @IsOptional() coverFileId?: string | null;
  @IsOptional() @IsIn(['ONLINE', 'BUSY', 'INVISIBLE']) statusMode?: string;
  @IsOptional() @IsString() @Length(0, 80) statusText?: string;
  @IsOptional() @IsObject() privacy?: any;
  @IsOptional() @IsObject() notify?: any;
}
export class FriendDto { @IsString() @Length(3, 64) target: string; }
export class AcceptDto { @IsBoolean() accept: boolean; }
export class UserDto { @Matches(UUID) userId: string; }
export class BlockDto { @Matches(UUID) userId: string; @IsBoolean() on: boolean; }
export class PostDto {
  @IsString() @Length(1, 5000) content: string;
  @IsOptional() @IsIn(['PUBLIC', 'FRIENDS']) visibility?: string;
  @IsOptional() @IsString() @Length(3, 20) group?: string;
  @IsOptional() @IsArray() @ArrayMaxSize(10) @Matches(UUID, { each: true }) attachments?: string[];
}
export class CommentDto { @IsString() @Length(1, 2000) content: string; }
export class GroupDto { @IsString() @Length(3, 60) name: string; @IsOptional() @IsString() @Length(0, 1000) description?: string; @IsOptional() @IsIn(['PUBLIC', 'PRIVATE']) visibility?: string; }
export class ApproveDto { @IsBoolean() approve: boolean; }
export class EventDto {
  @IsString() @Length(3, 120) title: string; @IsOptional() @IsString() @Length(0, 3000) description?: string;
  @IsString() @Length(10, 40) startsAt: string; @IsOptional() @IsString() @Length(10, 40) endsAt?: string;
  @IsOptional() @IsString() @Length(0, 200) location?: string; @IsOptional() @IsInt() @Min(1) @Max(10000) capacity?: number;
  @IsOptional() @IsString() @Length(2, 40) institution?: string; @IsOptional() @IsString() @Length(3, 20) group?: string; @IsOptional() @IsIn(['OOC', 'IC']) scope?: string;
}
export class RsvpDto { @IsIn(['GOING', 'MAYBE', 'NOT_GOING']) status: string; }
export class NotifReadDto { @IsOptional() @IsArray() @ArrayMaxSize(200) @Matches(/^\d{1,18}$/, { each: true }) ids?: string[]; }
export class CallDto { @IsArray() @ArrayMaxSize(9) @Matches(UUID, { each: true }) userIds: string[]; @IsOptional() @IsBoolean() video?: boolean; }
export class TicketDto {
  @IsIn(['BUG', 'COMPLAINT', 'PLAYER_REPORT', 'BAN_APPEAL', 'TECH', 'WHITELIST', 'ADMIN_HELP']) category: string;
  @IsString() @Length(3, 120) subject: string; @IsString() @Length(5, 8000) content: string;
  @IsOptional() @IsIn(['LOW', 'NORMAL', 'HIGH']) priority?: string; @IsOptional() @IsString() @Length(3, 64) reportedUser?: string;
  @IsOptional() @IsArray() @ArrayMaxSize(10) @Matches(UUID, { each: true }) attachments?: string[];
}
export class TicketReplyDto { @IsString() @Length(1, 8000) content: string; @IsOptional() @IsBoolean() internal?: boolean; @IsOptional() @IsArray() @ArrayMaxSize(10) @Matches(UUID, { each: true }) attachments?: string[]; }
export class TicketUpdateDto { @IsOptional() @IsIn(['OPEN', 'IN_PROGRESS', 'WAITING_USER', 'RESOLVED', 'CLOSED']) status?: string; @IsOptional() @IsIn(['LOW', 'NORMAL', 'HIGH', 'URGENT']) priority?: string; @IsOptional() assignee?: string | null; }
export class SlotDto { @IsString() @Length(10, 40) startsAt: string; @IsOptional() @IsInt() @Min(1) @Max(12) count?: number; @IsOptional() @IsInt() @Min(5) @Max(120) durationMin?: number; }
export class BookDto { @IsString() @Length(3, 20) slotId: string; }
export class EvaluateDto { @IsObject() scores: Record<string, number>; @IsString() @Length(0, 4000) notes: string; @IsIn(['PASSED', 'FAILED', 'NO_SHOW']) result: 'PASSED' | 'FAILED' | 'NO_SHOW'; }
export class ReportDto {
  @IsOptional() @Matches(/^\d{1,18}$/) messageId?: string; @IsOptional() @Matches(/^\d{1,18}$/) postId?: string; @IsOptional() @Matches(UUID) userId?: string;
  @IsIn(['SPAM', 'HARASSMENT', 'HATE', 'CHEATING', 'ILLEGAL', 'OTHER']) category: string; @IsString() @Length(5, 1000) reason: string;
}
export class HandleReportDto { @IsIn(['REVIEWING', 'ACTIONED', 'DISMISSED']) status: 'REVIEWING' | 'ACTIONED' | 'DISMISSED'; @IsOptional() @IsString() @Length(0, 1000) note?: string; }
export class SanctionDto extends Reason { @Matches(UUID) userId: string; @IsIn(['WARN', 'MUTE', 'RESTRICT', 'CHAT_BAN']) kind: 'WARN' | 'MUTE' | 'RESTRICT' | 'CHAT_BAN'; @IsOptional() @IsInt() @Min(1) @Max(525600) minutes?: number; @IsOptional() @IsString() @Length(3, 40) channel?: string; }
export class RevokeDto extends Reason {}
export class InvestigationDto { @IsString() @Length(3, 40) channel: string; @IsOptional() @IsString() @Length(3, 20) reportId?: string; @IsString() @Length(20, 1000) reason: string; }
export class DecideInvDto { @IsBoolean() approve: boolean; @IsString() @Length(5, 500) note: string; }
// owner
export class CategoryDto extends Reason { @IsOptional() @IsInt() id?: number; @IsString() @Length(2, 60) name: string; @IsOptional() @IsIn(['OOC', 'IC']) scope?: string; @IsOptional() @IsInt() position?: number; }
export class ChannelDto extends Reason {
  @IsOptional() @IsString() @Length(3, 40) id?: string; @IsString() @Length(2, 40) name: string; @IsOptional() @IsString() @Length(0, 200) topic?: string;
  @IsOptional() @IsIn(['TEXT', 'ANNOUNCEMENT']) kind?: string; @IsOptional() @IsIn(['OOC', 'IC']) scope?: string; @IsOptional() @IsInt() categoryId?: number;
  @IsOptional() requiredPerm?: string | null; @IsOptional() writePerm?: string | null; @IsOptional() requiredRoleMin?: string | null;
  @IsOptional() @IsInt() @Min(0) @Max(100) minRankLevel?: number; @IsOptional() @IsInt() @Min(0) @Max(3600) slowModeSec?: number; @IsOptional() retentionDays?: number | null; @IsOptional() @IsBoolean() archived?: boolean;
}
export class VoiceRoomDto extends Reason {
  @IsOptional() @IsString() @Length(3, 40) id?: string; @IsString() @Length(2, 60) name: string; @IsOptional() @IsIn(['PUBLIC', 'PRIVATE']) kind?: string; @IsOptional() @IsIn(['OOC', 'IC']) scope?: string;
  @IsOptional() @IsInt() categoryId?: number; @IsOptional() @IsInt() @Min(2) @Max(200) maxParticipants?: number; @IsOptional() @IsBoolean() allowVideo?: boolean; @IsOptional() @IsBoolean() allowScreen?: boolean;
  @IsOptional() requiredPerm?: string | null; @IsOptional() speakPerm?: string | null; @IsOptional() @IsInt() @Min(0) @Max(100) minRankLevel?: number; @IsOptional() @IsBoolean() archived?: boolean;
}
export class RankDto extends Reason { @IsOptional() @IsInt() id?: number; @IsString() @Length(2, 20) code: string; @IsString() @Length(2, 40) name: string; @IsInt() @Min(0) @Max(100) level: number; @IsOptional() @IsString() color?: string; }
export class AssignRankDto extends Reason { @Matches(UUID) userId: string; @IsOptional() rankId: number | null; }
export class BadgeDto extends Reason { @Matches(UUID) userId: string; @IsString() @Length(2, 30) code: string; @IsBoolean() on: boolean; }
