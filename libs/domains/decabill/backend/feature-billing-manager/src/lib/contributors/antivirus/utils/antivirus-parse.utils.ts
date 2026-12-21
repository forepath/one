import {
  ANTIVIRUS_SIGNATURE_PATTERN,
  type AntivirusScannerMode,
  type AntivirusScheduleFrequency,
  ANTIVIRUS_UUID_PATTERN,
} from '../constants/antivirus.constants';

/**
 * Parsers of the Antivirus host scripts (pure; exported for tests). Host output is untrusted: every value is checked,
 * unknown lines are ignored.
 */

/** freshclam's own default of database checks per day (`Checks` not set). */
export const FRESHCLAM_DEFAULT_CHECKS = 12;
export interface AntivirusDatabaseInfo {
  name: 'main' | 'daily' | 'bytecode';
  version: string | null;
  signatures: number | null;
  buildTime: string | null;
  /** File modification time (last download), ISO. */
  updatedAt: string | null;
}

export interface AntivirusHostSchedule {
  frequency: AntivirusScheduleFrequency;
  time: string;
  weekday: number;
  paths: string[];
  timerActive: boolean;
}

export interface AntivirusHostStatus {
  installed: boolean;
  engineVersion: string | null;
  databases: AntivirusDatabaseInfo[];
  daemonUnit: string | null;
  daemonActive: boolean;
  updaterUnit: string | null;
  updaterActive: boolean;
  checksPerDay: number | null;
  scannerMode: AntivirusScannerMode | null;
  memoryTotalBytes: number | null;
  schedule: AntivirusHostSchedule;
  quarantineCount: number;
}

export type AntivirusHostScanState = 'running' | 'exited' | 'lost';

export interface AntivirusHostScan {
  id: string;
  kind: 'manual' | 'scheduled';
  startedAt: Date | null;
  state: AntivirusHostScanState;
  exitCode: number | null;
  infectedFiles: number | null;
  scannedFiles: number | null;
}

export interface AntivirusHostReport {
  status: AntivirusHostStatus;
  scans: AntivirusHostScan[];
}

export interface AntivirusFinding {
  path: string;
  signature: string;
  /** `device:inode` when the file was a canonical regular file after the scan (null: it cannot be handled). */
  identity: string | null;
}

/** Control characters (a path with one cannot be shown or handled safely). */
// eslint-disable-next-line no-control-regex
const CONTROL_CHARACTERS = /[\u0000-\u001f\u007f]/;
/** Status words a complete clamscan / clamdscan record line ends with. */
const COMPLETE_RECORD_PATTERN =
  /: .*(FOUND|ERROR|OK|Excluded|Empty file|Symbolic link|Not supported file type|Access denied\.?)$/;

export interface AntivirusQuarantineHostEntry {
  id: string;
  path: string;
  signature: string | null;
  quarantinedAt: string | null;
  sizeBytes: number;
}

const UNIT_PATTERN = /^[A-Za-z0-9@._-]{1,64}$/;
const DB_NAMES = ['main', 'daily', 'bytecode'] as const;

export function parseAntivirusStatus(stdout: string | undefined): AntivirusHostReport {
  const lines = (stdout ?? '').split('\n').map((line) => line.trim());
  const values = new Map<string, string>();
  const scans: AntivirusHostScan[] = [];
  let section: 'none' | 'status' | 'scans' = 'none';

  for (const line of lines) {
    if (line === '@@status') {
      section = 'status';
      continue;
    }

    if (line === '@@scans') {
      section = 'scans';
      continue;
    }

    if (line === '@@end') {
      section = 'none';
      continue;
    }

    if (section === 'status') {
      const eq = line.indexOf('=');

      if (eq > 0) {
        values.set(line.slice(0, eq), line.slice(eq + 1));
      }
    } else if (section === 'scans') {
      const scan = parseScanLine(line);

      if (scan) {
        scans.push(scan);
      }
    }
  }

  const databases: AntivirusDatabaseInfo[] = [];

  for (const name of DB_NAMES) {
    const raw = values.get(`db_${name}`);

    if (raw) {
      databases.push(parseDatabase(name, raw));
    }
  }

  const memKb = toInt(values.get('mem_kb'));
  const checks = toInt(values.get('checks'));
  const mode = values.get('scanner_mode');

  return {
    status: {
      installed: values.get('installed') === '1',
      engineVersion: decodeLine(values.get('engine')),
      databases,
      daemonUnit: safeUnit(values.get('clamd_unit')),
      daemonActive: values.get('clamd_active') === '1',
      updaterUnit: safeUnit(values.get('freshclam_unit')),
      updaterActive: values.get('freshclam_active') === '1',
      // freshclam checks 12 times a day when `Checks` is not set (EL images ship it commented out).
      checksPerDay:
        checks !== null && checks > 0 ? checks : values.get('installed') === '1' ? FRESHCLAM_DEFAULT_CHECKS : null,
      scannerMode: mode === 'daemon' || mode === 'on-demand' ? mode : null,
      memoryTotalBytes: memKb !== null ? memKb * 1024 : null,
      schedule: parseSchedule(
        values.get('schedule'),
        values.get('scheduled_paths'),
        values.get('timer_active') === '1',
      ),
      quarantineCount: toInt(values.get('quarantine')) ?? 0,
    },
    scans,
  };
}

function parseScanLine(line: string): AntivirusHostScan | null {
  const parts = line.split(' ');

  if (parts.length !== 8 || parts[0] !== 'scan' || !ANTIVIRUS_UUID_PATTERN.test(parts[1])) {
    return null;
  }

  const [, id, kind, started, state, exit, infected, scanned] = parts;

  if (state !== 'running' && state !== 'exited' && state !== 'lost') {
    return null;
  }

  const startedSec = toInt(started);

  return {
    id,
    kind: kind === 'scheduled' ? 'scheduled' : 'manual',
    startedAt: startedSec && startedSec > 0 ? new Date(startedSec * 1000) : null,
    state,
    exitCode: toInt(exit),
    infectedFiles: toInt(infected),
    scannedFiles: toInt(scanned),
  };
}

function parseDatabase(name: AntivirusDatabaseInfo['name'], raw: string): AntivirusDatabaseInfo {
  const [encoded, mtime] = raw.split(' ');
  const info = decodeBase64(encoded ?? '');
  const field = (label: 'Version' | 'Build time' | 'Signatures'): string | null => {
    const line = info.split('\n').find((candidate) => candidate.startsWith(`${label}:`));

    return line
      ? line
          .slice(label.length + 1)
          .trim()
          .slice(0, 64) || null
      : null;
  };
  const mtimeSec = toInt(mtime);
  const version = field('Version');
  const signatures = toInt(field('Signatures') ?? undefined);

  return {
    name,
    version: version && /^\d{1,10}$/.test(version) ? version : null,
    signatures,
    buildTime: field('Build time'),
    updatedAt: mtimeSec && mtimeSec > 0 ? new Date(mtimeSec * 1000).toISOString() : null,
  };
}

function parseSchedule(
  raw: string | undefined,
  pathsB64: string | undefined,
  timerActive: boolean,
): AntivirusHostSchedule {
  const entries = new Map<string, string>();

  for (const part of (raw ?? '').split(';')) {
    const eq = part.indexOf('=');

    if (eq > 0) {
      entries.set(part.slice(0, eq).trim(), part.slice(eq + 1).trim());
    }
  }

  const frequency = entries.get('frequency');
  const time = entries.get('time') ?? '';
  const weekday = toInt(entries.get('weekday'));
  const paths = decodeBase64(pathsB64 ?? '')
    .split('\n')
    .map((path) => path.trim())
    .filter((path) => path.startsWith('/'))
    .slice(0, 64);

  return {
    frequency: frequency === 'daily' || frequency === 'weekly' ? frequency : 'off',
    time: /^([01]\d|2[0-3]):[0-5]\d$/.test(time) ? time : '03:00',
    weekday: weekday !== null && weekday >= 1 && weekday <= 7 ? weekday : 1,
    paths: paths.length === 1 && paths[0] === '/' ? [] : paths,
    timerActive,
  };
}

/**
 * Finding records of the findings script (`f <lineB64> <previousLineB64|-> <device:inode|->`) and `@@count <n>`.
 * Records are dropped (counted in `rejected`) when the path has control characters or the previous log line is an
 * unfinished path: clamscan prints file names unescaped, so a name with a line break could forge a record for any
 * path (`/home/u/x` + newline + `/etc/passwd: Eicar FOUND`).
 */
export function parseAntivirusFindings(stdout: string | undefined): {
  findings: AntivirusFinding[];
  total: number;
  rejected: number;
} {
  const findings: AntivirusFinding[] = [];
  let total = 0;
  let rejected = 0;

  for (const rawLine of (stdout ?? '').split('\n')) {
    const line = rawLine.trim();

    if (!line) continue;

    if (line.startsWith('@@count ')) {
      total = toInt(line.slice('@@count '.length)) ?? 0;
      continue;
    }

    const parts = line.split(' ');

    if (parts.length !== 4 || parts[0] !== 'f') continue;

    const finding = parseFindingLine(decodeBase64(parts[1]));
    const previous = parts[2] === '-' ? '' : decodeBase64(parts[2]);

    if (!finding || isIncompleteRecord(previous)) {
      rejected++;
      continue;
    }

    findings.push({ ...finding, identity: /^\d{1,20}:\d{1,20}$/.test(parts[3]) ? parts[3] : null });
  }

  return { findings, total: Math.max(total, findings.length + rejected), rejected };
}

/** A log line that starts a path but does not end like a record: the next line continues a file name. */
export function isIncompleteRecord(previousLine: string): boolean {
  return previousLine.startsWith('/') && !COMPLETE_RECORD_PATTERN.test(previousLine);
}

/** `/path/to/file: Signature.Name FOUND` (the path may itself contain `: `, the last one separates). */
export function parseFindingLine(line: string): Omit<AntivirusFinding, 'identity'> | null {
  if (!line.endsWith(' FOUND') || CONTROL_CHARACTERS.test(line)) return null;

  const body = line.slice(0, -' FOUND'.length);
  const separator = body.lastIndexOf(': ');

  if (separator <= 0) return null;

  const path = body.slice(0, separator);
  // Unusual signature names are kept (sanitized) so the finding still counts and can be handled.
  const signature = body
    .slice(separator + 2)
    .trim()
    .replace(/[^A-Za-z0-9._:+-]/g, '_')
    .slice(0, 200);

  if (!path.startsWith('/') || path.length > 4096 || !ANTIVIRUS_SIGNATURE_PATTERN.test(signature)) {
    return null;
  }

  return { path, signature };
}

export function parseAntivirusQuarantine(stdout: string | undefined): AntivirusQuarantineHostEntry[] {
  const entries: AntivirusQuarantineHostEntry[] = [];

  for (const rawLine of (stdout ?? '').split('\n')) {
    const parts = rawLine.trim().split(' ');

    if (parts.length !== 6 || parts[0] !== 'q' || !ANTIVIRUS_UUID_PATTERN.test(parts[1])) {
      continue;
    }

    const path = parts[2] === '-' ? '' : decodeBase64(parts[2]);
    const signature = parts[3] === '-' ? '' : decodeBase64(parts[3]);
    const quarantinedSec = toInt(parts[4]);

    entries.push({
      id: parts[1],
      path: path.startsWith('/') && !CONTROL_CHARACTERS.test(path) ? path : '',
      signature: ANTIVIRUS_SIGNATURE_PATTERN.test(signature) ? signature : null,
      quarantinedAt: quarantinedSec && quarantinedSec > 0 ? new Date(quarantinedSec * 1000).toISOString() : null,
      sizeBytes: toInt(parts[5]) ?? 0,
    });
  }

  return entries.sort((a, b) => (b.quarantinedAt ?? '').localeCompare(a.quarantinedAt ?? ''));
}

/** `ClamAV 1.0.7/27500/Mon Dec 15 08:21:00 2025` → engine version `1.0.7`. */
function decodeLine(encoded: string | undefined): string | null {
  const text =
    decodeBase64(encoded ?? '')
      .split('\n')[0]
      ?.trim() ?? '';
  const match = /^ClamAV\s+([0-9][0-9A-Za-z.~+-]{0,31})/.exec(text);

  return match ? match[1] : null;
}

function decodeBase64(value: string): string {
  if (!value || !/^[A-Za-z0-9+/=]+$/.test(value)) return '';

  return Buffer.from(value, 'base64').toString('utf-8');
}

function safeUnit(value: string | undefined): string | null {
  const trimmed = value?.trim() ?? '';

  return UNIT_PATTERN.test(trimmed) ? trimmed : null;
}

function toInt(value: string | undefined | null): number | null {
  if (value === undefined || value === null || !/^\d{1,15}$/.test(value.trim())) return null;

  return Number.parseInt(value.trim(), 10);
}
