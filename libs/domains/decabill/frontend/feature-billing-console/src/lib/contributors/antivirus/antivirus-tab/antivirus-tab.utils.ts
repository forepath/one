import type { FpcBadgeTone } from '@forepath/shared/frontend/ui-components';

import { ANTIVIRUS_MAX_SCAN_PATHS, ANTIVIRUS_SCAN_PATH_PATTERN } from '../antivirus.constants';
import type { AntivirusScan, AntivirusScanStatus, AntivirusStatus } from '../antivirus.types';

/** Signatures older than this count as outdated (freshclam checks several times a day). */
export const ANTIVIRUS_SIGNATURES_STALE_MS = 3 * 86_400_000;

export type AntivirusSignatureState = 'current' | 'outdated' | 'missing';

/** Freshness of the signature databases (missing: none downloaded yet). */
export function signatureState(status: AntivirusStatus | null | undefined, now = Date.now()): AntivirusSignatureState {
  if (!status?.signaturesUpdatedAt) return 'missing';

  const updated = Date.parse(status.signaturesUpdatedAt);

  return Number.isFinite(updated) && now - updated <= ANTIVIRUS_SIGNATURES_STALE_MS ? 'current' : 'outdated';
}

export function scanStatusTone(scan: Pick<AntivirusScan, 'status' | 'infectedFiles'>): FpcBadgeTone {
  if (scan.status === 'running') return 'info';

  if (scan.status === 'failed') return 'danger';

  if (scan.status === 'canceled') return 'neutral';

  return scan.infectedFiles > 0 ? 'danger' : 'success';
}

/**
 * Paths of the scan / schedule form: one per line, trimmed, empty lines dropped. Returns an error key when a line is
 * not an absolute path of the allowed characters, contains `.` / `..` segments or there are too many.
 */
export function parseScanPaths(text: string): { paths: string[]; error: 'invalid' | 'tooMany' | null } {
  const paths = [
    ...new Set(
      text
        .split('\n')
        .map((line) => line.trim())
        .filter((line) => line.length > 0),
    ),
  ];

  if (paths.length > ANTIVIRUS_MAX_SCAN_PATHS) return { paths, error: 'tooMany' };

  const invalid = paths.some(
    (path) =>
      path.length > 512 ||
      !ANTIVIRUS_SCAN_PATH_PATTERN.test(path) ||
      path.split('/').some((segment) => segment === '.' || segment === '..'),
  );

  return { paths, error: invalid ? 'invalid' : null };
}

export function formatBytes(bytes: number | null | undefined): string {
  if (bytes == null || !Number.isFinite(bytes) || bytes < 0) return '-';

  const units = ['B', 'KiB', 'MiB', 'GiB', 'TiB'];
  let value = bytes;
  let unit = 0;

  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit++;
  }

  return `${value.toFixed(value >= 10 || unit === 0 ? 0 : 1)} ${units[unit]}`;
}

export function formatCount(value: number | null | undefined, locale: string): string {
  return value == null ? '-' : new Intl.NumberFormat(locale).format(value);
}

/** Scans that match the sidebar search (date text, paths, status words). */
export function filterScans(
  scans: readonly AntivirusScan[],
  query: string,
  haystack: (scan: AntivirusScan) => string,
): AntivirusScan[] {
  const needle = query.trim().toLowerCase();

  return needle ? scans.filter((scan) => haystack(scan).toLowerCase().includes(needle)) : [...scans];
}

export function isFinished(status: AntivirusScanStatus): boolean {
  return status !== 'running';
}
