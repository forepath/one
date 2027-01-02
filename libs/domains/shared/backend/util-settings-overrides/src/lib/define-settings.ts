import { type SettingDefinition, type SettingValueType } from './setting-definition.types';
import { resolveSettingValue } from './settings-overrides.registry';

interface SettingOptionsBase {
  /** Name of the environment variable. */
  env: string;
  /** One sentence for the documentation and, if it has a category, for the settings page. */
  description: string;
  /** With a category, administrators can change the value in the console. Without one, only the environment counts. */
  category?: string;
  title?: string;
  group?: string;
  /** `tenant` needs a category. Default: `global`. */
  scope?: SettingDefinition['scope'];
  restartRequired?: boolean;
  pattern?: string;
  maxLength?: number;
  httpsOnly?: boolean;
  /** An empty value is an answer of its own (for example "none") and not replaced by the default. */
  emptyCounts?: true;
  /** Default as shown to people, if the value itself is not readable. */
  defaultLabel?: string;
}

interface NumberOptions extends SettingOptionsBase {
  type: 'integer' | 'number';
  default?: number;
  /** Smaller values count as not set. */
  min?: number;
  /** Larger values are cut to this. */
  max?: number;
}

interface BooleanOptions extends SettingOptionsBase {
  type: 'boolean';
  /** Only the exact opposite, `true` or `false`, changes the default. */
  default: boolean;
}

interface ListOptions extends SettingOptionsBase {
  type: 'list';
  default?: readonly string[];
}

interface EnumOptions extends SettingOptionsBase {
  type: 'enum';
  options: readonly string[];
  default?: string;
}

interface TextOptions extends SettingOptionsBase {
  type: Exclude<SettingValueType, 'integer' | 'number' | 'boolean' | 'list' | 'enum'>;
  default?: string;
}

interface ParsedOptions extends SettingOptionsBase {
  type: SettingValueType;
  default?: string;
  options?: readonly string[];
  min?: number;
  max?: number;
  /** For values whose reading differs from the rules of their type. Gets the raw value, or the default. */
  parse: (raw: string | undefined) => unknown;
}

export type SettingOptions = ParsedOptions | NumberOptions | BooleanOptions | ListOptions | EnumOptions | TextOptions;

type WithDefault<O, T> = O extends { default: unknown } ? T : T | undefined;

/** Type of the value that a service reads. */
export type SettingValue<O extends SettingOptions> = O extends { parse: (raw: string | undefined) => infer R }
  ? R
  : O extends { type: 'integer' | 'number' }
    ? WithDefault<O, number>
    : O extends { type: 'boolean' }
      ? boolean
      : O extends { type: 'list' }
        ? string[]
        : O extends { type: 'enum'; options: readonly (infer T)[] }
          ? WithDefault<O, T>
          : WithDefault<O, string>;

export type SettingValues<D extends Record<string, SettingOptions>> = { readonly [K in keyof D]: SettingValue<D[K]> };

export interface Settings<D extends Record<string, SettingOptions> = Record<string, SettingOptions>> {
  /** Key of the area or contributor. */
  readonly key: string;
  /** Name for injection: `@Inject(OFFER_SETTINGS.token) private readonly settings: SettingsOf<typeof OFFER_SETTINGS>`. */
  readonly token: symbol;
  /** The current values. Each access reads again, so that overrides and the current tenant count. */
  readonly values: SettingValues<D>;
  /** Entries for the settings page. */
  readonly definitions: readonly SettingDefinition[];
  /** All variables, for the documentation and the example files. */
  readonly variables: readonly SettingVariable[];
  /** Registers the values for injection. */
  readonly provider: { provide: symbol; useValue: SettingValues<D> };
}

export interface SettingVariable {
  env: string;
  type: SettingValueType;
  description: string;
  defaultValue: string | undefined;
}

export type SettingsOf<S> = S extends Settings<infer D> ? SettingValues<D> : never;

function readNumber(raw: string, options: NumberOptions): number | undefined {
  const value = options.type === 'integer' ? Number.parseInt(raw, 10) : Number(raw);

  if (!Number.isFinite(value) || (options.min !== undefined && value < options.min)) {
    return options.default;
  }

  return options.max === undefined ? value : Math.min(value, options.max);
}

function readValue(options: SettingOptions): unknown {
  const text = resolveSettingValue(options.env)?.trim();
  const raw = options.emptyCounts ? text : text || undefined;

  if ('parse' in options) {
    return options.parse(raw ?? options.default);
  }

  switch (options.type) {
    case 'integer':
    case 'number':
      return raw === undefined ? options.default : readNumber(raw, options);
    case 'boolean':
      return raw?.toLowerCase() === String(!options.default) ? !options.default : options.default;
    case 'list':
      return raw === undefined
        ? [...(options.default ?? [])]
        : raw
            .split(',')
            .map((entry) => entry.trim())
            .filter(Boolean);
    case 'enum':
      return raw !== undefined && options.options.includes(raw) ? raw : options.default;
    default:
      return raw ?? options.default;
  }
}

function defaultLabel(options: SettingOptions): string | undefined {
  const { default: value } = options;

  return options.defaultLabel ?? (value === undefined ? undefined : String(value));
}

function toDefinition(options: SettingOptions & { category: string }): SettingDefinition {
  const {
    env,
    type,
    category,
    scope = 'global',
    default: _default,
    defaultLabel: _label,
    emptyCounts: _empty,
    ...others
  } = options;
  const { parse: _parse, ...shown } = others as typeof others & Partial<ParsedOptions>;
  const defaultValue = defaultLabel(options);

  return { ...shown, key: env, category, type, scope, ...(defaultValue === undefined ? {} : { defaultValue }) };
}

/**
 * The settings of one area or contributor, in `constants/<key>.settings.ts`. This is the only place that knows the names
 * of the environment variables.
 */
export function defineSettings<const D extends Record<string, SettingOptions>>(key: string, settings: D): Settings<D> {
  const entries = Object.entries(settings);
  const names = new Set<string>();

  for (const [name, { env, scope, category }] of entries) {
    if (names.has(env)) {
      throw new Error(`The settings of '${key}' contain ${env} twice`);
    }

    if (scope === 'tenant' && !category) {
      throw new Error(`The setting '${name}' of '${key}' needs a category, otherwise no tenant can change it`);
    }

    names.add(env);
  }

  const token = Symbol.for(`forepath.settings:${key}`);
  const values = Object.defineProperties(
    {},
    Object.fromEntries(entries.map(([name, options]) => [name, { enumerable: true, get: () => readValue(options) }])),
  ) as SettingValues<D>;

  return {
    key,
    token,
    values,
    definitions: entries
      .map(([, options]) => options)
      .filter((options): options is SettingOptions & { category: string } => !!options.category)
      .map(toDefinition),
    variables: entries.map(([, options]) => ({
      env: options.env,
      type: options.type,
      description: options.description,
      defaultValue: defaultLabel(options),
    })),
    provider: { provide: token, useValue: values },
  };
}
