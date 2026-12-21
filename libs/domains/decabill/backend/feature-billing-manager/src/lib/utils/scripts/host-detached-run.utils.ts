import { shellSingleQuote } from './env.utils';

/**
 * Detached runs of add-on work on a host (antivirus scans, package upgrades): the script runs as its own transient
 * systemd unit (`decabill-<module>-<runId>`), so it survives a dropped SSH session, an agent reconnect or a slow
 * transport timeout. Output goes to `/var/lib/decabill/<module>/runs/<runId>.log`, the exit code to `<runId>.exit`
 * (written atomically when the script ends). Callers poll {@link buildDetachedRunStatusScript} and parse the result
 * with {@link parseDetachedRunStatus}. Module and run ids are validated: they end up in paths and unit names.
 */

/** Module segment of run directories and unit names. */
export const DETACHED_RUN_MODULE_PATTERN = /^[a-z][a-z-]{1,31}$/;

/** Run ids are UUIDs (lower-case hex with dashes). */
export const DETACHED_RUN_ID_PATTERN = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;

/** Default log tail returned per run by the status script (bytes). */
export const DETACHED_RUN_DEFAULT_LOG_TAIL_BYTES = 16 * 1024;

/** Upper bound of the log tail (bytes). */
export const DETACHED_RUN_MAX_LOG_TAIL_BYTES = 256 * 1024;

/** Printed by the start script once the unit was started. */
export const DETACHED_RUN_STARTED_MARKER = 'DECABILL_RUN_STARTED';

export type DetachedRunState = 'running' | 'exited' | 'lost' | 'unknown';

export interface DetachedRunStatus {
  runId: string;
  /** `running`: unit active; `exited`: finished with `exitCode`; `lost`: neither (reboot, killed); `unknown`: no data. */
  state: DetachedRunState;
  exitCode: number | null;
  /** Last bytes of the run log (UTF-8, may start mid-line). */
  logTail: string;
}

export function detachedRunDirectory(module: string): string {
  assertDetachedRunModule(module);

  return `/var/lib/decabill/${module}/runs`;
}

export function detachedRunUnitName(module: string, runId: string): string {
  assertDetachedRunModule(module);
  assertDetachedRunId(runId);

  return `decabill-${module}-${runId}`;
}

/**
 * Starts `script` (a bash script without shebang, built by the backend; never raw user input) as a transient unit and
 * prints {@link DETACHED_RUN_STARTED_MARKER}. The script is shipped base64-encoded and stored root-only.
 */
export function buildDetachedRunStartScript(params: { module: string; runId: string; script: string }): string {
  const dir = detachedRunDirectory(params.module);
  const unit = detachedRunUnitName(params.module, params.runId);
  const base = `${dir}/${params.runId}`;
  const payload = Buffer.from(`set -o pipefail\n${params.script}\n`, 'utf-8').toString('base64');
  const runner = 'bash "$0" > "$1.log" 2>&1; echo $? > "$1.exit.tmp"; mv -f "$1.exit.tmp" "$1.exit"';

  return [
    'set -e',
    `mkdir -p ${dir}`,
    `chmod 700 /var/lib/decabill /var/lib/decabill/${params.module} ${dir}`,
    `printf '%s' ${shellSingleQuote(payload)} | base64 -d > ${base}.sh`,
    `chmod 600 ${base}.sh`,
    `rm -f ${base}.exit ${base}.exit.tmp ${base}.log`,
    `systemd-run --quiet --collect --unit=${unit} --property=KillMode=mixed /bin/bash -c ${shellSingleQuote(runner)} ${base}.sh ${base}`,
    `echo ${DETACHED_RUN_STARTED_MARKER}`,
  ].join('\n');
}

/**
 * Prints one `@@run <id> <state> <exitCode|->` line per run, followed by one line with the base64 log tail.
 */
export function buildDetachedRunStatusScript(params: {
  module: string;
  runIds: readonly string[];
  logTailBytes?: number;
}): string {
  const dir = detachedRunDirectory(params.module);
  const tail = clampLogTail(params.logTailBytes);
  const lines: string[] = [];

  for (const runId of params.runIds) {
    const unit = detachedRunUnitName(params.module, runId);
    const base = `${dir}/${runId}`;

    lines.push(
      `if [ -f ${base}.exit ]; then S=exited; C="$(tr -dc 0-9 < ${base}.exit)"; ` +
        `elif systemctl is-active --quiet ${unit}; then S=running; C=-; ` +
        `elif [ -f ${base}.sh ]; then S=lost; C=-; else S=unknown; C=-; fi`,
      `echo "@@run ${runId} $S \${C:--}"`,
      `if [ -f ${base}.log ]; then tail -c ${tail} ${base}.log | base64 -w0; fi; echo`,
    );
  }

  return lines.join('\n');
}

/**
 * Stops a running unit. `KillMode=mixed` terminates the runner too, so no exit file is written and the status script
 * then reports the run as `lost`: callers record the outcome themselves (e.g. canceled).
 */
export function buildDetachedRunStopScript(params: { module: string; runId: string }): string {
  return `systemctl stop ${detachedRunUnitName(params.module, params.runId)} 2> /dev/null || true`;
}

/** Deletes the files of runs older than `days` (cleanup next to the retention of the run rows). */
export function buildDetachedRunCleanupScript(params: { module: string; days: number }): string {
  const days = Math.max(1, Math.min(3650, Math.floor(params.days)));

  return `[ -d ${detachedRunDirectory(params.module)} ] && find ${detachedRunDirectory(params.module)} -maxdepth 1 -type f -mtime +${days} -delete || true`;
}

export function parseDetachedRunStatus(stdout: string | undefined): DetachedRunStatus[] {
  const lines = (stdout ?? '').split('\n');
  const result: DetachedRunStatus[] = [];

  for (let index = 0; index < lines.length; index++) {
    const match = /^@@run ([a-f0-9-]{36}) (running|exited|lost|unknown) (\d+|-)$/.exec(lines[index].trim());

    if (!match || !DETACHED_RUN_ID_PATTERN.test(match[1])) {
      continue;
    }

    const encoded = (lines[index + 1] ?? '').trim();
    let logTail = '';

    if (encoded && !encoded.startsWith('@@run ')) {
      logTail = Buffer.from(encoded, 'base64').toString('utf-8');
      index++;
    }

    result.push({
      runId: match[1],
      state: match[2] as DetachedRunState,
      exitCode: match[3] === '-' ? null : Number.parseInt(match[3], 10),
      logTail,
    });
  }

  return result;
}

export function isDetachedRunStarted(stdout: string | undefined): boolean {
  return (stdout ?? '').includes(DETACHED_RUN_STARTED_MARKER);
}

function clampLogTail(bytes: number | undefined): number {
  if (bytes === undefined || !Number.isFinite(bytes)) return DETACHED_RUN_DEFAULT_LOG_TAIL_BYTES;

  return Math.max(1024, Math.min(DETACHED_RUN_MAX_LOG_TAIL_BYTES, Math.floor(bytes)));
}

function assertDetachedRunModule(module: string): void {
  if (!DETACHED_RUN_MODULE_PATTERN.test(module)) {
    throw new Error(`Invalid detached run module: ${module}`);
  }
}

function assertDetachedRunId(runId: string): void {
  if (!DETACHED_RUN_ID_PATTERN.test(runId)) {
    throw new Error('Invalid detached run id');
  }
}
