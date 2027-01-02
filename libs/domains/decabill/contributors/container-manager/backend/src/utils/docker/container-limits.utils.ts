import { BadRequestException } from '@nestjs/common';

import { CONTAINER_COMPOSE_EXIT_CODE } from '../../constants/container-manager.constants';
import type { ContainerLimitsDto } from '../../dto/container-swarm.dto';
import type { ComposeLimitsInput, ContainerLimits } from '../../types/compose-files.types';
import type { HostResourcesInput } from '../../types/docker-resources.types';
import { validateLimits } from '../compose/compose-limits.utils';

const MAX_SERVICES = 200;

function numberOrNull(value: unknown): number | null {
  if (value === null || value === undefined) return null;

  return typeof value === 'number' ? value : NaN;
}

/** Limits of one container as the API got them; throws a client error for values Docker cannot use. */
export function checkedContainerLimits(input: ContainerLimitsDto, service?: string): ContainerLimits {
  const limits = {
    cpus: numberOrNull(input?.cpus),
    memoryBytes: numberOrNull(input?.memoryBytes),
    pids: numberOrNull(input?.pids),
  };
  const problem = validateLimits(limits);

  if (problem) throw new BadRequestException(service ? `${service}: ${problem}` : problem);

  return limits;
}

/** Limits per compose service (a free-form map: not covered by the DTO validation). */
export function checkedLimits(services: Record<string, ContainerLimitsDto>): ComposeLimitsInput {
  const entries = Object.entries(services ?? {});

  if (entries.length === 0) throw new BadRequestException('No limits given');

  if (entries.length > MAX_SERVICES) throw new BadRequestException('Too many services');

  return Object.fromEntries(entries.map(([name, limits]) => [name, checkedContainerLimits(limits, name.slice(0, 64))]));
}

/**
 * Changes the limits of a running container. Docker cannot take a limit away again: "no limit" becomes everything the
 * server has. Containers of a compose project keep their limits in the compose file instead.
 */
export function containerLimitsScript(containerId: string, limits: ContainerLimits): string {
  const cpus = limits.cpus === null ? '"$C"' : String(limits.cpus);
  const memory = limits.memoryBytes === null ? '"$M"' : String(limits.memoryBytes);
  // As much swap as memory, which is Docker's default for a container with a memory limit.
  const swap = limits.memoryBytes === null ? '"$((M * 2))"' : String(limits.memoryBytes * 2);

  return [
    'set -e',
    `case "$(docker inspect -f '{{index .Config.Labels "com.docker.compose.project"}}' ${containerId} 2>/dev/null || true)" in ''|'<no value>') ;; *) exit ${CONTAINER_COMPOSE_EXIT_CODE};; esac`,
    `C=$(docker info --format '{{.NCPU}}')`,
    `M=$(docker info --format '{{.MemTotal}}')`,
    `docker update --cpus ${cpus} --memory ${memory} --memory-swap ${swap} --pids-limit ${limits.pids ?? -1} ${containerId} >/dev/null`,
  ].join('\n');
}

/** Limits from `docker inspect`; a limit of at least the whole server is none (see `containerLimitsScript`). */
export function limitsFromHostConfig(hostConfig: Record<string, unknown>, host: HostResourcesInput): ContainerLimits {
  const value = (key: string): number => (typeof hostConfig[key] === 'number' ? (hostConfig[key] as number) : 0);
  const quota = value('CpuQuota') > 0 ? value('CpuQuota') / (value('CpuPeriod') || 100_000) : 0;
  const cpus = value('NanoCpus') > 0 ? value('NanoCpus') / 1e9 : quota;
  const memoryBytes = value('Memory');
  const pids = value('PidsLimit');

  return {
    cpus: cpus > 0 && !(host.cpus > 0 && cpus >= host.cpus) ? Math.round(cpus * 1000) / 1000 : null,
    memoryBytes: memoryBytes > 0 && !(host.memoryBytes > 0 && memoryBytes >= host.memoryBytes) ? memoryBytes : null,
    pids: pids > 0 ? pids : null,
  };
}
