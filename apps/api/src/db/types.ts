import { ColumnType, Generated } from 'kysely';
type Ts = ColumnType<Date, Date | string | undefined, Date | string>;
type TsN = ColumnType<Date | null, Date | string | null | undefined, Date | string | null>;
type Big = ColumnType<string, bigint | string | number, bigint | string | number>; // pg bigint -> string

export type Role = 'OWNER' | 'DEVELOPER' | 'SUPER_ADMIN' | 'ADMIN' | 'MODERATOR' | 'SUPPORT' | 'WHITELIST_MANAGER' | 'PLAYER' | 'APPLICANT';

export interface UsersT {
  id: Generated<string>; email: string; email_lower: Generated<string>; username: string; username_lower: Generated<string>;
  password_hash: string; role: Generated<Role>; email_verified_at: TsN; totp_secret: string | null; totp_enabled: Generated<boolean>;
  birth_year: number | null; created_at: Generated<Date>; updated_at: Generated<Date>; last_login_at: TsN; is_test: Generated<boolean>;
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
  id: Generated<string>; number: string; owner_type: 'CHARACTER' | 'BUSINESS' | 'STATE' | 'SYSTEM' | 'BANK'; owner_id: string | null;
  kind: 'CASH' | 'CHECKING' | 'SAVINGS' | 'BUSINESS' | 'TREASURY' | 'ISSUANCE' | 'TAX_REVENUE' | 'INTEREST_EXPENSE' | 'ESCROW' | 'BANK_RESERVE' | 'BANK_INCOME';
  name: string; balance: Generated<string>; allow_negative: Generated<boolean>; frozen: Generated<boolean>; created_at: Generated<Date>;
}
export interface JournalT {
  id: string; seq: Generated<string>; idempotency_key: string; request_hash: string; type: string; reason: string; actor_user_id: string | null; actor_character_id: string | null;
  metadata: ColumnType<any, string, never>; prev_hash: string; hash: string; created_at: Ts;
}
export interface PostingsT { id: Generated<string>; entry_id: string; account_id: string; amount: Big; balance_after: Big; }
export interface SnapshotsT { day: string; money_supply: Big; circulation: Big; treasury: Big; tx_count: Big; tx_volume: Big; created_at: Generated<Date>; }
export interface AuditT { id: Generated<string>; actor_user_id: string | null; action: string; target_type: string | null; target_id: string | null; data: ColumnType<any, string, never>; ip: string | null; created_at: Generated<Date>; }


// ===== CORE 2.0 – tulajdonrendszer =====
type J = ColumnType<any, string | undefined, string>;
export interface SettingsT { key: string; value: J; updated_by: string | null; updated_at: Generated<Date>; }
export interface SettingsHistT { id: Generated<string>; key: string; old_value: ColumnType<any, string | null, never>; new_value: ColumnType<any, string, never>; reason: string; actor_user_id: string; created_at: Generated<Date>; }
export interface MapLocT {
  id: Generated<string>; public_id: string; type: string; name: string; address: Generated<string>; settlement: Generated<string>; district: string | null;
  x: ColumnType<string, number | string, number | string>; y: ColumnType<string, number | string, number | string>; area: ColumnType<any, string | null | undefined, string | null>;
  price: ColumnType<string | null, bigint | string | number | null | undefined, bigint | string | number | null>; status: Generated<string>; visibility: Generated<string>;
  required_permission: string | null; metadata: J; created_by: string | null; created_at: Generated<Date>; updated_at: Generated<Date>; deleted_at: TsN;
}
export interface MapHistT { id: Generated<string>; location_id: string; action: string; changes: ColumnType<any, string, never>; reason: string | null; actor_user_id: string | null; created_at: Generated<Date>; }
export interface PropertiesT {
  id: Generated<string>; public_id: string; location_id: string; kind: string; owner_character_id: string | null; list_price: Big; for_sale: Generated<boolean>;
  rooms: Generated<number>; size_m2: Generated<number>; garage_capacity: Generated<number>; storage_capacity_g: ColumnType<string, bigint | string | number | undefined, bigint | string | number>;
  utilities_monthly: ColumnType<string, bigint | string | number | undefined, bigint | string | number>; utilities_paid_until: ColumnType<Date | null, string | null | undefined, string | null>;
  version: Generated<number>; created_at: Generated<Date>; updated_at: Generated<Date>;
}
export interface LeasesT {
  id: Generated<string>; public_id: string; property_id: string; landlord_character_id: string; tenant_character_id: string; rent_amount: Big; period_days: number;
  deposit: ColumnType<string, bigint | string | number | undefined, bigint | string | number>; starts_at: Generated<Date>; paid_until: Ts; ends_at: TsN; status: Generated<string>; terms: Generated<string>;
  created_at: Generated<Date>; updated_at: Generated<Date>;
}
export interface VehicleModelsT { code: string; make: string; model: string; class: string; price: Big; seats: Generated<number>; trunk_capacity_g: ColumnType<string, any, any>; active: Generated<boolean>; created_at: Generated<Date>; }
export interface VehiclesT {
  /** CORE 10.0 */ finance_lock?: string | null; locked?: Generated<boolean>; model_year?: number | null; engine_pct?: Generated<number>; gearbox_pct?: Generated<number>; brakes_pct?: Generated<number>; tires_pct?: Generated<number>; battery_pct?: Generated<number>; body_pct?: Generated<number>; fuel_l?: Generated<string>; charge_kwh?: Generated<string>; casco_until?: Date | null; deregistered_at?: Date | null;
  id: Generated<string>; plate: string; vin: string; registration_no: string; model_code: string; owner_character_id: string; garage_property_id: string | null;
  color: Generated<string>; condition_pct: Generated<number>; mileage_km: ColumnType<string, bigint | string | number | undefined, bigint | string | number>;
  insured_until: ColumnType<Date | null, string | null | undefined, string | null>; status: Generated<string>; purchase_price: ColumnType<string, bigint | string | number | undefined, bigint | string | number>;
  version: Generated<number>; created_at: Generated<Date>; updated_at: Generated<Date>;
  owner_institution_id: Generated<string | null>; registration_status: Generated<string>; inspection_valid_until: Generated<Date | null>;
}
export interface ItemCatalogT { code: string; name: string; category: string; weight_g: number; stackable: boolean; max_stack: number; base_price: Big; sold_in_shops: Generated<boolean>; active: Generated<boolean>;
  production_category: string | null; is_raw: Generated<boolean>; storage_class: Generated<string>; unit: Generated<string>; }
export interface ContainersT { id: Generated<string>; kind: 'CHARACTER' | 'PROPERTY' | 'VEHICLE'; ref_id: string; capacity_g: ColumnType<string, bigint | string | number, bigint | string | number>; created_at: Generated<Date>; }
export interface ItemInstancesT { id: Generated<string>; serial: string; item_code: string; container_id: string; quantity: number; condition_pct: Generated<number>; metadata: J; created_at: Generated<Date>; updated_at: Generated<Date>; }
export interface ItemEventsT {
  id: Generated<string>; idempotency_key: string | null; kind: string; item_code: string; instance_id: string | null; to_instance_id: string | null; from_container: string | null; to_container: string | null;
  quantity: number; actor_user_id: string | null; actor_character_id: string | null; entry_id: string | null; created_at: Generated<Date>;
}
export interface OwnershipT {
  id: Generated<string>; asset_type: 'VEHICLE' | 'PROPERTY'; asset_id: string; from_character_id: string | null; to_character_id: string | null; kind: string;
  price: ColumnType<string, bigint | string | number | undefined, never>; entry_id: string | null; actor_user_id: string | null; note: string | null; created_at: Generated<Date>;
}
export interface ListingsT {
  id: Generated<string>; public_id: string; seller_character_id: string; asset_type: 'VEHICLE' | 'PROPERTY' | 'ITEM' | 'RENTAL'; asset_id: string; quantity: Generated<number>; price: Big;
  deposit: ColumnType<string, bigint | string | number | undefined, bigint | string | number>; period_days: number | null; title: string; description: Generated<string>;
  status: Generated<string>; buyer_character_id: string | null; entry_id: string | null; created_at: Generated<Date>; updated_at: Generated<Date>; closed_at: TsN;
}
export interface OffersT { id: Generated<string>; listing_id: string; buyer_character_id: string; amount: Big; message: Generated<string>; status: Generated<string>; created_at: Generated<Date>; decided_at: TsN; }

// ===== CORE 3.0 – Living Economy (rugalmas sorok; a szigorú ellenőrzést az SQL CHECK-ek és a szolgáltatások végzik) =====
export type AnyT = { [column: string]: any };
export interface RefreshHistT { hash: string; session_id: string; user_id: string; retired_at: Generated<Date>; }
export interface DB {
  session_refresh_history: RefreshHistT;
  users: UsersT; sessions: SessionsT; user_tokens: UserTokensT; recovery_codes: RecoveryCodesT; mail_outbox: MailOutboxT;
  warnings: WarningsT; bans: BansT; whitelist_applications: WlAppT; exam_questions: ExamQT; exam_attempts: ExamAttemptT; interviews: InterviewT;
  characters: CharactersT; character_licenses: LicensesT; criminal_records: CriminalT;
  economy_settings: SettingsT; economy_settings_history: SettingsHistT; map_locations: MapLocT; map_location_history: MapHistT; properties: PropertiesT; leases: LeasesT;
  vehicle_models: VehicleModelsT; vehicles: VehiclesT; item_catalog: ItemCatalogT; containers: ContainersT; item_instances: ItemInstancesT; item_events: ItemEventsT;
  ownership_history: OwnershipT; market_listings: ListingsT; market_offers: OffersT;
  businesses: AnyT; business_share_offers: AnyT; business_members: AnyT; business_sites: AnyT; business_licenses: AnyT; stock: AnyT; stock_movements: AnyT; recipes: AnyT;
  production_orders: AnyT; npc_sources: AnyT; shipments: AnyT; shipment_events: AnyT; shops: AnyT; shop_prices: AnyT; sales_receipts: AnyT; trade_events: AnyT;
  job_types: AnyT; job_postings: AnyT; job_applications: AnyT; employment_contracts: AnyT; work_shifts: AnyT; payroll_runs: AnyT; payslips: AnyT;
  banks: AnyT; loan_products: AnyT; loans: AnyT; loan_installments: AnyT; loan_applications: AnyT; bank_cards: AnyT; bank_card_usage: AnyT;
  state_budget: AnyT; state_procurements: AnyT; economy_stats: AnyT;
  // CORE 4.0
  institutions: AnyT; fine_overdue_runs: AnyT; institution_ranks: AnyT; institution_members: AnyT; institution_assets: AnyT; institution_stock: AnyT; institution_stock_movements: AnyT; duty_sessions: AnyT; laws: AnyT; document_types: AnyT; gov_applications: AnyT; documents: AnyT; document_events: AnyT; appointments: AnyT; complaints: AnyT; fines: AnyT; tax_declarations: AnyT; tax_debts: AnyT; police_cases: AnyT; case_participants: AnyT; case_notes: AnyT; evidence: AnyT; evidence_custody: AnyT; statements: AnyT; police_reports: AnyT; warrants: AnyT; bolos: AnyT; arrests: AnyT; police_query_log: AnyT; dispatch_units: AnyT; dispatch_calls: AnyT; dispatch_assignments: AnyT; dispatch_events: AnyT; medical_records: AnyT; medical_events: AnyT; prescriptions: AnyT; health_insurance: AnyT; medical_bills: AnyT; court_cases: AnyT; hearings: AnyT; court_evidence: AnyT; verdicts: AnyT; appeals: AnyT; bails: AnyT; enforcements: AnyT; inmates: AnyT; prison_work: AnyT; prison_visits: AnyT; character_presence: AnyT; kresz_questions: AnyT; kresz_attempts: AnyT; driving_tests: AnyT; license_points: AnyT; parking_permits: AnyT; vehicle_transfers: AnyT; gov_counters: AnyT; scheduler_state: AnyT; scheduled_events: AnyT; bridge_clients: AnyT; bridge_events: AnyT;
  // CORE 9.5 FiveM preview
  fivem_dev_db: AnyT; fivem_pair_codes: AnyT; fivem_pair_attempts: AnyT; fivem_links: AnyT; fivem_sessions: AnyT; fivem_char_state: AnyT; fivem_vehicle_state: AnyT; fivem_job_routes: AnyT; fivem_actions: AnyT; fivem_flags: AnyT;
  ledger_accounts: LedgerAccountsT; journal_entries: JournalT; postings: PostingsT; economy_snapshots: SnapshotsT; audit_log: AuditT;
}
