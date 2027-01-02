import { assertRegistrationKey } from './registration-key';

/** A place where others add something to an area or contributor. Declares a contribution for it when called. */
export interface ExtensionPoint<T> {
  /** A class is created with injection, everything else is used as it is. */
  (value: T | ExtensionClass<T>): { readonly type: string; readonly value: T | ExtensionClass<T> };
  readonly id: string;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- its dependencies are up to the class
export type ExtensionClass<T> = new (...args: any[]) => T;

/**
 * Extension point that a contributor offers in its api library: `extensionPoint<Tunnels>('network', 'tunnels')`. The
 * application does not have to know it. Only its owner reads what was added, and nothing happens without the owner.
 */
export function extensionPoint<T>(key: string, name: string): ExtensionPoint<T> {
  assertRegistrationKey(key);
  assertRegistrationKey(name);

  const id = `extension:${key}:${name}`;

  return Object.assign((value: T | ExtensionClass<T>) => ({ type: id, value }), { id });
}
