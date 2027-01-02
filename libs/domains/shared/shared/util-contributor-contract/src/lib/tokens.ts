import { assertRegistrationKey, type RegistrationKind } from './registration-key';

/**
 * Public interface of an area or contributor. The value is the name for injection, a plain text: two copies of this
 * library, one in the application and one in a package, still mean the same interface.
 */
export type ApiToken<T> = string & { readonly __api?: T };

/** Name for injection of something an area keeps to itself. */
export type AreaToken<T> = string & { readonly __value?: T };

/** Name of something that one contributor offers to others in the console: a service, or a dialog with its context. */
export type ConsoleOffer<T> = string & { readonly __offer?: T };

export interface ApiReference {
  kind: RegistrationKind;
  key: string;
  version: number;
  /** Set when an area offers several interfaces. */
  topic?: string;
}

const API_TOKEN = /^api:(area|contributor):([a-z0-9-]+)(?:\/([a-z0-9-]+))?@(\d+)$/;

function apiToken<T>(kind: RegistrationKind, key: string, version: number, topic?: string): ApiToken<T> {
  assertRegistrationKey(key);

  if (topic !== undefined) assertRegistrationKey(topic);

  if (!Number.isInteger(version) || version < 1) throw new Error(`The interface of "${key}" needs a version from 1`);

  return `api:${kind}:${key}${topic ? `/${topic}` : ''}@${version}` as ApiToken<T>;
}

/**
 * Interface that an area offers to others. Raise the version when something is removed or changes its meaning. An area
 * with several subjects gives each its own interface: `areaApi<VatIdsApi>('tax-currency', 1, 'vat-ids')`.
 */
export function areaApi<T>(key: string, version = 1, topic?: string): ApiToken<T> {
  return apiToken<T>('area', key, version, topic);
}

/** Interface that a contributor offers to others. Raise the version when something is removed or changes its meaning. */
export function contributorApi<T>(key: string, version = 1): ApiToken<T> {
  return apiToken<T>('contributor', key, version);
}

/** Who offers an interface and in which version, or `null` for other names. */
export function readApiToken(token: string): ApiReference | null {
  const match = API_TOKEN.exec(token);

  if (!match) return null;

  const [, kind, key, topic, version] = match;

  return { kind: kind as RegistrationKind, key, version: Number(version), ...(topic ? { topic } : {}) };
}

/** Name for injection inside an area or contributor: `areaToken<Clock>('offers', 'clock')`. */
export function areaToken<T>(key: string, name: string): AreaToken<T> {
  assertRegistrationKey(key);
  assertRegistrationKey(name);

  return `token:${key}:${name}` as AreaToken<T>;
}

/**
 * Name of something a contributor offers in the console, kept next to its types in its `api` library:
 * `consoleOffer<DraftsApi>('container-manager', 'console')`.
 */
export function consoleOffer<T>(key: string, name: string): ConsoleOffer<T> {
  assertRegistrationKey(key);
  assertRegistrationKey(name);

  return `offer:${key}:${name}` as ConsoleOffer<T>;
}
