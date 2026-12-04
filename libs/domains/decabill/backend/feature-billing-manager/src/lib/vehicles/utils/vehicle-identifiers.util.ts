/**
 * Vehicle identifiers.
 *
 * VIN (ISO 3779): 17 characters, digits and capital letters without I, O and Q. The check digit in position 9 is
 * mandatory only in North America (49 CFR 565); European VINs may carry any character there, so it is not enforced.
 */
const VIN_PATTERN = /^[A-HJ-NPR-Z0-9]{17}$/;
const VIN_TRANSLITERATION: Record<string, number> = {
  A: 1,
  B: 2,
  C: 3,
  D: 4,
  E: 5,
  F: 6,
  G: 7,
  H: 8,
  J: 1,
  K: 2,
  L: 3,
  M: 4,
  N: 5,
  P: 7,
  R: 9,
  S: 2,
  T: 3,
  U: 4,
  V: 5,
  W: 6,
  X: 7,
  Y: 8,
  Z: 9,
};
const VIN_WEIGHTS = [8, 7, 6, 5, 4, 3, 2, 10, 0, 9, 8, 7, 6, 5, 4, 3, 2];

/** Upper-cases and strips spaces / dashes; null for empty input. */
export function normalizeVin(value: string | null | undefined): string | null {
  const normalized = (value ?? '').replace(/[\s-]/g, '').toUpperCase();

  return normalized ? normalized : null;
}

export function isValidVin(value: string): boolean {
  return VIN_PATTERN.test(value);
}

/** North American check digit (position 9); informational for other markets. */
export function vinCheckDigitMatches(vin: string): boolean {
  if (!isValidVin(vin)) {
    return false;
  }

  let sum = 0;

  for (let i = 0; i < 17; i += 1) {
    const ch = vin[i];
    const value = /\d/.test(ch) ? Number(ch) : (VIN_TRANSLITERATION[ch] ?? 0);

    sum += value * VIN_WEIGHTS[i];
  }

  const remainder = sum % 11;
  const expected = remainder === 10 ? 'X' : String(remainder);

  return vin[8] === expected;
}

/** World manufacturer identifier (first three characters). */
export function vinWmi(vin: string): string {
  return vin.slice(0, 3);
}

/**
 * Licence plates are stored as entered (upper case, single spaces), e.g. `M-AB 1234`, `W 12345 X`. Letters (incl.
 * diacritics), digits, spaces, dashes and dots; 1 to 20 characters.
 */
const PLATE_PATTERN = /^[\p{Lu}\p{N}][\p{Lu}\p{N} .-]{0,19}$/u;

export function normalizeLicensePlate(value: string | null | undefined): string {
  return (value ?? '').trim().replace(/\s+/g, ' ').toUpperCase();
}

export function isValidLicensePlate(value: string): boolean {
  return PLATE_PATTERN.test(value);
}

/** Comparison key of a licence plate (spaces, dashes and dots ignored). */
export function licensePlateKey(value: string): string {
  return normalizeLicensePlate(value).replace(/[\s.-]/g, '');
}
