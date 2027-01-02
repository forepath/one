import type { ComponentFixture } from '@angular/core/testing';
import { BehaviorSubject } from 'rxjs';

import type {
  AntivirusOverview,
  AntivirusQuarantineEntry,
  AntivirusScanDetail,
  AntivirusSelection,
} from '../types/antivirus.types';

export const SCAN_ID = '3f2b8c1a-5d4e-4f6a-9b7c-1a2b3c4d5e6f';

export const OVERVIEW: AntivirusOverview = {
  status: {
    installed: true,
    installing: false,
    engineVersion: '1.4.3',
    databases: [
      { name: 'daily', version: '27500', signatures: 2_000_000, buildTime: 'x', updatedAt: '2026-12-21T06:00:00.000Z' },
    ],
    signatureCount: 2_000_000,
    signaturesUpdatedAt: '2026-12-21T06:00:00.000Z',
    daemon: { unit: 'clamav-daemon', active: true },
    updater: { unit: 'clamav-freshclam', active: true, checksPerDay: 24 },
    scannerMode: 'daemon',
    memoryTotalBytes: 4 * 1024 ** 3,
    daemonRecommended: true,
    schedule: { frequency: 'off', time: '03:00', weekday: 1, paths: [], timerActive: false },
    quarantineCount: 0,
    collectedAt: '2026-12-21T07:00:00.000Z',
  },
  scans: [],
};

export const RUNNING_SCAN: AntivirusScanDetail = {
  id: SCAN_ID,
  kind: 'manual',
  paths: [],
  status: 'running',
  startedAt: '2026-12-21T07:00:00.000Z',
  finishedAt: null,
  scannedFiles: null,
  infectedFiles: 0,
  warnings: false,
  findings: [],
  findingsTruncated: false,
  rejectedRecords: 0,
  logTail: null,
};

export const FINISHED_SCAN: AntivirusScanDetail = {
  ...RUNNING_SCAN,
  status: 'completed',
  finishedAt: '2026-12-21T08:00:00.000Z',
  infectedFiles: 1,
  rejectedRecords: 2,
  findings: [
    {
      id: 'f-1',
      path: '/srv/x.php',
      signature: 'Php.Webshell-1',
      state: 'detected',
      quarantineId: null,
      handledAt: null,
    },
  ],
};

export const QUARANTINE_ENTRY: AntivirusQuarantineEntry = {
  id: 'q-1',
  path: '/srv/y.php',
  signature: 'Eicar-Signature',
  quarantinedAt: '2026-12-21T08:00:00.000Z',
  sizeBytes: 2048,
};

/** The facade with subjects in place of the store. */
// eslint-disable-next-line @typescript-eslint/explicit-function-return-type -- the exact fake is the useful type
export function createAntivirusFacade() {
  return {
    overview$: new BehaviorSubject<AntivirusOverview | null>(OVERVIEW),
    selection$: new BehaviorSubject<AntivirusSelection | null>(null),
    scan$: new BehaviorSubject<AntivirusScanDetail | null>(null),
    quarantine$: new BehaviorSubject<AntivirusQuarantineEntry[] | null>(null),
    loadingOverview$: new BehaviorSubject(false),
    loadingScan$: new BehaviorSubject(false),
    loadingQuarantine$: new BehaviorSubject(false),
    pendingKey$: new BehaviorSubject<string | null>(null),
    actionError$: new BehaviorSubject<string | null>(null),
    notice$: new BehaviorSubject<string | null>(null),
    sectionError$: new BehaviorSubject<string | null>(null),
    error$: new BehaviorSubject<string | null>(null),
    setupRunning$: new BehaviorSubject(false),
    scanRunning$: new BehaviorSubject(false),
    enter: jest.fn(),
    select: jest.fn(),
    run: jest.fn(),
    reload: jest.fn(),
    reloadQuarantine: jest.fn(),
    clearNotice: jest.fn(),
    clear: jest.fn(),
  };
}

/** Element by its test id. */
export function findByTestId(fixture: ComponentFixture<unknown>, testId: string): HTMLElement | null {
  return (fixture.nativeElement as HTMLElement).querySelector(`[data-testid="${testId}"]`);
}

export function clickTestId(fixture: ComponentFixture<unknown>, testId: string): void {
  const element = findByTestId(fixture, testId);

  if (!element) throw new Error(`No element ${testId}`);

  (element.querySelector('button') ?? element).click();
  fixture.detectChanges();
}
