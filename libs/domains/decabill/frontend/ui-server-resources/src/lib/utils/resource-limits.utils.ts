import { NO_RESOURCE_LIMITS } from '../constants/resource-limits.constants';
import type { ResourceLimits, ResourceLimitsRow } from '../types/resource-limits.types';

const MIB = 1024 ** 2;
const MIN_MEMORY_MIB = 6;
const MAX_CPUS = 1024;
const MAX_PIDS = 4_194_304;
const text = (value: number | null): string => (value === null ? '' : String(value));
const memoryText = (bytes: number | null): string =>
  bytes === null ? '' : String(Math.round((bytes / MIB) * 100) / 100);

export function toLimitsRow(
  name: string,
  limits: ResourceLimits,
  extra: Partial<ResourceLimitsRow> = {},
): ResourceLimitsRow {
  return {
    name,
    cpus: text(limits.cpus),
    memory: memoryText(limits.memoryBytes),
    pids: text(limits.pids),
    ...extra,
  };
}

function parsed(value: string | number | null | undefined): number | null {
  const trimmed = String(value ?? '')
    .trim()
    .replace(',', '.');

  return trimmed === '' ? null : Number(trimmed);
}

/** Fields that Docker would refuse. */
export function limitsProblems(row: ResourceLimitsRow): Array<'cpus' | 'memory' | 'pids'> {
  const cpus = parsed(row.cpus);
  const memory = parsed(row.memory);
  const pids = parsed(row.pids);

  return [
    ...(cpus === null || (cpus >= 0.01 && cpus <= MAX_CPUS) ? [] : (['cpus'] as const)),
    ...(memory === null || memory >= MIN_MEMORY_MIB ? [] : (['memory'] as const)),
    ...(pids === null || (Number.isInteger(pids) && pids >= 1 && pids <= MAX_PIDS) ? [] : (['pids'] as const)),
  ];
}

/** `original` keeps memory limits that are no whole MiB as long as they were not edited. */
export function fromLimitsRow(row: ResourceLimitsRow, original: ResourceLimits = NO_RESOURCE_LIMITS): ResourceLimits {
  const memory = parsed(row.memory);

  return {
    cpus: parsed(row.cpus),
    memoryBytes:
      memory === null
        ? null
        : memoryText(original.memoryBytes) === String(memory)
          ? original.memoryBytes
          : Math.round(memory * MIB),
    pids: parsed(row.pids),
  };
}

export function sameLimits(a: ResourceLimits, b: ResourceLimits): boolean {
  return a.cpus === b.cpus && a.memoryBytes === b.memoryBytes && a.pids === b.pids;
}

/** Sum of the memory limits of all rows (`replicas` containers each). */
export function memoryLimitSum(limits: ReadonlyArray<ResourceLimits & { replicas?: number }>): number {
  return limits.reduce((sum, entry) => sum + (entry.memoryBytes ?? 0) * (entry.replicas ?? 1), 0);
}

export function formatGigabytes(bytes: number, locale: string): string {
  return `${new Intl.NumberFormat(locale, { maximumFractionDigits: 1 }).format(bytes / 1024 ** 3)} GB`;
}
