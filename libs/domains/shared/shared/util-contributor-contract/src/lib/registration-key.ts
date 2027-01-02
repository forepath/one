/** Areas are always there, contributors can be left out or come from a package. */
export type RegistrationKind = 'area' | 'contributor';

const KEY = /^[a-z][a-z0-9-]{0,63}$/;

/** Keys are stored in the database and used in addresses, so they have one strict form: `backup-manager`. */
export function isRegistrationKey(key: unknown): key is string {
  return typeof key === 'string' && KEY.test(key);
}

export function assertRegistrationKey(key: unknown): asserts key is string {
  if (!isRegistrationKey(key)) {
    throw new Error(
      `"${String(key)}" is not a valid key: use small letters, digits and hyphens, at most 64 characters`,
    );
  }
}
