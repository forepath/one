import { APP_STORE_LIMITS } from './constants';
import { parseYamlDocument } from './manifest';

/**
 * Resource limits of an app's services. Templates suggest them as `deploy.resources.limits` of their compose file (the
 * standard place: Decabill versions without this feature apply them as fixed limits). An installation stores only what
 * the customer changed; everything else follows the suggestions of the installed version.
 */

/** Limits of one container; null: no limit. */
export interface AppServiceLimits {
  cpus: number | null;
  memoryBytes: number | null;
  pids: number | null;
}

export interface AppServiceSuggestion extends AppServiceLimits {
  service: string;
}

/** Deviations from the suggestions per service. Missing altogether: installed before limits existed, has none. */
export type AppLimitOverrides = Record<string, AppServiceLimits>;

export const NO_LIMITS: Readonly<AppServiceLimits> = { cpus: null, memoryBytes: null, pids: null };
export const APP_LIMIT_BOUNDS = {
  minCpus: 0.01,
  maxCpus: 1024,
  minMemoryBytes: 6 * 1024 * 1024,
  maxMemoryBytes: 1024 ** 5,
  maxPids: 4_194_304,
} as const;

const MIB = 1024 * 1024;

type Mapping = Record<string, unknown>;

function mapping(value: unknown): Mapping {
  return value && typeof value === 'object' && !Array.isArray(value) ? (value as Mapping) : {};
}

/** Compose sizes (`512M`, `1.5gb`, plain bytes): binary units, as Docker reads them. Null when unreadable. */
export function parseComposeSize(value: unknown): number | null {
  if (typeof value === 'number') return Number.isFinite(value) && value > 0 ? value : null;

  const match = /^(\d+(?:\.\d+)?)\s*([bkmgt])?(?:i?b)?$/i.exec(typeof value === 'string' ? value.trim() : '');

  if (!match) return null;

  const power = ['b', 'k', 'm', 'g', 't'].indexOf((match[2] ?? 'b').toLowerCase());

  return Math.round(Number.parseFloat(match[1] as string) * 1024 ** power) || null;
}

/** Bytes as compose size: whole GiB as `2G`, everything else as `512M`. */
export function formatComposeSize(bytes: number): string {
  const mib = Math.max(1, Math.round(bytes / MIB));

  return mib % 1024 === 0 ? `${mib / 1024}G` : `${mib}M`;
}

function positive(value: unknown): number | null {
  const parsed = typeof value === 'number' ? value : typeof value === 'string' && value.trim() ? Number(value) : NaN;

  return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
}

/** Problem of limits (from a form or a template); null: fine. */
export function limitsProblem(limits: AppServiceLimits): string | null {
  const { cpus, memoryBytes, pids } = limits;

  if (cpus !== null && !(cpus >= APP_LIMIT_BOUNDS.minCpus && cpus <= APP_LIMIT_BOUNDS.maxCpus)) {
    return `the CPU limit must be between ${APP_LIMIT_BOUNDS.minCpus} and ${APP_LIMIT_BOUNDS.maxCpus}`;
  }

  if (
    memoryBytes !== null &&
    !(
      Number.isInteger(memoryBytes) &&
      memoryBytes >= APP_LIMIT_BOUNDS.minMemoryBytes &&
      memoryBytes <= APP_LIMIT_BOUNDS.maxMemoryBytes
    )
  ) {
    return 'the memory limit must be at least 6 MiB';
  }

  if (pids !== null && !(Number.isInteger(pids) && pids >= 1 && pids <= APP_LIMIT_BOUNDS.maxPids)) {
    return `the process limit must be between 1 and ${APP_LIMIT_BOUNDS.maxPids}`;
  }

  return null;
}

function limitsOf(service: unknown): { limits: AppServiceLimits; raw: Mapping } {
  const raw = mapping(mapping(mapping(mapping(service)['deploy'])['resources'])['limits']);

  return {
    raw,
    limits: { cpus: positive(raw['cpus']), memoryBytes: parseComposeSize(raw['memory']), pids: positive(raw['pids']) },
  };
}

/** Suggested limits of every service of a template (none for services without). */
export function suggestedLimits(composeYaml: string): AppServiceSuggestion[] {
  const compose = mapping(parseYamlDocument(composeYaml, 'compose.yaml', APP_STORE_LIMITS.composeBytes));

  return Object.entries(mapping(compose['services'])).map(([service, definition]) => ({
    service,
    ...limitsOf(definition).limits,
  }));
}

/** Lint: suggestions that cannot be read or that Docker would refuse. */
export function suggestionProblems(definition: unknown): string[] {
  const { limits, raw } = limitsOf(definition);
  const unreadable = (
    [
      ['cpus', limits.cpus],
      ['memory', limits.memoryBytes],
      ['pids', limits.pids],
    ] as const
  ).flatMap(([key, value]) =>
    raw[key] !== undefined && value === null ? [`deploy.resources.limits.${key} is not a limit`] : [],
  );
  const problem = limitsProblem(limits);

  return problem ? [...unreadable, problem] : unreadable;
}

export function sameLimits(a: AppServiceLimits, b: AppServiceLimits): boolean {
  return a.cpus === b.cpus && a.memoryBytes === b.memoryBytes && a.pids === b.pids;
}

/** What to store for the limits of a form: only services that differ from the suggestions. */
export function limitOverrides(
  suggestions: readonly AppServiceSuggestion[],
  chosen: Readonly<Record<string, AppServiceLimits>>,
): AppLimitOverrides {
  return Object.fromEntries(
    suggestions.flatMap((suggestion) => {
      const limits = Object.hasOwn(chosen, suggestion.service) ? chosen[suggestion.service] : undefined;

      return limits && !sameLimits(limits, suggestion)
        ? [[suggestion.service, { cpus: limits.cpus, memoryBytes: limits.memoryBytes, pids: limits.pids }]]
        : [];
    }),
  );
}

/** Limits an installation runs with. */
export function effectiveLimits(
  suggestions: readonly AppServiceSuggestion[],
  overrides: AppLimitOverrides | undefined,
): AppServiceSuggestion[] {
  return suggestions.map((suggestion) => ({
    service: suggestion.service,
    ...(overrides ? (overrides[suggestion.service] ?? limitsFrom(suggestion)) : NO_LIMITS),
  }));
}

function limitsFrom({ cpus, memoryBytes, pids }: AppServiceLimits): AppServiceLimits {
  return { cpus, memoryBytes, pids };
}

/** Sets (or removes) `deploy.resources.limits` of a service of a parsed compose document. */
export function applyLimits(service: Mapping, limits: AppServiceLimits): void {
  const deploy = { ...mapping(service['deploy']) };
  const resources = { ...mapping(deploy['resources']) };
  const wanted = {
    ...(limits.cpus === null ? {} : { cpus: String(limits.cpus) }),
    ...(limits.memoryBytes === null ? {} : { memory: formatComposeSize(limits.memoryBytes) }),
    ...(limits.pids === null ? {} : { pids: limits.pids }),
  };

  if (Object.keys(wanted).length > 0) resources['limits'] = wanted;
  else delete resources['limits'];

  if (Object.keys(resources).length > 0) deploy['resources'] = resources;
  else delete deploy['resources'];

  if (Object.keys(deploy).length > 0) service['deploy'] = deploy;
  else delete service['deploy'];
}
