import type { OutputLanguage } from '@forepath/shared/backend/util-i18n';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsDateString,
  IsIn,
  IsInt,
  IsNumber,
  IsObject,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';

import { COLLECTION_CASE_OUTCOMES, COLLECTION_NOTE_MAX_LENGTH } from '../constants/collection.constants';
import {
  DUNNING_COST_REIMBURSEMENT_MAX,
  DUNNING_DAYS_MAX,
  DUNNING_LEVEL_NAME_MAX_LENGTH,
  DUNNING_MAX_LEVELS,
  DUNNING_NOTE_MAX_LENGTH,
  DUNNING_TEXT_MAX_LENGTH,
} from '../constants/dunning.constants';

/** Issuing sends by email or not at all; letters go through the `send-letter` route (scope `letters:admin`). */
export const NOTICE_DELIVERY_CHOICES = ['email', 'none'] as const;
export const DUNNING_CASE_VIEWS = ['due', 'active', 'paused', 'in_collection', 'closed', 'all'] as const;
export const COLLECTION_CASE_VIEWS = ['open', 'pending', 'submitted', 'failed', 'closed', 'all'] as const;

/** Texts of a level in one further language (empty fields fall back to the plain texts). */
export class DunningLevelTranslationDto {
  @IsOptional()
  @IsString({ message: 'name must be a string' })
  @MaxLength(DUNNING_LEVEL_NAME_MAX_LENGTH)
  name?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(DUNNING_TEXT_MAX_LENGTH)
  introText?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(DUNNING_TEXT_MAX_LENGTH)
  closingText?: string | null;
}

/** Per-language texts of a level, keyed by output language (one property per language; others are refused). */
export class DunningLevelTranslationsDto implements Partial<Record<OutputLanguage, DunningLevelTranslationDto | null>> {
  @IsOptional()
  @IsObject()
  @ValidateNested()
  @Type(() => DunningLevelTranslationDto)
  en?: DunningLevelTranslationDto | null;

  @IsOptional()
  @IsObject()
  @ValidateNested()
  @Type(() => DunningLevelTranslationDto)
  de?: DunningLevelTranslationDto | null;
}

export class DunningLevelInputDto {
  @IsString({ message: 'name must be a string' })
  @MaxLength(DUNNING_LEVEL_NAME_MAX_LENGTH)
  name!: string;

  @IsInt({ message: 'daysAfterPrevious must be a whole number' })
  @Min(1)
  @Max(DUNNING_DAYS_MAX)
  daysAfterPrevious!: number;

  @IsInt({ message: 'paymentDeadlineDays must be a whole number' })
  @Min(1)
  @Max(DUNNING_DAYS_MAX)
  paymentDeadlineDays!: number;

  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 }, { message: 'costReimbursement must be a number with at most 2 decimals' })
  @Min(0)
  @Max(DUNNING_COST_REIMBURSEMENT_MAX)
  costReimbursement?: number;

  @IsOptional()
  @IsString()
  @MaxLength(DUNNING_TEXT_MAX_LENGTH)
  introText?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(DUNNING_TEXT_MAX_LENGTH)
  closingText?: string | null;

  /** Texts in further languages (`{ de: { name, introText, closingText } }`). */
  @IsOptional()
  @IsObject()
  @ValidateNested()
  @Type(() => DunningLevelTranslationsDto)
  translations?: DunningLevelTranslationsDto | null;
}

export class UpdateDunningLevelsDto {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(DUNNING_MAX_LEVELS)
  @ValidateNested({ each: true })
  @Type(() => DunningLevelInputDto)
  levels!: DunningLevelInputDto[];
}

export class IssueDunningNoticeDto {
  @IsOptional()
  @IsIn(NOTICE_DELIVERY_CHOICES)
  channel?: (typeof NOTICE_DELIVERY_CHOICES)[number];

  /** Level the caller expects to issue (current level + 1): a repeated submit is refused with 409. */
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(DUNNING_MAX_LEVELS)
  expectedLevel?: number;
}

export class ReleaseDunningProposalsDto {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(100)
  @IsUUID('4', { each: true })
  invoiceIds!: string[];

  @IsOptional()
  @IsIn(NOTICE_DELIVERY_CHOICES)
  channel?: (typeof NOTICE_DELIVERY_CHOICES)[number];
}

export class MarkDunningNoticeSentDto {
  @IsOptional()
  @IsDateString({}, { message: 'sentAt must be an ISO date' })
  sentAt?: string;
}

export class PauseDunningDto {
  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'until must be a date (YYYY-MM-DD)' })
  until?: string;

  @IsOptional()
  @IsString()
  @MaxLength(DUNNING_NOTE_MAX_LENGTH)
  reason?: string;
}

export class WaiveDunningChargesDto {
  @IsOptional()
  @IsString()
  @MaxLength(DUNNING_NOTE_MAX_LENGTH)
  note?: string;
}

export class SetCustomerDunningBlockDto {
  @IsBoolean()
  blocked!: boolean;
}

export class DunningCaseListQueryDto {
  @IsOptional()
  @IsIn(DUNNING_CASE_VIEWS)
  view?: (typeof DUNNING_CASE_VIEWS)[number];

  /** Invoice number, customer name or email (case-insensitive substring). */
  @IsOptional()
  @IsString()
  @MaxLength(200)
  search?: string;

  @IsOptional()
  @IsUUID('4')
  userId?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  offset?: number;
}

export class CollectionCaseListQueryDto {
  @IsOptional()
  @IsIn(COLLECTION_CASE_VIEWS)
  view?: (typeof COLLECTION_CASE_VIEWS)[number];

  /** Case number, invoice number, customer name or email, agency or provider case id (case-insensitive substring). */
  @IsOptional()
  @IsString()
  @MaxLength(200)
  search?: string;

  /** Only the collection cases of this customer (user id). */
  @IsOptional()
  @IsUUID('4')
  userId?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  offset?: number;
}

export class RecordCollectionPayoutDto {
  @IsNumber({ maxDecimalPlaces: 2 }, { message: 'amount must be a number with at most 2 decimals' })
  @Min(0.01)
  @Max(99_999_999)
  amount!: number;

  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 }, { message: 'commission must be a number with at most 2 decimals' })
  @Min(0)
  @Max(99_999_999)
  commission?: number;

  @IsOptional()
  @IsDateString({}, { message: 'occurredAt must be an ISO date' })
  occurredAt?: string;

  @IsOptional()
  @IsString()
  @MaxLength(255)
  reference?: string;

  @IsOptional()
  @IsString()
  @MaxLength(COLLECTION_NOTE_MAX_LENGTH)
  note?: string;
}

export class CloseCollectionCaseDto {
  @IsIn(COLLECTION_CASE_OUTCOMES)
  outcome!: (typeof COLLECTION_CASE_OUTCOMES)[number];

  @IsOptional()
  @IsString()
  @MaxLength(COLLECTION_NOTE_MAX_LENGTH)
  note?: string;
}

export class CollectionCaseNoteDto {
  @IsString()
  @MaxLength(COLLECTION_NOTE_MAX_LENGTH)
  note!: string;
}

export class CollectionCaseFileQueryDto {
  @IsOptional()
  @IsIn(['pdf', 'json'])
  kind?: 'pdf' | 'json';
}

// ── Responses ─────────────────────────────────────────────────────────────

export interface DunningNoticeResponseDto {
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

export interface DunningChargesResponseDto {
  interest: number;
  fees: number;
  collected: number;
  waived: number;
  open: number;
}

export interface InvoiceDunningResponseDto {
  invoiceId: string;
  invoiceNumber: string | null;
  status: string | null;
  level: number;
  currency: string;
  principalDue: number;
  charges: DunningChargesResponseDto;
  amountDue: number;
  defaultSince: string | null;
  notices: DunningNoticeResponseDto[];
  collection: {
    caseNumber: string;
    status: string;
    outcome: string | null;
    agencyName: string | null;
    handedOverAt: string;
  } | null;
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
  actions?: {
    canIssueNotice: boolean;
    canPause: boolean;
    canResume: boolean;
    canWaive: boolean;
    canHandOver: boolean;
  };
}

export interface DunningCaseListItemDto {
  caseId: string;
  invoiceId: string;
  invoiceNumber: string | null;
  userId: string;
  customerName: string | null;
  status: string;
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

export interface CollectionCaseResponseDto {
  id: string;
  number: string;
  invoiceId: string;
  invoiceNumber: string | null;
  userId: string;
  customerName: string | null;
  provider: string;
  externalId: string | null;
  status: string;
  outcome: string | null;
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
  events?: Array<{
    id: string;
    type: string;
    amount: number | null;
    commission: number | null;
    occurredAt: string;
    note: string | null;
    externalRef: string | null;
  }>;
}
