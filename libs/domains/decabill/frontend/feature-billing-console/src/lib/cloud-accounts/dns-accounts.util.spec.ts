import '@angular/localize/init';

import {
  dnsAccountFormValid,
  dnsAccountRowMenu,
  dnsAccountsErrorMessage,
  dnsVerificationErrorLabel,
  toCreateDnsAccountDto,
  toUpdateDnsAccountDto,
} from './dns-accounts.util';

const keys = ['TOKEN', 'ACCOUNT'];
const form = (credentials: Record<string, string>, name = ' Main ') => ({
  name,
  providerType: 'cloudflare',
  credentials,
});

describe('DNS account form', () => {
  it('needs every credential on create and all or none on edit', () => {
    expect(dnsAccountFormValid(form({ TOKEN: 'a' }), keys, true)).toBe(false);
    expect(dnsAccountFormValid(form({ TOKEN: 'a', ACCOUNT: 'b' }), keys, true)).toBe(true);
    expect(dnsAccountFormValid(form({}), keys, false)).toBe(true);
    expect(dnsAccountFormValid(form({ TOKEN: 'a' }), keys, false)).toBe(false);
  });

  it('sends trimmed known fields and only changes on edit', () => {
    expect(toCreateDnsAccountDto(form({ TOKEN: ' a ', ACCOUNT: 'b', OTHER: 'x' }), keys)).toEqual({
      name: 'Main',
      providerType: 'cloudflare',
      credentials: { TOKEN: 'a', ACCOUNT: 'b' },
    });
    expect(toUpdateDnsAccountDto(form({}), { name: 'Main' }, keys)).toEqual({});
  });

  it('words errors for domains', () => {
    expect(dnsVerificationErrorLabel('credentials_read_only')).toContain('records');
    expect(dnsAccountsErrorMessage({ error: { code: 'project_mismatch', domain: 'a.example' } })).toContain(
      'a.example',
    );
    expect(dnsAccountsErrorMessage({ error: { blockers: { domains: 2 } } })).toContain('still connected');
    expect(dnsAccountsErrorMessage({ error: { message: 'Raw' } })).toBe('Raw');
  });

  it('gives staff lock and unlock but no edit or delete, and customers no way around a lock', () => {
    const ids = (manage: boolean, account: object = { isActive: true }) =>
      dnsAccountRowMenu(account as never, { manage }).map((item) => item.id);
    const locked = { isActive: false, lockedAt: '2026-12-29T00:00:00Z' };

    expect(ids(false)).toEqual(['verify', 'lock', 'copy-id']);
    expect(ids(false, { isActive: false })).toEqual(['verify', 'activate', 'lock', 'copy-id']);
    expect(ids(false, locked)).toEqual(['verify', 'unlock', 'copy-id']);
    expect(ids(true, locked)).toEqual(['open', 'edit', 'verify', 'copy-id']);
    expect(ids(true)).toEqual(['open', 'edit', 'verify', 'deactivate', 'copy-id', 'delete']);
  });
});
