export type AntivirusScannerMode = 'daemon' | 'on-demand';
export type AntivirusScheduleFrequency = 'off' | 'daily' | 'weekly';
export type AntivirusScanKind = 'manual' | 'scheduled';
export type AntivirusScanStatus = 'running' | 'completed' | 'failed' | 'canceled';
export type AntivirusFindingState = 'detected' | 'quarantined' | 'deleted' | 'missing';
export type AntivirusFindingAction = 'quarantine' | 'delete';
export type AntivirusQuarantineAction = 'restore' | 'delete';
export type AntivirusSignatureState = 'current' | 'outdated' | 'missing';
export type AntivirusScanTarget = 'full' | 'paths';

export interface AntivirusDatabase {
  name: 'main' | 'daily' | 'bytecode';
  version: string | null;
  signatures: number | null;
  buildTime: string | null;
  updatedAt: string | null;
}

export interface AntivirusSchedule {
  frequency: AntivirusScheduleFrequency;
  time: string;
  weekday: number;
  /** Empty: full system scan. */
  paths: string[];
  timerActive: boolean;
}

export interface AntivirusStatus {
  installed: boolean;
  installing: boolean;
  engineVersion: string | null;
  databases: AntivirusDatabase[];
  signatureCount: number | null;
  signaturesUpdatedAt: string | null;
  daemon: { unit: string | null; active: boolean };
  updater: { unit: string | null; active: boolean; checksPerDay: number | null };
  scannerMode: AntivirusScannerMode | null;
  memoryTotalBytes: number | null;
  daemonRecommended: boolean;
  schedule: AntivirusSchedule;
  quarantineCount: number;
  collectedAt: string;
}

export interface AntivirusScan {
  id: string;
  kind: AntivirusScanKind;
  paths: string[];
  status: AntivirusScanStatus;
  startedAt: string;
  finishedAt: string | null;
  scannedFiles: number | null;
  infectedFiles: number;
  warnings: boolean;
}

export interface AntivirusFinding {
  id: string;
  path: string;
  signature: string;
  state: AntivirusFindingState;
  quarantineId: string | null;
  handledAt: string | null;
}

export interface AntivirusScanDetail extends AntivirusScan {
  findings: AntivirusFinding[];
  findingsTruncated: boolean;
  /** Finding records refused as untrusted (for example a file name with a line break). */
  rejectedRecords: number;
  logTail: string | null;
}

export interface AntivirusOverview {
  status: AntivirusStatus;
  scans: AntivirusScan[];
}

export interface AntivirusQuarantineEntry {
  id: string;
  path: string;
  signature: string | null;
  quarantinedAt: string | null;
  sizeBytes: number;
}

export interface AntivirusQuarantineResponse {
  entries: AntivirusQuarantineEntry[];
}

export interface AntivirusActionResponse {
  ok: boolean;
  action: string;
  performedAt: string;
}

export interface AntivirusSignatureUpdateResponse {
  ok: boolean;
  performedAt: string;
  output: string;
}

export interface AntivirusSetupResponse {
  started: boolean;
}

export interface AntivirusStartScanInput {
  target: AntivirusScanTarget;
  paths?: string[];
}

export interface AntivirusScheduleInput {
  frequency: AntivirusScheduleFrequency;
  time: string;
  weekday?: number;
  paths?: string[];
}

export interface AntivirusSettingsInput {
  scannerMode?: AntivirusScannerMode;
  checksPerDay?: number;
}

/** What the details column shows. */
export type AntivirusSelection =
  | { type: 'status' }
  | { type: 'scan'; id: string }
  | { type: 'quarantine' }
  | { type: 'schedule' };

/** Mutations of the tab (one effect runs them, the overview reloads afterwards). */
export type AntivirusRequest =
  | { kind: 'startScan'; input: AntivirusStartScanInput }
  | { kind: 'cancelScan'; scanId: string }
  | { kind: 'finding'; scanId: string; findingId: string; action: AntivirusFindingAction }
  | { kind: 'quarantine'; entryId: string; action: AntivirusQuarantineAction }
  | { kind: 'updateSignatures' }
  | { kind: 'schedule'; input: AntivirusScheduleInput }
  | { kind: 'settings'; input: AntivirusSettingsInput }
  | { kind: 'install' };
