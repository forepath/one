import { APP_STORE_LIMITS } from './constants';
import type { PortMode } from './constants';
import { envValueProblem } from './env-file';
import { ExpressionError, resolveExpressions } from './expressions';
import type { EnvEntry, TemplateManifest } from './manifest';

/** Facts an installation's values are derived from. */
/** How a port of an installation is published. */
export interface PortBinding {
  mode: PortMode;
  hostPort: number | null;
  address: string;
  /** Missing on installations from before UDP openings and ranges. */
  protocol?: 'tcp' | 'udp';
  /** Consecutive ports from `hostPort` on (default 1). */
  count?: number;
}

/** `5060` or `10000-10099`. */
export function portRange(first: number, count = 1): string {
  return count > 1 ? `${first}-${first + count - 1}` : String(first);
}

/** Whether two published ports meet on the server (TCP and UDP and different single addresses are separate). */
export function portsOverlap(a: PortBinding, b: PortBinding): boolean {
  if (a.mode === 'private' || b.mode === 'private' || a.hostPort === null || b.hostPort === null) return false;

  if (a.protocol && b.protocol && a.protocol !== b.protocol) return false;

  if (a.mode !== 'public' && b.mode !== 'public' && boundAddress(a) !== boundAddress(b)) return false;

  return a.hostPort < b.hostPort + (b.count ?? 1) && b.hostPort < a.hostPort + (a.count ?? 1);
}

function boundAddress(binding: PortBinding): string {
  return binding.mode === 'localhost' ? '127.0.0.1' : binding.address.toLowerCase();
}

export interface ValueContext {
  install: { id: string; name: string; project: string };
  service: { fqdn: string; hostname: string; ipv4: string; ipv6: string };
  /** Enabled HTTP endpoints with their hostname. */
  http: Record<string, { fqdn: string }>;
  ports: Record<string, PortBinding>;
  /** Dependencies: bundled, or the outputs of the installation that satisfies them. */
  dependencies: Record<string, { mode: 'bundled' | 'app'; outputs?: Record<string, string> }>;
  platform: { acmeEmail: string };
}

export type RandomStringSource = (length: number, charset: NonNullable<EnvEntry['generate']>['charset']) => string;

export interface ResolveValuesInput {
  manifest: TemplateManifest;
  context: ValueContext;
  /** Values the customer entered (store and advanced fields). */
  userValues: Record<string, string>;
  /** Values of the previous render (kept for generated and unchanged fields). */
  previous?: Record<string, string>;
  /** Generated keys to create anew. */
  regenerate?: ReadonlySet<string>;
  random: RandomStringSource;
  /**
   * Tests a value against a template `pattern` (anchored). Template patterns are untrusted: servers pass a matcher
   * with a time limit (catastrophic backtracking); without one the pattern runs as a plain RegExp.
   */
  matchPattern?: PatternMatcher;
}

/** Tests `value` against the anchored template `pattern`; false when it does not match (or cannot be evaluated). */
export type PatternMatcher = (pattern: string, value: string) => boolean;

const plainPatternMatcher: PatternMatcher = (pattern, value) => new RegExp(pattern).test(value);

export interface ValueIssue {
  key: string;
  message: string;
}

export interface ResolvedValues {
  /** Every env key of the template in manifest order (inactive conditional entries are empty). */
  values: Array<[string, string]>;
  /** Keys whose value was generated in this render. */
  generated: string[];
  /** Keys that were provided by the customer (kept as customer input on the installation). */
  userKeys: string[];
  issues: ValueIssue[];
}

/** Editability of an entry (generated and computed entries default to advanced / never). */
export function entryEditability(entry: EnvEntry): 'always' | 'advanced' | 'never' {
  if (entry.value !== undefined) return 'never';

  return entry.editable ?? (entry.generate ? 'advanced' : 'always');
}

const EMAIL_PATTERN = /^[^\s@'"<>]{1,64}@[A-Za-z0-9.-]{1,253}\.[A-Za-z]{2,63}$/;
const URL_PATTERN = /^https?:\/\/[^\s'"<>]{1,2000}$/;
const HOSTNAME_PATTERN =
  /^(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)*[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i;

/** Problem of a value for an entry (null when valid). */
export function validateEntryValue(
  entry: EnvEntry,
  value: string,
  matchPattern: PatternMatcher = plainPatternMatcher,
): string | null {
  const envProblem = envValueProblem(value);

  if (envProblem) return envProblem;

  if (value.length > APP_STORE_LIMITS.envValueChars)
    return `is longer than ${APP_STORE_LIMITS.envValueChars} characters`;

  if (value === '') return null;

  switch (entry.type) {
    case 'integer': {
      if (!/^-?\d{1,15}$/.test(value)) return 'must be a whole number';

      const number = Number(value);

      if (entry.min !== undefined && number < entry.min) return `must be at least ${entry.min}`;

      if (entry.max !== undefined && number > entry.max) return `must be at most ${entry.max}`;

      break;
    }

    case 'boolean':
      if (value !== 'true' && value !== 'false') return 'must be true or false';

      break;
    case 'enum':
      if (!entry.options?.some((option) => option.value === value)) return 'is not one of the options';

      break;
    case 'email':
      if (!EMAIL_PATTERN.test(value)) return 'must be an email address';

      break;
    case 'url':
      if (!URL_PATTERN.test(value)) return 'must be an http(s) URL';

      break;
    case 'hostname':
      if (!HOSTNAME_PATTERN.test(value)) return 'must be a hostname';

      break;
  }

  if (entry.minLength !== undefined && value.length < entry.minLength) {
    return `must have at least ${entry.minLength} characters`;
  }

  if (entry.maxLength !== undefined && value.length > entry.maxLength) {
    return `must have at most ${entry.maxLength} characters`;
  }

  if (entry.pattern !== undefined && !matchPattern(`^(?:${entry.pattern})$`, value)) {
    return 'does not have the expected format';
  }

  return null;
}

/** Lookup of every non-`env` reference (shared with outputs and dependency values). */
export function contextLookup(
  context: ValueContext,
  manifest: TemplateManifest,
  env: (key: string) => string | undefined,
): (reference: string) => string | undefined {
  const lookup = (reference: string): string | undefined => {
    const [namespace, first = '', second = ''] = reference.split('.');

    switch (namespace) {
      case 'env':
        return env(first);
      case 'install':
        return (context.install as Record<string, string>)[first];
      case 'service':
        return (context.service as Record<string, string>)[first];

      case 'http': {
        const endpoint = context.http[first];

        if (!endpoint) return '';

        return second === 'url' ? `https://${endpoint.fqdn}` : endpoint.fqdn;
      }

      case 'port': {
        const port = context.ports[first];

        if (!port) return undefined;

        if (second === 'hostPort') return port.hostPort === null ? '' : String(port.hostPort);

        if (second === 'address') return port.address;

        return port.mode;
      }

      case 'host':
        return `${context.install.project}-${first}`;

      case 'dep': {
        const dependency = manifest.dependencies.find((entry) => entry.name === first);
        const state = context.dependencies[first];
        const provided = dependency?.provides[second];

        if (!dependency || !state || !provided) return undefined;

        const expression = state.mode === 'app' ? provided.app : provided.bundled;

        if (expression === undefined) return '';

        const outputs = state.outputs ?? {};

        return resolveExpressions(expression, (inner) =>
          inner.startsWith('app.outputs.') ? (outputs[inner.slice('app.outputs.'.length)] ?? '') : lookup(inner),
        );
      }

      case 'platform':
        return first === 'acmeEmail' ? context.platform.acmeEmail : undefined;
      default:
        return undefined;
    }
  };

  return lookup;
}

/**
 * Resolves every env entry: computed `value` → customer input (editable entries) → previous render → `default` →
 * `generate` → empty. Conditional entries (`when`) that are off are empty. Expressions may reference other entries;
 * cycles are reported, never followed.
 */
export function resolveValues(input: ResolveValuesInput): ResolvedValues {
  const { manifest, context, userValues } = input;
  const previous = input.previous ?? {};
  const entries = new Map(manifest.env.map((entry) => [entry.key, entry]));
  const resolved = new Map<string, string>();
  const resolving = new Set<string>();
  const generated: string[] = [];
  const userKeys: string[] = [];
  const issues: ValueIssue[] = [];
  const reported = new Set<string>();
  const report = (key: string, message: string) => {
    if (!reported.has(`${key}:${message}`)) {
      reported.add(`${key}:${message}`);
      issues.push({ key, message });
    }
  };

  for (const key of Object.keys(userValues)) {
    const entry = entries.get(key);

    if (!entry) report(key, 'is not a setting of this application');
    else if (entryEditability(entry) === 'never') report(key, 'cannot be changed');
  }

  let lookup: (reference: string) => string | undefined = () => undefined;
  const expand = (key: string, expression: string): string => {
    try {
      return resolveExpressions(expression, lookup);
    } catch (error) {
      if (error instanceof ExpressionError) {
        report(key, `refers to ${error.message}`);

        return '';
      }

      throw error;
    }
  };
  const isActive = (entry: EnvEntry): boolean =>
    !entry.when || (entries.has(entry.when.key) && resolve(entry.when.key) === entry.when.equals);
  const resolve = (key: string): string | undefined => {
    if (resolved.has(key)) return resolved.get(key);

    const entry = entries.get(key);

    if (!entry) return undefined;

    if (resolving.has(key)) {
      report(key, 'refers to itself');

      return '';
    }

    resolving.add(key);

    let value = '';

    if (!isActive(entry)) {
      value = '';
    } else if (entry.value !== undefined) {
      value = expand(key, entry.value);
    } else if (entryEditability(entry) !== 'never' && userValues[key] !== undefined) {
      value = userValues[key] ?? '';
      userKeys.push(key);
    } else if (previous[key] !== undefined && !(entry.generate && input.regenerate?.has(key))) {
      value = previous[key] ?? '';
    } else if (entry.default !== undefined) {
      value = expand(key, entry.default);
    } else if (entry.generate) {
      value = input.random(entry.generate.length, entry.generate.charset);
      generated.push(key);
    }

    if (isActive(entry)) {
      if (entry.required && value === '') report(key, 'is required');

      const problem = validateEntryValue(entry, value, input.matchPattern);

      if (problem) report(key, problem);
    }

    resolving.delete(key);
    resolved.set(key, value);

    return value;
  };

  lookup = contextLookup(context, manifest, resolve);

  for (const entry of manifest.env) resolve(entry.key);

  return {
    values: manifest.env.map((entry) => [entry.key, resolved.get(entry.key) ?? ''] as [string, string]),
    generated,
    userKeys,
    issues,
  };
}

/** Resolves the outputs of an installation from its values and context. */
export function resolveOutputs(
  manifest: TemplateManifest,
  context: ValueContext,
  values: ReadonlyArray<readonly [string, string]>,
): Array<{ key: string; value: string; secret: boolean }> {
  const env = new Map(values);
  const lookup = contextLookup(context, manifest, (key) => env.get(key));

  return manifest.outputs.map((output) => {
    let value = '';

    try {
      value = resolveExpressions(output.value, lookup);
    } catch {
      value = '';
    }

    return { key: output.key, value, secret: output.secret };
  });
}
