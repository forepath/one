import type { ContainerProjectOwner } from '@decabill/container-manager-api';
import { shellQuote } from '@forepath/decabill/backend/util-addon-scripts';

import {
  CONTAINER_FOREIGN_EXIT_CODE,
  CONTAINER_OWNED_EXIT_CODE,
  CONTAINER_OWNER_LABEL,
  CONTAINER_OWNER_MODULE_PATTERN,
  CONTAINER_OWNER_REF_LABEL,
  CONTAINER_OWNER_REF_PATTERN,
  CONTAINER_TASK_EXIT_CODE,
} from '../../constants/container-manager.constants';

const OWNERS_FORMAT = `{{.Label "${CONTAINER_OWNER_LABEL}"}}/{{.Label "${CONTAINER_OWNER_REF_LABEL}"}}`;

function listProjectOwners(name: string): string {
  return `docker ps -a --filter ${shellQuote(`label=com.docker.compose.project=${name}`)} --format '${OWNERS_FORMAT}'`;
}

/** Prints the owner of every container of a project (see {@link parseProjectOwners}). */
export function projectOwnersScript(name: string): string {
  return `set -e; __l=$(${listProjectOwners(name)}); printf '%s\n' "$__l" | sort -u`;
}

/** Null: there are no containers, or some belong to nobody. */
export function parseProjectOwners(lines: readonly string[]): ContainerProjectOwner[] | null {
  const owners = [...new Set(lines.filter(Boolean))].map((line) => {
    const [module = '', ref = '', ...rest] = line.split('/');

    return rest.length === 0 && CONTAINER_OWNER_MODULE_PATTERN.test(module) && CONTAINER_OWNER_REF_PATTERN.test(ref)
      ? { module, ref }
      : null;
  });

  return owners.length > 0 && owners.every((owner) => owner !== null) ? (owners as ContainerProjectOwner[]) : null;
}

/**
 * Guard of an add-on (shell): a name alone proves nothing, the customer may have a project of the same one. Passes only
 * when every container of the project carries one of the owners as labels; `exists`: and there is one.
 * Otherwise exits `CONTAINER_FOREIGN_EXIT_CODE`, with `foreign:all` or `foreign:some` on stderr.
 */
export function projectOwnerGuardScript(
  name: string,
  owners: readonly ContainerProjectOwner[],
  exists: boolean,
): string {
  if (
    owners.length === 0 ||
    !owners.every(
      ({ module, ref }) => CONTAINER_OWNER_MODULE_PATTERN.test(module) && CONTAINER_OWNER_REF_PATTERN.test(ref),
    )
  ) {
    throw new Error('Invalid compose project owner');
  }

  const own = owners.map(({ module, ref }) => `-e ${shellQuote(`${module}/${ref}`)}`).join(' ');

  return [
    `__l=$(${listProjectOwners(name)}) || exit 1`,
    `__a=$(printf '%s' "$__l" | grep -c '' || true)`,
    `__m=$(printf '%s' "$__l" | grep -cxF ${own} || true)`,
    `if [ "$__m" -ne "$__a" ]${exists ? ' || [ "$__a" -eq 0 ]' : ''}; then if [ "$__m" -eq 0 ]; then echo 'foreign:all' >&2; else echo 'foreign:some' >&2; fi; exit ${CONTAINER_FOREIGN_EXIT_CODE}; fi`,
  ].join('\n');
}

export function projectTakenText(name: string): string {
  return `A compose project named ${name} already exists on this host`;
}

export function projectPartlyForeignText(name: string): string {
  return `The compose project ${name} has containers that do not belong to it: remove them on the server first`;
}

/**
 * Ownership guard (shell): exits `CONTAINER_OWNED_EXIT_CODE` (owner key on stderr as `owned:<module>`) when the
 * resource carries an ownership label of an add-on. Docker prints `<no value>` for a missing label on some versions;
 * both count as "no owner".
 */
export function ownedGuardScript(
  resource: { kind: 'container' | 'volume' | 'network'; id: string } | { kind: 'compose'; name: string },
): string {
  const label = CONTAINER_OWNER_LABEL;
  let read: string;

  switch (resource.kind) {
    case 'container':
      read = `docker inspect -f '{{index .Config.Labels "${label}"}}' ${shellQuote(resource.id)} 2>/dev/null || true`;
      break;
    case 'volume':
      read = `docker volume inspect -f '{{index .Labels "${label}"}}' ${shellQuote(resource.id)} 2>/dev/null || true`;
      break;
    case 'network':
      read = `docker network inspect -f '{{index .Labels "${label}"}}' ${shellQuote(resource.id)} 2>/dev/null || true`;
      break;
    case 'compose':
      read =
        `docker ps -a --filter ${shellQuote(`label=com.docker.compose.project=${resource.name}`)} ` +
        `--format '{{.Label "${label}"}}' 2>/dev/null | grep -v -e '^$' -e '^<no value>$' | head -n 1 || true`;
      break;
  }

  return [
    `__o=$(${read})`,
    `case "$__o" in ''|'<no value>') ;; *) printf 'owned:%s\\n' "$__o" >&2; exit ${CONTAINER_OWNED_EXIT_CODE};; esac`,
  ].join('\n');
}

/** Refuses changes to a container a swarm service runs (exit code `CONTAINER_TASK_EXIT_CODE`): Docker replaces it anyway. */
export function swarmTaskGuardScript(containerId: string): string {
  return (
    `case "$(docker inspect -f '{{index .Config.Labels "com.docker.swarm.service.name"}}' ${shellQuote(containerId)} 2>/dev/null || true)" in ` +
    `''|'<no value>') ;; *) exit ${CONTAINER_TASK_EXIT_CODE};; esac`
  );
}

/** Owner module from the stderr of a refused guard (null when the refusal is not an ownership one). */
export function parseOwnedRefusal(stderr: string | undefined): string | null {
  const match = /owned:([a-z][a-z0-9-]{0,63})/.exec(stderr ?? '');

  return match?.[1] ?? null;
}
