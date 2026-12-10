import { isValidRpId, resolveWebAuthnRelyingParty } from './webauthn-config.util';

describe('resolveWebAuthnRelyingParty', () => {
  it('derives RP ID and origins from CORS_ORIGIN', () => {
    expect(
      resolveWebAuthnRelyingParty({
        NODE_ENV: 'production',
        CORS_ORIGIN: 'https://console.example.com, https://billing.example.com/',
        PRODUCT_NAME: 'Acme',
      }),
    ).toEqual({
      rpId: 'console.example.com',
      rpName: 'Acme',
      origins: ['https://console.example.com'],
    });
  });

  it('accepts sibling consoles under an explicit parent RP ID', () => {
    expect(
      resolveWebAuthnRelyingParty({
        NODE_ENV: 'production',
        CORS_ORIGIN: 'https://console.example.com,https://billing.example.com,https://evil.example.org',
        WEBAUTHN_RP_ID: 'example.com',
      }),
    ).toEqual({
      rpId: 'example.com',
      rpName: 'Forepath',
      origins: ['https://console.example.com', 'https://billing.example.com'],
    });
  });

  it('prefers WEBAUTHN_ORIGINS over CORS_ORIGIN', () => {
    expect(
      resolveWebAuthnRelyingParty({
        NODE_ENV: 'production',
        CORS_ORIGIN: 'https://api.example.com',
        WEBAUTHN_ORIGINS: 'https://app.example.com',
      })?.origins,
    ).toEqual(['https://app.example.com']);
  });

  it('drops insecure, IP-address and wildcard origins', () => {
    expect(
      resolveWebAuthnRelyingParty({
        NODE_ENV: 'production',
        CORS_ORIGIN: '*,http://console.example.com,https://10.0.0.1,http://127.0.0.1:4200',
      }),
    ).toBeNull();
  });

  it('allows http://localhost and uses the local console dev servers in development', () => {
    const rp = resolveWebAuthnRelyingParty({ NODE_ENV: 'development' });

    expect(rp?.rpId).toBe('localhost');
    expect(rp?.origins).toContain('http://localhost:4200');
    expect(rp?.origins.some((origin) => origin.includes('127.0.0.1'))).toBe(false);
  });

  it('is disabled in production without any origin', () => {
    expect(resolveWebAuthnRelyingParty({ NODE_ENV: 'production' })).toBeNull();
  });

  it('rejects an invalid explicit RP ID', () => {
    expect(
      resolveWebAuthnRelyingParty({
        NODE_ENV: 'production',
        CORS_ORIGIN: 'https://console.example.com',
        WEBAUTHN_RP_ID: '127.0.0.1',
      }),
    ).toBeNull();
    expect(
      resolveWebAuthnRelyingParty({
        NODE_ENV: 'production',
        CORS_ORIGIN: 'https://console.example.com',
        WEBAUTHN_RP_ID: 'other.org',
      }),
    ).toBeNull();
  });
});

describe('isValidRpId', () => {
  it('accepts hostnames and localhost, not IPs or ports', () => {
    expect(isValidRpId('example.com')).toBe(true);
    expect(isValidRpId('localhost')).toBe(true);
    expect(isValidRpId('127.0.0.1')).toBe(false);
    expect(isValidRpId('example.com:443')).toBe(false);
    expect(isValidRpId('::1')).toBe(false);
    expect(isValidRpId('-bad.example.com')).toBe(false);
  });
});
