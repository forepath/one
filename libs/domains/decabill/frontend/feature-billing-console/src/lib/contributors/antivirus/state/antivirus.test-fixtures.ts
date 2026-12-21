import type { AntivirusOverview, AntivirusScanDetail } from '../antivirus.types';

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
