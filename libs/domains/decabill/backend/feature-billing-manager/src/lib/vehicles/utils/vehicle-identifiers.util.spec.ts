import {
  isValidLicensePlate,
  isValidVin,
  licensePlateKey,
  normalizeLicensePlate,
  normalizeVin,
  vinCheckDigitMatches,
  vinWmi,
} from './vehicle-identifiers.util';

describe('vehicle identifiers', () => {
  it('normalizes and validates VINs (ISO 3779: 17 characters, no I, O, Q)', () => {
    expect(normalizeVin(' wvw zzz1kz-bw123456 ')).toBe('WVWZZZ1KZBW123456');
    expect(normalizeVin('')).toBeNull();
    expect(isValidVin('WVWZZZ1KZBW123456')).toBe(true);
    expect(isValidVin('WVWZZZ1KZBW12345')).toBe(false);
    expect(isValidVin('WVWZZZ1KZBW12345O')).toBe(false);
    expect(isValidVin('IVWZZZ1KZBW123456')).toBe(false);
    expect(vinWmi('WVWZZZ1KZBW123456')).toBe('WVW');
  });

  it('checks the North American check digit (informational)', () => {
    expect(vinCheckDigitMatches('1M8GDM9AXKP042788')).toBe(true);
    expect(vinCheckDigitMatches('1M8GDM9A1KP042788')).toBe(false);
    expect(vinCheckDigitMatches('invalid')).toBe(false);
  });

  it('normalizes licence plates and compares them without separators', () => {
    expect(normalizeLicensePlate('  m-ab   1234 ')).toBe('M-AB 1234');
    expect(isValidLicensePlate('M-AB 1234')).toBe(true);
    expect(isValidLicensePlate('KÖ-X 9')).toBe(true);
    expect(isValidLicensePlate('<script>')).toBe(false);
    expect(isValidLicensePlate('')).toBe(false);
    expect(licensePlateKey('m-ab 1234')).toBe(licensePlateKey('MAB1234'));
  });
});
