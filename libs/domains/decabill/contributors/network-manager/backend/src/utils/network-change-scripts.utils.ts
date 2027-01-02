import type { NetworkChangeFile } from '@decabill/network-manager-api';

import {
  NETWORK_MANAGER_CHANGE_LOCK,
  NETWORK_MANAGER_DECABILL_DIR,
  NETWORK_MANAGER_HOST_DIR,
  NETWORK_MANAGER_PENDING_DIR,
} from '../constants/network-manager.constants';
import {
  NETWORK_CHANGE_APPLIED_MARKER,
  NETWORK_CHANGE_BUSY_MARKER,
  NETWORK_CHANGE_CONFIRMED_MARKER,
  NETWORK_CHANGE_FAILED_MARKER,
  NETWORK_CHANGE_ROLLED_BACK_MARKER,
  NETWORK_RECOVERED_MARKER,
} from '../constants/network-scripts.constants';

import { fileDirectoryCommands, writeFileCommand } from './network-tooling-scripts.utils';

/** Change ids the recover script rolled back. */
export function parseRecoveredChangeIds(stdout: string | undefined): string[] {
  return [...(stdout ?? '').matchAll(new RegExp(`^${NETWORK_RECOVERED_MARKER} ([a-f0-9-]{36})$`, 'gm'))].map(
    (match) => match[1],
  );
}

/** Paths an owning module may write through an owned change (its own configuration, FRR). */
const OWNED_FILE_PATTERN = /^\/etc\/(?:decabill|frr)\/[A-Za-z0-9][A-Za-z0-9_./-]{0,200}$/;

/**
 * Validates a file of an owned change ({@link NetworkChangeFile}): below /etc/decabill or /etc/frr, no `..`, never a
 * Network Manager file (its state, firewall file, pending changes), a 3-4 digit octal mode. Returns an error or null.
 */
export function validateOwnedChangeFile(file: NetworkChangeFile): string | null {
  if (typeof file?.path !== 'string' || !OWNED_FILE_PATTERN.test(file.path) || file.path.split('/').includes('..')) {
    return 'Invalid file path';
  }

  if (file.path === NETWORK_MANAGER_HOST_DIR || file.path.startsWith(`${NETWORK_MANAGER_HOST_DIR}/`)) {
    return 'Network Manager files cannot be written by other modules';
  }

  if (file.mode !== undefined && !/^[0-7]{3,4}$/.test(file.mode)) {
    return 'Invalid file mode';
  }

  if (file.content !== null && typeof file.content !== 'string') {
    return 'Invalid file content';
  }

  return null;
}

/** Change ids are UUIDs: they end up in paths and unit names. */
const CHANGE_ID_PATTERN = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;

export function networkRollbackUnit(changeId: string): string {
  assertChangeId(changeId);

  return `decabill-network-rollback-${changeId}`;
}

/**
 * One change with automatic rollback (commit-confirm):
 * 1. back up the files the change rewrites, write the rollback script (restores them, then runs `rollback`),
 * 2. schedule it with `systemd-run --on-active=<seconds>`,
 * 3. write the new files and run `apply` (a failing apply rolls back at once and prints the failure marker).
 * The backend then confirms through a new connection ({@link buildNetworkConfirmScript}); without the confirmation
 * the host rolls back by itself and leaves `<changeId>.rolledback`. The timer does not survive a reboot: the recover
 * step ({@link NETWORK_RECOVER_UNIT}) rolls back every `.pending` change at boot. A second change while one runs
 * (another API replica) prints {@link NETWORK_CHANGE_BUSY_MARKER} and exits 4 without touching anything.
 */
export function buildNetworkChangeScript(params: {
  changeId: string;
  rollbackSeconds: number;
  files: readonly NetworkChangeFile[];
  apply: string;
  rollback: string;
}): string {
  const unit = networkRollbackUnit(params.changeId);
  const base = `${NETWORK_MANAGER_PENDING_DIR}/${params.changeId}`;
  const seconds = Math.max(30, Math.min(3600, Math.floor(params.rollbackSeconds)));
  const restore = params.files.map(
    (file, index) =>
      `if [ -f ${base}.${index}.bak ]; then cp -p ${base}.${index}.bak ${file.path}; else rm -f ${file.path}; fi`,
  );
  const rollbackScript = [
    'set +e',
    // Runs once: by the timer, at boot (recover step) or right after a failed apply, never after a confirmation.
    `[ -f ${base}.pending ] || exit 0`,
    ...restore,
    params.rollback,
    `rm -f ${base}.pending`,
    `touch ${base}.rolledback`,
  ].join('\n');

  return [
    'set -e',
    // Host-wide: one change at a time, also across API replicas (released when the script ends, whatever happens).
    `exec 8> ${NETWORK_MANAGER_CHANGE_LOCK}`,
    `flock -n 8 || { echo ${NETWORK_CHANGE_BUSY_MARKER}; exit 4; }`,
    `mkdir -p ${NETWORK_MANAGER_PENDING_DIR}`,
    `chmod 700 ${NETWORK_MANAGER_DECABILL_DIR} ${NETWORK_MANAGER_HOST_DIR} ${NETWORK_MANAGER_PENDING_DIR}`,
    `rm -f ${base}.rolledback ${base}.confirmed`,
    ...params.files.map((file, index) => `if [ -f ${file.path} ]; then cp -p ${file.path} ${base}.${index}.bak; fi`),
    writeFileCommand(`${base}.rollback.sh`, `${rollbackScript}\n`),
    `touch ${base}.pending`,
    `systemd-run --quiet --collect --unit=${unit} --on-active=${seconds}s /bin/bash ${base}.rollback.sh`,
    ...fileDirectoryCommands(params.files),
    ...params.files.map((file) =>
      file.content === null ? `rm -f ${file.path}` : writeFileCommand(file.path, file.content, file.mode ?? '600'),
    ),
    writeFileCommand(`${base}.apply.sh`, `${params.apply}\n`),
    // Own process: errexit is ignored inside an `if` condition, a separate `bash -e` stops at the first failure.
    `if ! bash -e ${base}.apply.sh > ${base}.apply.log 2>&1; then`,
    `  systemctl stop ${unit}.timer 2> /dev/null || true`,
    `  bash ${base}.rollback.sh > /dev/null 2>&1 || true`,
    `  tail -c 2000 ${base}.apply.log >&2 || true`,
    `  rm -f ${base}.apply.sh ${base}.apply.log`,
    `  echo ${NETWORK_CHANGE_FAILED_MARKER}`,
    '  exit 3',
    'fi',
    `rm -f ${base}.apply.sh ${base}.apply.log`,
    `echo ${NETWORK_CHANGE_APPLIED_MARKER}`,
  ].join('\n');
}

/**
 * A change without effect on connectivity (rules of a firewall that is off): no rollback timer and no confirmation,
 * but the same host lock. Writes the files, runs `apply` in its own `bash -e` and prints the applied or failed marker
 * ({@link NETWORK_CHANGE_BUSY_MARKER} while another change runs).
 */
export function buildNetworkDirectChangeScript(params: { files: readonly NetworkChangeFile[]; apply: string }): string {
  const script = `${NETWORK_MANAGER_HOST_DIR}/direct.sh`;

  return [
    'set -e',
    `exec 8> ${NETWORK_MANAGER_CHANGE_LOCK}`,
    `flock -n 8 || { echo ${NETWORK_CHANGE_BUSY_MARKER}; exit 4; }`,
    `mkdir -p ${NETWORK_MANAGER_HOST_DIR}`,
    `chmod 700 ${NETWORK_MANAGER_DECABILL_DIR} ${NETWORK_MANAGER_HOST_DIR}`,
    ...fileDirectoryCommands(params.files),
    ...params.files.map((file) =>
      file.content === null ? `rm -f ${file.path}` : writeFileCommand(file.path, file.content, file.mode ?? '600'),
    ),
    writeFileCommand(script, `${params.apply.trim() || ':'}\n`),
    `if ! bash -e ${script} > ${script}.log 2>&1; then`,
    `  tail -c 2000 ${script}.log >&2 || true`,
    `  rm -f ${script} ${script}.log`,
    `  echo ${NETWORK_CHANGE_FAILED_MARKER}`,
    '  exit 3',
    'fi',
    `rm -f ${script} ${script}.log`,
    `echo ${NETWORK_CHANGE_APPLIED_MARKER}`,
  ].join('\n');
}

/**
 * Confirmation of a change (run through a NEW connection, proving the host is still reachable): cancels the rollback
 * timer, waits for a rollback that already started, and prints whether the change stays or was rolled back (no
 * `.pending` marker any more also means rolled back). A confirmed change leaves `<changeId>.confirmed`.
 */
export function buildNetworkConfirmScript(changeId: string): string {
  const unit = networkRollbackUnit(changeId);
  const base = `${NETWORK_MANAGER_PENDING_DIR}/${changeId}`;

  return [
    `systemctl stop ${unit}.timer 2> /dev/null || true`,
    `for i in $(seq 1 60); do systemctl is-active --quiet ${unit}.service 2> /dev/null || break; sleep 1; done`,
    `if [ -f ${base}.rolledback ]; then echo ${NETWORK_CHANGE_ROLLED_BACK_MARKER}; exit 0; fi`,
    `if [ ! -f ${base}.pending ]; then echo ${NETWORK_CHANGE_ROLLED_BACK_MARKER}; exit 0; fi`,
    // `.confirmed` tells a later reconciliation (backend restarted before it recorded the outcome) what happened.
    `rm -f ${base}.pending ${base}.rollback.sh ${base}.*.bak`,
    `touch ${base}.confirmed`,
    `echo ${NETWORK_CHANGE_CONFIRMED_MARKER}`,
  ].join('\n');
}

/** Removes the markers of finished changes (after the backend recorded their outcome). */
export function buildNetworkMarkerCleanupScript(changeIds: readonly string[]): string {
  return changeIds
    .map((changeId) => {
      assertChangeId(changeId);

      return `rm -f ${NETWORK_MANAGER_PENDING_DIR}/${changeId}.*`;
    })
    .join('\n');
}

function assertChangeId(changeId: string): void {
  if (!CHANGE_ID_PATTERN.test(changeId)) {
    throw new Error('Invalid change id');
  }
}

const CHANGE_FAILED_MESSAGE = 'The change could not be applied on the server';
const MAX_HOST_ERROR_LENGTH = 200;

/**
 * Failure text of a change with the reason the server gave (one line, printable characters, bounded; the change row
 * keeps at most 300 characters). Changes that carry secrets never expose their output.
 */
export function changeFailureMessage(stderr: string | undefined, sensitive?: boolean): string {
  if (sensitive) return CHANGE_FAILED_MESSAGE;

  const lines = (stderr ?? '')
    .split(/\r?\n/)
    .map((line) => line.replace(/[^\x20-\x7e]/g, '').trim())
    .filter(Boolean);
  // The first error is the cause; restoring the previous state may print more afterwards.
  const reason = lines.find((line) => /^(?:error|rtnetlink answers)\b/i.test(line)) ?? lines.at(-1);

  return reason ? `${CHANGE_FAILED_MESSAGE}: ${reason.slice(0, MAX_HOST_ERROR_LENGTH)}` : CHANGE_FAILED_MESSAGE;
}
