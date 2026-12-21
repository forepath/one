import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

import {
  ANTIVIRUS_MAX_CHECKS_PER_DAY,
  ANTIVIRUS_MAX_SCAN_PATHS,
  ANTIVIRUS_MIN_CHECKS_PER_DAY,
  ANTIVIRUS_SCAN_PATH_MAX_LENGTH,
  ANTIVIRUS_SCAN_PATH_PATTERN,
  ANTIVIRUS_SCAN_TARGETS,
  ANTIVIRUS_SCHEDULE_FREQUENCIES,
  ANTIVIRUS_SCHEDULE_TIME_PATTERN,
  type AntivirusScanTarget,
  type AntivirusScannerMode,
  type AntivirusScheduleFrequency,
} from '../constants/antivirus.constants';
import type { AntivirusFindingState, AntivirusScanKind, AntivirusScanStatus } from '../entities/antivirus-scan.entity';

// ---- Requests ----

/** Start a scan: the whole system (without /proc, /sys, /dev, /run) or up to 16 absolute paths. */
export class AntivirusStartScanDto {
  @IsIn(ANTIVIRUS_SCAN_TARGETS as unknown as string[])
  target!: AntivirusScanTarget;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(ANTIVIRUS_MAX_SCAN_PATHS)
  @IsString({ each: true })
  @MaxLength(ANTIVIRUS_SCAN_PATH_MAX_LENGTH, { each: true })
  @Matches(ANTIVIRUS_SCAN_PATH_PATTERN, { each: true })
  paths?: string[];
}

export class AntivirusScheduleDto {
  @IsIn(ANTIVIRUS_SCHEDULE_FREQUENCIES as unknown as string[])
  frequency!: AntivirusScheduleFrequency;

  /** `HH:MM`, server time. */
  @IsString()
  @Matches(ANTIVIRUS_SCHEDULE_TIME_PATTERN)
  time!: string;

  /** 1 (Monday) … 7 (Sunday); weekly schedules only. */
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(7)
  weekday?: number;

  /** Empty or omitted: full system scan. */
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(ANTIVIRUS_MAX_SCAN_PATHS)
  @IsString({ each: true })
  @MaxLength(ANTIVIRUS_SCAN_PATH_MAX_LENGTH, { each: true })
  @Matches(ANTIVIRUS_SCAN_PATH_PATTERN, { each: true })
  paths?: string[];
}

export class AntivirusSettingsDto {
  @IsOptional()
  @IsIn(['daemon', 'on-demand'])
  scannerMode?: AntivirusScannerMode;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(ANTIVIRUS_MIN_CHECKS_PER_DAY)
  @Max(ANTIVIRUS_MAX_CHECKS_PER_DAY)
  checksPerDay?: number;
}

// ---- Responses ----

export interface AntivirusDatabaseDto {
  name: 'main' | 'daily' | 'bytecode';
  version: string | null;
  signatures: number | null;
  buildTime: string | null;
  updatedAt: string | null;
}

export interface AntivirusScheduleViewDto {
  frequency: AntivirusScheduleFrequency;
  time: string;
  weekday: number;
  /** Empty: full system scan. */
  paths: string[];
  timerActive: boolean;
}

export interface AntivirusStatusDto {
  /** ClamAV is installed on the host. */
  installed: boolean;
  /** An install or removal started from Decabill is running. */
  installing: boolean;
  engineVersion: string | null;
  databases: AntivirusDatabaseDto[];
  signatureCount: number | null;
  /** Last signature download (newest database file). */
  signaturesUpdatedAt: string | null;
  daemon: { unit: string | null; active: boolean };
  updater: { unit: string | null; active: boolean; checksPerDay: number | null };
  scannerMode: AntivirusScannerMode | null;
  memoryTotalBytes: number | null;
  /** Enough memory for the resident scanner (3 GiB). */
  daemonRecommended: boolean;
  schedule: AntivirusScheduleViewDto;
  quarantineCount: number;
  collectedAt: string;
}

export interface AntivirusScanDto {
  id: string;
  kind: AntivirusScanKind;
  /** Empty: full system scan. */
  paths: string[];
  status: AntivirusScanStatus;
  startedAt: string;
  finishedAt: string | null;
  scannedFiles: number | null;
  infectedFiles: number;
  warnings: boolean;
}

export interface AntivirusFindingDto {
  id: string;
  path: string;
  signature: string;
  state: AntivirusFindingState;
  quarantineId: string | null;
  handledAt: string | null;
}

export interface AntivirusScanDetailDto extends AntivirusScanDto {
  findings: AntivirusFindingDto[];
  findingsTruncated: boolean;
  /** Finding records refused as untrusted (for example a file name with a line break); they cannot be handled here. */
  rejectedRecords: number;
  /** Last lines of the scanner output while running or after a failure (never part of webhooks). */
  logTail: string | null;
}

export interface AntivirusOverviewDto {
  status: AntivirusStatusDto;
  scans: AntivirusScanDto[];
}

export interface AntivirusQuarantineEntryDto {
  id: string;
  path: string;
  signature: string | null;
  quarantinedAt: string | null;
  sizeBytes: number;
}

export interface AntivirusQuarantineResponseDto {
  entries: AntivirusQuarantineEntryDto[];
}

export interface AntivirusActionResponseDto {
  ok: true;
  action: string;
  performedAt: string;
}

export interface AntivirusSignatureUpdateResponseDto {
  ok: boolean;
  performedAt: string;
  /** Last lines of the freshclam output. */
  output: string;
}

export interface AntivirusSetupResponseDto {
  started: boolean;
}
