import { parseDetachedRunStatus } from '@forepath/decabill/backend/util-contributor-host';

import { LOCKED_VOLUME_ID } from '../constants/backup-volumes.constants';
import type { BackupSnapshotRef, BackupVolumeRef } from '../types/backup-records.types';
import type { BackupHostResult } from '../types/backup-results.types';

import { parseHostKeys } from './backup-host-keys.utils';
import { toCount, decodeField, parseJsonObject } from './backup-parse-values.utils';
import { isSafeBackupPath, isVolumeSystemPath } from './backup-path.utils';
import { parseVolumeLabels } from './backup-volume-labels.utils';
import { isLockedVolumeData } from './scripts/backup-volume.utils';

/**
 * Parsers of what a server reports. The customer is root there: every value is bounded and checked before it is
 * stored, shown or used in a later script.
 */

const MAX_ITEMS = 500;
const SNAPSHOT_ID = /^[a-f0-9]{64}$/;
const NAME = /^[A-Za-z0-9][A-Za-z0-9_.-]{0,254}$/;
const WARNING_CODES = [
  'volume_missing',
  'project_missing',
  'path_missing',
  'path_through_link',
  'path_no_answer',
  'project_stopped',
  'dump_failed',
  'files_unreadable',
  'container_not_started',
  'container_not_stopped',
  'project_not_started',
  'import_failed',
  'files_not_restored',
  'mounts_not_restored',
  'finish_not_scheduled',
  'docker_not_running',
  'swarm_task_not_stopped',
  'swarm_task_running',
  'swarm_service_not_running',
  'swarm_import_failed',
  'swarm_import_host_network',
  'swarm_database_closed',
  'swarm_import_health_check',
  'swarm_import_no_space',
  'swarm_password_changed',
  'restore_login_left',
  'volume_empty',
  'volume_blocked',
  'volume_not_mounted',
  'volume_not_restored',
  'pause_timeout',
  'pause_interrupted',
  'pause_no_space',
  'pause_not_covered',
  'pause_failed',
];

/** Printable text of a server log (control and escape characters removed, bounded). */
export function sanitizeBackupLog(text: string, maxLength = 32_768): string {
  return (
    text
      // eslint-disable-next-line no-control-regex
      .replace(/\u001b\[[0-9;?]*[A-Za-z]/g, '')
      // eslint-disable-next-line no-control-regex
      .replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, '')
      .slice(-maxLength)
  );
}

const list = (value: string): string[] => value.split('\n').filter(Boolean).slice(0, MAX_ITEMS);

export function parseBackupHostResult(stdout: string | undefined, runId: string): BackupHostResult {
  const text = stdout ?? '';
  const status = parseDetachedRunStatus(text).find((entry) => entry.runId === runId);
  const result: BackupHostResult = {
    state: status?.state ?? 'unknown',
    exitCode: status?.exitCode ?? null,
    finishedCode: null,
    restarting: false,
    log: sanitizeBackupLog(status?.logTail ?? ''),
    progress: null,
    initialized: false,
    checked: false,
    hostKeys: [],
    hostKeyServer: null,
    snapshots: [],
    manifest: {
      osId: null,
      osVersion: null,
      arch: null,
      projects: [],
      volumes: [],
      looseContainers: [],
      containersStopped: false,
      pausedSeconds: null,
    },
    warnings: [],
    left: [],
    filesTotal: null,
    bytesTotal: null,
    bytesAdded: null,
  };
  const { manifest } = result;

  for (const line of text.split('\n')) {
    if (line.startsWith('@@finished ')) {
      const code = Number.parseInt(line.slice(11), 10);

      result.finishedCode = Number.isFinite(code) ? code : 1;
      continue;
    }

    if (line.startsWith('@@progress ')) {
      const percent = parseJsonObject(decodeField(`:${line.slice(11).trim()}`))['percent_done'];

      if (typeof percent === 'number' && percent >= 0) result.progress = Math.min(100, Math.round(percent * 100));

      continue;
    }

    const match = /^@([a-z]+)((?: :[A-Za-z0-9+/=]*)*)$/.exec(line.trimEnd());

    if (!match) continue;

    const fields = match[2].trim().split(' ').map(decodeField);

    switch (match[1]) {
      case 'initialized':
        result.initialized = true;
        break;
      case 'checked':
        result.checked = true;
        break;
      case 'restart':
        result.restarting = true;
        break;
      case 'stopped':
        manifest.containersStopped = true;
        break;
      case 'paused':
        manifest.pausedSeconds = toCount(Number(fields[0] || NaN));
        break;
      case 'hostkeys':
        result.hostKeys = parseHostKeys(fields[0] ?? '');
        result.hostKeyServer =
          fields[1] && /^\d{1,5}$/.test(fields[2] ?? '') ? { host: fields[1], port: Number(fields[2]) } : null;
        break;
      case 'os':
        [manifest.osId, manifest.osVersion, manifest.arch] = [0, 1, 2].map((index) =>
          /^[A-Za-z0-9._-]{1,32}$/.test(fields[index] ?? '') ? fields[index] : null,
        );
        break;
      case 'loose':
        if (NAME.test(fields[0] ?? '') && manifest.looseContainers.length < MAX_ITEMS) {
          manifest.looseContainers.push(fields[0]);
        }

        break;

      case 'left':

      case 'warning': {
        const [code, ...rest] = (fields[0] ?? '').split(':');
        const into = match[1] === 'left' ? result.left : result.warnings;

        if (WARNING_CODES.includes(code) && into.length < 50) {
          into.push(`${code}:${sanitizeBackupLog(rest.join(':'), 200).replace(/\s+/g, ' ')}`);
        }

        break;
      }

      case 'volume':
        if (NAME.test(fields[0] ?? '') && isSafeBackupPath(fields[1] ?? '') && manifest.volumes.length < MAX_ITEMS) {
          const volume = volumeRef(fields);

          if (volume) manifest.volumes.push(volume);
        }

        break;

      case 'project': {
        const [name, directory, files, volumes, binds] = fields;

        if (/^[a-z0-9][a-z0-9_-]{0,127}$/.test(name ?? '') && isSafeDirectory(directory ?? '')) {
          manifest.projects.push({
            name,
            directory,
            configFiles: (files ?? '')
              .split(',')
              .filter((file) => isSafeBackupPath(file) && !/[|,]/.test(file))
              .slice(0, 20),
            volumes: list(volumes ?? '').filter((volume) => NAME.test(volume)),
            binds: list(binds ?? '').filter((bind) => isSafeBackupPath(bind)),
          });
          manifest.projects = manifest.projects.slice(0, MAX_ITEMS);
        }

        break;
      }

      case 'snapshot': {
        const summary = parseJsonObject(fields[1] ?? '');
        const id = summary['snapshot_id'];

        if (typeof id !== 'string' || !SNAPSHOT_ID.test(id) || result.snapshots.length >= MAX_ITEMS) break;

        if (fields[0] === 'files') {
          result.snapshots.push({ id, kind: 'files' });
          result.filesTotal = toCount(summary['total_files_processed']);
        } else if (['postgres', 'mysql', 'mongodb'].includes(fields[2] ?? '') && NAME.test(fields[5] ?? '')) {
          result.snapshots.push({
            id,
            kind: 'dump',
            engine: fields[2] as BackupSnapshotRef['engine'],
            container: NAME.test(fields[3] ?? '') ? fields[3] : null,
            project: NAME.test(fields[4] ?? '') ? fields[4] : null,
            file: fields[5],
            ...(NAME.test(fields[6] ?? '') ? { service: fields[6] } : {}),
            ...(NAME.test(fields[7] ?? '') ? { volume: fields[7] } : {}),
            ...(toCount(summary['total_bytes_processed'])
              ? { size: toCount(summary['total_bytes_processed']) ?? 0 }
              : {}),
          });
        } else {
          break;
        }

        const add = (current: number | null, value: unknown): number =>
          Math.min((current ?? 0) + (toCount(value) ?? 0), Number.MAX_SAFE_INTEGER);

        result.bytesTotal = add(result.bytesTotal, summary['total_bytes_processed']);
        result.bytesAdded = add(result.bytesAdded, summary['data_added_packed']);
        break;
      }
    }
  }

  return result;
}

/** Id, start counter and label only for volumes that really lie where Decabill keeps locked ones. */
/** A locked volume can stand for a path of the customer; one that a restore must not replace is left out here. */
function volumeRef([name, mountpoint, id, starts, meta, labels]: string[]): BackupVolumeRef | null {
  if (!LOCKED_VOLUME_ID.test(id ?? '')) {
    return { name, mountpoint, ...(labels === undefined ? {} : { labels: parseVolumeLabels(labels) }) };
  }

  if (!isLockedVolumeData(id, mountpoint) && (mountpoint.includes('|') || isVolumeSystemPath(mountpoint))) return null;

  const details = parseJsonObject(meta ?? '');
  const part = (...keys: string[]): string | undefined =>
    keys.map((key) => details[key]).find((value): value is string => typeof value === 'string' && NAME.test(value));
  const label = [part('stack'), part('volume', 'volumeKey', 'key') ?? part('service')].filter(Boolean).join('_');

  return { name, mountpoint, id, count: toCount(Number(starts || NaN)), ...(label ? { label } : {}) };
}

/** A project folder that a restore may replace: never a top-level or system folder. */
function isSafeDirectory(path: string): boolean {
  return (
    isSafeBackupPath(path) &&
    !path.includes('|') &&
    path.split('/').filter(Boolean).length >= 2 &&
    !/^\/(?:usr|bin|sbin|lib|lib64|boot|proc|sys|dev|run|etc)\//.test(`${path}/`) &&
    !/^\/var\/(?:lib|log|cache|run)\/?$/.test(path)
  );
}
