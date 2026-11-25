import { ColumnType, Generated } from 'kysely';
type Ts = ColumnType<Date, Date | string | undefined, Date | string>;
type TsN = ColumnType<Date | null, Date | string | null | undefined, Date | string | null>;
type Big = ColumnType<string, bigint | string | number, bigint | string | number>; // pg bigint -> string

export type Role = 'OWNER' | 'DEVELOPER' | 'SUPER_ADMIN' | 'ADMIN' | 'MODERATOR' | 'SUPPORT' | 'WHITELIST_MANAGER' | 'PLAYER' | 'APPLICANT';

export interface UsersT {
  id: Generated<string>; email: string; email_lower: Generated<string>; username: string; username_lower: Generated<string>;
  password_hash: string; role: Generated<Role>; email_verified_at: TsN; totp_secret: string | null; totp_enabled: Generated<boolean>;
  birth_year: number | null; created_at: Generated<Date>; updated_at: Generated<Date>; last_login_at: TsN;
}
export interface SessionsT {
  id: Generated<string>; user_id: string; refresh_hash: string; prev_refresh_hash: string | null; user_agent: string | null; ip: string | null;
  created_at: Generated<Date>; last_used_at: Generated<Date>; expires_at: Ts; revoked_at: TsN; revoke_reason: string | null;
}
export interface UserTokensT { id: Generated<string>; user_id: string; purpose: 'EMAIL_VERIFY' | 'PASSWORD_RESET' | 'MFA_LOGIN'; token_hash: string; expires_at: Ts; used_at: TsN; created_at: Generated<Date>; }
export interface RecoveryCodesT { id: Generated<string>; user_id: string; code_hash: string; used_at: TsN; }
export interface MailOutboxT { id: Generated<string>; to_address: string; subject: string; body_text: string; status: Generated<string>; error: string | null; created_at: Generated<Date>; sent_at: TsN; }
export interface WarningsT { id: Generated<string>; user_id: string; issued_by: string; reason: string; points: number; created_at: Generated<Date>; revoked_at: TsN; }
export interface BansT { id: Generated<string>; user_id: string; issued_by: string; reason: string; expires_at: TsN; created_at: Generated<Date>; lifted_at: TsN; lifted_by: string | null; }
export interface WlAppT {
  id: Generated<string>; user_id: string; status: Generated<string>; rp_experience: string; character_concept: string; motivation: string; discord_tag: string | null;
  exam_score: number | null; reviewed_by: string | null; review_note: string | null; created_at: Generated<Date>; updated_at: Generated<Date>; decided_at: TsN;
}
export interface ExamQT { id: Generated<number>; question: string; options: ColumnType<string[], string, string>; correct: number; active: Generated<boolean>; }
export interface ExamAttemptT { id: Generated<string>; application_id: string; question_ids: number[]; answers: number[] | null; score_percent: number | null; passed: boolean | null; started_at: Generated<Date>; expires_at: Ts; submitted_at: TsN; }
export interface InterviewT { id: Generated<string>; application_id: string; interviewer_id: string; scheduled_at: Ts; result: string | null; notes: string | null; created_at: Generated<Date>; completed_at: TsN; }
export interface CharactersT {
  id: Generated<string>; public_id: string; personal_id: string; user_id: string; first_name: string; last_name: string; birth_date: ColumnType<Date, string, string>;
  gender: 'FERFI' | 'NO' | 'EGYEB'; nationality: Generated<string>; address: string; phone: string; photo_url: string | null; backstory: Generated<string>; job: Generated<string>;
  education: Generated<string>; health: ColumnType<any, string | undefined, string>; status: Generated<'ACTIVE' | 'LOCKED' | 'DECEASED' | 'ARCHIVED'>; playtime_minutes: Generated<number>;
  created_at: Generated<Date>; updated_at: Generated<Date>;
}
export interface LicensesT { id: Generated<string>; character_id: string; type: string; issued_at: Generated<Date>; expires_at: Date | null; status: Generated<string>; }
export interface CriminalT { id: Generated<string>; character_id: string; offense: string; sentence: string | null; fine_nft: Big; issued_by_character: string | null; created_at: Generated<Date>; }
export interface LedgerAccountsT {
  id: Generated<string>; number: string; owner_type: 'CHARACTER' | 'BUSINESS' | 'STATE' | 'SYSTEM'; owner_id: string | null;
  kind: 'CASH' | 'CHECKING' | 'SAVINGS' | 'BUSINESS' | 'TREASURY' | 'ISSUANCE' | 'TAX_REVENUE' | 'INTEREST_EXPENSE';
  name: string; balance: Generated<string>; allow_negative: Generated<boolean>; frozen: Generated<boolean>; created_at: Generated<Date>;
}
export interface JournalT {
  id: string; seq: Generated<string>; idempotency_key: string; request_hash: string; type: string; reason: string; actor_user_id: string | null; actor_character_id: string | null;
  metadata: ColumnType<any, string, never>; prev_hash: string; hash: string; created_at: Ts;
}
export interface PostingsT { id: Generated<string>; entry_id: string; account_id: string; amount: Big; balance_after: Big; }
export interface SnapshotsT { day: string; money_supply: Big; circulation: Big; treasury: Big; tx_count: Big; tx_volume: Big; created_at: Generated<Date>; }
export interface AuditT { id: Generated<string>; actor_user_id: string | null; action: string; target_type: string | null; target_id: string | null; data: ColumnType<any, string, never>; ip: string | null; created_at: Generated<Date>; }

export interface RefreshHistT { hash: string; session_id: string; user_id: string; retired_at: Generated<Date>; }
export interface DB {
  session_refresh_history: RefreshHistT;
  users: UsersT; sessions: SessionsT; user_tokens: UserTokensT; recovery_codes: RecoveryCodesT; mail_outbox: MailOutboxT;
  warnings: WarningsT; bans: BansT; whitelist_applications: WlAppT; exam_questions: ExamQT; exam_attempts: ExamAttemptT; interviews: InterviewT;
  characters: CharactersT; character_licenses: LicensesT; criminal_records: CriminalT;
  ledger_accounts: LedgerAccountsT; journal_entries: JournalT; postings: PostingsT; economy_snapshots: SnapshotsT; audit_log: AuditT;
}
