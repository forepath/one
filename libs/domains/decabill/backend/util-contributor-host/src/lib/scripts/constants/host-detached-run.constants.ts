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
