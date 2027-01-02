import { domainErrorMessage } from './domain-errors.utils';

describe('domainErrorMessage', () => {
  const message = (error: object): string => domainErrorMessage({ error });

  it('explains the codes of the server', () => {
    const codes = [
      'DOMAIN_INVALID_NAME',
      'DOMAIN_TLD_NOT_OFFERED',
      'DOMAIN_NOT_AVAILABLE',
      'DOMAIN_PREMIUM',
      'DOMAIN_ALREADY_MANAGED',
      'DOMAIN_CONTACT_REQUIRED',
      'DOMAIN_CONTACT_INCOMPLETE',
      'DOMAIN_CONTACT_IN_USE',
      'DOMAIN_AUTH_CODE_REQUIRED',
      'DOMAIN_ACCOUNT_REQUIRED',
      'DOMAIN_NOT_IN_ACCOUNT',
      'DOMAIN_NOT_SUPPORTED',
      'DOMAIN_BUSY',
      'DOMAIN_INACTIVE',
      'DOMAIN_PRICE_UNAVAILABLE',
      'DOMAIN_REGISTRAR_ERROR',
    ];

    expect(new Set(codes.map((code) => message({ code, message: 'raw' }))).size).toBe(codes.length);
    expect(codes.map((code) => message({ code, message: 'raw' }))).not.toContain('raw');
  });

  it('names the state of the domain and the reason of the registrar', () => {
    expect(message({ code: 'DOMAIN_NOT_AVAILABLE', availability: 'taken' })).toBe('Already registered');
    expect(message({ code: 'DOMAIN_REGISTRAR_ERROR', reason: 'insufficient_balance' })).toContain('balance');
  });

  it('falls back to the message of the server or of the request', () => {
    expect(message({ message: ['One', 'Two'] })).toBe('One, Two');
    expect(domainErrorMessage(new Error('Offline'))).toBe('Offline');
    expect(domainErrorMessage(null)).toBe('The request failed. Please try again.');
  });
});
