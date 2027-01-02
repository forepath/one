import { assertRegistrationKey, type RegistrationKind } from './registration-key';

/**
 * Public interface of an area or contributor. The value is the name for injection, a plain text: two copies of this
 * library, one in the application and one in a package, still mean the same interface.
 */
export type ApiToken<T> = string & { readonly __api?: T };

/** Name for injection of something an area keeps to itself. */
export type AreaToken<T> = string & { readonly __value?: T };

export interface ApiReference {
  kind: RegistrationKind;
  key: string;
  version: number;
}

const API_TOKEN = /^api:(area|contributor):([a-z0-9-]+)@(\d+)$/;

function apiToken<T>(kind: RegistrationKind, key: string, version: number): ApiToken<T> {
  assertRegistrationKey(key);

  if (!Number.isInteger(version) || version < 1) throw new Error(`The interface of "${key}" needs a version from 1`);

  return `api:${kind}:${key}@${version}` as ApiToken<T>;
}

/** Interface that an area offers to others. Raise the version when something is removed or changes its meaning. */
export function areaApi<T>(key: string, version = 1): ApiToken<T> {
  return apiToken<T>('area', key, version);
}

/** Interface that a contributor offers to others. Raise the version when something is removed or changes its meaning. */
export function contributorApi<T>(key: string, version = 1): ApiToken<T> {
  return apiToken<T>('contributor', key, version);
}

/** Who offers an interface and in which version, or `null` for other names. */
export function readApiToken(token: string): ApiReference | null {
  const match = API_TOKEN.exec(token);

  return match && { kind: match[1] as RegistrationKind, key: match[2], version: Number(match[3]) };
}

/** Name for injection inside an area or contributor: `areaToken<Clock>('offers', 'clock')`. */
export function areaToken<T>(key: string, name: string): AreaToken<T> {
  assertRegistrationKey(key);
  assertRegistrationKey(name);

  return `token:${key}:${name}` as AreaToken<T>;
}
