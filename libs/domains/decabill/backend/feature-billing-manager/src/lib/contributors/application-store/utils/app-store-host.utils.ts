import type { HostPreparation } from '@forepath/decabill/shared/util-app-store';
import { buildGvisorInstallScript } from '@forepath/shared/backend/util-container-runtime';

import { shellQuote } from '../../container-manager/utils/container-manager-compose.utils';

/**
 * Host scripts of the Application Store (pure; exported for tests). Everything a template provides reaches the
 * shell single-quoted; host preparations are Decabill's own scripts from a fixed list.
 */

/** Host preparation scripts (idempotent, run as root before the deployment). */
export function hostPreparationScript(preparation: HostPreparation): string {
  switch (preparation) {
    case 'vm-max-map-count':
      return [
        'set -e',
        'current=$(sysctl -n vm.max_map_count 2>/dev/null || echo 0)',
        'if [ "$current" -lt 262144 ]; then sysctl -w vm.max_map_count=262144 >/dev/null; fi',
        "printf 'vm.max_map_count=262144\\n' > /etc/sysctl.d/90-decabill-app-store.conf",
      ].join('\n');
    case 'gvisor':
      return buildGvisorInstallScript();
  }
}

/** Listening TCP / UDP ports of the host (`ss`), one `proto port` per line. */
export const LISTENING_PORTS_SCRIPT = [
  "if command -v ss >/dev/null 2>&1; then ss -Htlnu 2>/dev/null | awk '{print $1, $5}'; fi",
].join('\n');

/** Parses {@link LISTENING_PORTS_SCRIPT}: `tcp:443`, `udp:53`, ... */
export function parseListeningPorts(output: string): Set<string> {
  const ports = new Set<string>();

  for (const line of output.split('\n')) {
    const [proto, local] = line.trim().split(/\s+/);
    const port = local?.split(':').at(-1);

    if ((proto === 'tcp' || proto === 'udp') && port && /^\d{1,5}$/.test(port)) ports.add(`${proto}:${port}`);
  }

  return ports;
}

/** Addresses of the host's interfaces. */
export const HOST_ADDRESSES_SCRIPT = `ip -o addr show 2>/dev/null | awk '{print $4}' | cut -d/ -f1`;

/** Exit 0 when every network exists (missing ones on stdout). */
export function networksExistScript(networks: readonly string[]): string {
  return [
    'missing=0',
    ...networks.map(
      (network) =>
        `if ! docker network inspect ${shellQuote(network)} >/dev/null 2>&1; then echo ${shellQuote(network)}; missing=1; fi`,
    ),
    'exit $missing',
  ].join('\n');
}

/** Docker and the compose plugin are there. */
export const COMPOSE_AVAILABLE_SCRIPT = 'docker info >/dev/null 2>&1 && docker compose version >/dev/null 2>&1';

/** Containers of a compose project (`docker compose ps --format json`, one JSON object per line or one array). */
export function projectStatusScript(project: string): string {
  return `docker compose -p ${shellQuote(project)} ps -a --format json 2>/dev/null || true`;
}

export interface ProjectStatus {
  total: number;
  running: number;
  unhealthy: number;
  starting: number;
}

export function parseProjectStatus(output: string): ProjectStatus {
  const rows: Array<Record<string, unknown>> = [];
  const text = output.trim();

  if (text.startsWith('[')) {
    try {
      rows.push(...(JSON.parse(text) as Array<Record<string, unknown>>));
    } catch {
      // ignore
    }
  } else {
    for (const line of text.split('\n')) {
      try {
        if (line.trim()) rows.push(JSON.parse(line) as Record<string, unknown>);
      } catch {
        // ignore
      }
    }
  }

  const status: ProjectStatus = { total: 0, running: 0, unhealthy: 0, starting: 0 };

  for (const row of rows) {
    // One-off containers (`docker compose run`) are not part of the project's state.
    if (row['Service'] === undefined) continue;

    status.total += 1;

    const state = String(row['State'] ?? '').toLowerCase();
    const health = String(row['Health'] ?? '').toLowerCase();

    if (state === 'running') status.running += 1;

    if (health === 'unhealthy') status.unhealthy += 1;

    if (health === 'starting') status.starting += 1;
  }

  return status;
}

/** One update step: `docker compose exec -T <service> <command...>` in the project. */
export function updateStepScript(
  project: string,
  directory: string,
  service: string,
  command: readonly string[],
): string {
  return [
    'docker compose',
    `-p ${shellQuote(project)}`,
    `--project-directory ${shellQuote(directory)}`,
    `-f ${shellQuote(`${directory}/compose.yaml`)}`,
    'exec -T',
    shellQuote(service),
    ...command.map(shellQuote),
  ].join(' ');
}

/** Removes ANSI escape sequences (`ESC [ ... letter`) and other control characters except tab and newline. */
function stripControl(text: string): string {
  let out = '';

  for (let index = 0; index < text.length; index += 1) {
    const code = text.charCodeAt(index);

    if (code === 27 && text[index + 1] === '[') {
      index += 2;

      while (index < text.length && !/[A-Za-z]/.test(text[index] ?? '')) index += 1;

      continue;
    }

    if (code === 9 || code === 10 || (code >= 32 && code !== 127)) out += text[index];
  }

  return out;
}

/** Short, sanitized tail of host output for operation logs (no control characters). */
export function logTail(text: string | undefined, max = 4000): string {
  return stripControl(text ?? '')
    .split('\n')
    .map((line) => line.trimEnd())
    .filter(Boolean)
    .join('\n')
    .slice(-max);
}
