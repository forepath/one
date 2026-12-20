/** Tenant dunning mode (`DUNNING_MODE`). */
export type DunningMode = 'off' | 'proposal' | 'automatic';

/** Tenant collection handover mode (`COLLECTION_MODE`). */
export type CollectionMode = 'manual' | 'automatic';

/** Default interest rule (`DUNNING_INTEREST_RULE`). */
export type DunningInterestRule = 'off' | 'de_bgb_288' | 'eu_late_payment' | 'fixed';

/** Lifecycle of an invoice's dunning case. */
export type DunningStatus = 'active' | 'paused' | 'in_collection' | 'closed';

/** Issuing sends by email or not at all; letters go through the `send-letter` route. */
export type DunningNoticeDeliveryChoice = 'email' | 'none';

export type DunningCaseView = 'due' | 'active' | 'paused' | 'in_collection' | 'closed' | 'all';

export type CollectionCaseView = 'open' | 'pending' | 'submitted' | 'failed' | 'closed' | 'all';

export type CollectionCaseStatus = 'pending' | 'submitted' | 'failed' | 'closed';

export type CollectionCaseOutcome = 'recovered' | 'partially_recovered' | 'uncollectible' | 'withdrawn';

export type CollectionCaseEventType =
  | 'handover'
  | 'submitted'
  | 'submission_failed'
  | 'case_file_sent'
  | 'payout'
  | 'status'
  | 'note'
  | 'direct_payment'
  | 'closed';

/** Maximum number of dunning levels per tenant. */
export const DUNNING_MAX_LEVELS = 9;
/** Upper bound of the per-notice cost reimbursement (documented material / postage costs only; never on level 1). */
export const DUNNING_COST_REIMBURSEMENT_MAX = 5;
export const DUNNING_DAYS_MAX = 365;
export const DUNNING_TEXT_MAX_LENGTH = 2000;
export const DUNNING_LEVEL_NAME_MAX_LENGTH = 100;
export const DUNNING_NOTE_MAX_LENGTH = 500;
export const COLLECTION_NOTE_MAX_LENGTH = 500;

/** Texts of a level in one output language; empty fields fall back to the level's default texts. */
export interface DunningLevelTranslation {
  name?: string | null;
  introText?: string | null;
  closingText?: string | null;
}

/** Per-language texts of a level, keyed by output language (`en`, `de`). */
export interface DunningLevelTranslations {
  en?: DunningLevelTranslation | null;
  de?: DunningLevelTranslation | null;
}

/** Level definition (tenant level or built-in default). */
export interface DunningLevelDefinition {
  level: number;
  name: string;
  /** Level 1: days after the invoice due date; later levels: days after the previous notice's deadline. */
  daysAfterPrevious: number;
  /** Payment deadline printed on the notice (days after issue). */
  paymentDeadlineDays: number;
  /** Documented cost reimbursement of this notice (level 1: always 0). */
  costReimbursement: number;
  introText: string | null;
  closingText: string | null;
  /** Texts in the output languages (null: only the default texts). */
  translations?: DunningLevelTranslations | null;
}

/** `GET / PUT / DELETE admin/billing/dunning/levels`. */
export interface DunningLevelsView {
  /** True while the tenant has no own levels (built-in defaults apply). */
  defaults: boolean;
  levels: DunningLevelDefinition[];
}

export interface DunningLevelInput {
  name: string;
  daysAfterPrevious: number;
  paymentDeadlineDays: number;
  costReimbursement?: number;
  introText?: string | null;
  closingText?: string | null;
  /** Texts in the output languages; omitted or null: only the default texts. */
  translations?: DunningLevelTranslations | null;
}

export interface UpdateDunningLevelsDto {
  levels: DunningLevelInput[];
}

export interface CollectionAvailability {
  available: boolean;
  provider: string;
  providerName: string | null;
}

/** `GET admin/billing/dunning/overview`. */
export interface DunningOverview {
  mode: DunningMode;
  minAmount: number;
  interestRule: DunningInterestRule;
  flatFeeBusiness: boolean;
  /** `off`, a level (`1`-`9`) or `collection`. */
  orderBlockThreshold: string;
  suspensionThreshold: string;
  collection: CollectionAvailability & { mode: CollectionMode; graceDays: number };
  levels: DunningLevelsView;
}

export interface DunningNotice {
  id: string;
  number: string;
  level: number;
  levelName: string;
  noticeDate: string;
  deadline: string;
  currency: string;
  principalDue: number;
  interestAmount: number;
  feesAmount: number;
  flatFeeAmount: number;
  chargesOpen: number;
  totalDue: number;
  sentAt: string | null;
  sentVia: string | null;
  /** Admin only. */
  canSend?: boolean;
}

export interface DunningCharges {
  interest: number;
  fees: number;
  collected: number;
  waived: number;
  open: number;
}

export interface InvoiceDunningActions {
  canIssueNotice: boolean;
  canPause: boolean;
  canResume: boolean;
  canWaive: boolean;
  canHandOver: boolean;
}

export interface InvoiceDunningCollectionInfo {
  caseNumber: string;
  status: CollectionCaseStatus | string;
  outcome: CollectionCaseOutcome | string | null;
  agencyName: string | null;
  handedOverAt: string;
}

/** Dunning view of one invoice (customer: read-only fields; admin: plus case details and actions). */
export interface InvoiceDunning {
  invoiceId: string;
  invoiceNumber: string | null;
  status: DunningStatus | string | null;
  level: number;
  currency: string;
  principalDue: number;
  charges: DunningCharges;
  amountDue: number;
  defaultSince: string | null;
  notices: DunningNotice[];
  collection: InvoiceDunningCollectionInfo | null;
  /** Admin only from here on. */
  caseId?: string;
  nextActionOn?: string | null;
  nextStep?: 'notice' | 'handover' | null;
  pausedUntil?: string | null;
  pauseReason?: string | null;
  interestRule?: string | null;
  customerType?: string | null;
  chargesWaivedAt?: string | null;
  servicesSuspendedAt?: string | null;
  collectionCaseId?: string | null;
  customerDunningBlocked?: boolean;
  actions?: InvoiceDunningActions;
}

export interface DunningCaseListItem {
  caseId: string;
  invoiceId: string;
  invoiceNumber: string | null;
  userId: string;
  customerName: string | null;
  status: DunningStatus | string;
  level: number;
  levelCount: number;
  nextActionOn: string | null;
  nextStep: 'notice' | 'handover' | null;
  due: boolean;
  dueDate: string | null;
  currency: string;
  principalDue: number;
  chargesOpen: number;
  pausedUntil: string | null;
  collectionCaseId: string | null;
  updatedAt: string;
}

/** Tenant-wide case totals per view (independent of the requested view and search). */
export interface DunningCaseCounts {
  due: number;
  active: number;
  paused: number;
  in_collection: number;
  closed: number;
}

export interface PaginatedDunningCases {
  items: DunningCaseListItem[];
  total: number;
  counts?: DunningCaseCounts;
}

export interface DunningCaseListParams {
  view?: DunningCaseView;
  /** Invoice number or customer (company, name, email); max 200 characters. */
  search?: string;
  userId?: string;
  limit?: number;
  offset?: number;
}

export interface ReleaseDunningProposalsDto {
  invoiceIds: string[];
  channel?: DunningNoticeDeliveryChoice;
}

export interface ReleaseDunningProposalResult {
  invoiceId: string;
  noticeId?: string;
  noticeNumber?: string;
  error?: string;
}

export interface ReleaseDunningProposalsResponse {
  results: ReleaseDunningProposalResult[];
}

export interface PauseDunningDto {
  /** `YYYY-MM-DD`; open-ended when omitted. */
  until?: string;
  reason?: string;
}

export interface SendDunningNoticeResponse {
  noticeId: string;
  spoolJobId: string;
}

export interface CollectionCaseEvent {
  id: string;
  type: CollectionCaseEventType | string;
  amount: number | null;
  commission: number | null;
  occurredAt: string;
  note: string | null;
  externalRef: string | null;
}

export interface CollectionCase {
  id: string;
  number: string;
  invoiceId: string;
  invoiceNumber: string | null;
  userId: string;
  customerName: string | null;
  provider: string;
  externalId: string | null;
  status: CollectionCaseStatus | string;
  outcome: CollectionCaseOutcome | string | null;
  statusReason: string | null;
  currency: string;
  principalAmount: number;
  chargesAmount: number;
  recoveredAmount: number;
  commissionAmount: number;
  agencyName: string | null;
  agencyEmail: string | null;
  sentToAgencyAt: string | null;
  handedOverAt: string;
  closedAt: string | null;
  hasCaseFile: boolean;
  /** Detail only. */
  events?: CollectionCaseEvent[];
}

export interface PaginatedCollectionCases {
  items: CollectionCase[];
  total: number;
  availability: CollectionAvailability;
  /** Tenant-wide totals per status (independent of the requested view and search). */
  counts?: Partial<Record<CollectionCaseStatus, number>>;
}

export interface CollectionCaseListParams {
  view?: CollectionCaseView;
  /** Case or invoice number, customer, agency name or the provider's case id; max 200 characters. */
  search?: string;
  /** Only this customer's cases (user id, UUID v4). */
  userId?: string;
  limit?: number;
  offset?: number;
}

export interface RecordCollectionPayoutDto {
  amount: number;
  commission?: number;
  /** ISO date. */
  occurredAt?: string;
  reference?: string;
  note?: string;
}

export interface CloseCollectionCaseDto {
  outcome: CollectionCaseOutcome;
  note?: string;
}

export type CollectionCaseFileKind = 'pdf' | 'json';
