import { generateConfirmationCode, validateConfirmationCode } from './confirmation-code.utils';

describe('confirmation-code.utils', () => {
  it('generates a 6-character alphanumeric code', () => {
    const code = generateConfirmationCode();

    expect(code).toMatch(/^[A-Z0-9]{6}$/);
  });

  it('validates matching codes with timing-safe compare', () => {
    expect(validateConfirmationCode('ABC123', 'ABC123')).toBe(true);
    expect(validateConfirmationCode('abc123', 'ABC123')).toBe(true);
  });

  it('rejects invalid format or mismatch', () => {
    expect(validateConfirmationCode('ABC12', 'ABC123')).toBe(false);
    expect(validateConfirmationCode('ABC123', 'ABC124')).toBe(false);
    expect(validateConfirmationCode('ABC123', null)).toBe(false);
  });
});
