import { isRegistrationKey } from './registration-key';
import { defineScopes, scopePrefix } from './scopes';
import { areaApi, areaToken, consoleOffer, contributorApi, readApiToken } from './tokens';

describe('names of areas and contributors', () => {
  it('accepts only keys in the strict form', () => {
    expect(['offers', 'backup-manager', 'a1'].every(isRegistrationKey)).toBe(true);
    expect(['', 'Offers', '1a', 'a_b', 'a'.repeat(65), null].some(isRegistrationKey)).toBe(false);
  });

  it('gives two copies of the library the same name for an interface', () => {
    expect(contributorApi('dns-manager')).toBe(contributorApi('dns-manager', 1));
    expect(contributorApi('dns-manager')).not.toBe(areaApi('dns-manager'));
    expect(areaToken('offers', 'clock')).toBe('token:offers:clock');
    expect(consoleOffer('sample', 'dialog')).toBe('offer:sample:dialog');
  });

  it('reads who offers an interface', () => {
    expect(readApiToken(areaApi('offers', 3))).toEqual({ kind: 'area', key: 'offers', version: 3 });
    expect(readApiToken('offers')).toBeNull();
  });

  it('tells several interfaces of an area apart', () => {
    const token = areaApi('tax', 2, 'vat-ids');

    expect(token).not.toBe(areaApi('tax', 2));
    expect(readApiToken(token)).toEqual({ kind: 'area', key: 'tax', topic: 'vat-ids', version: 2 });
    expect(() => areaApi('tax', 1, 'Vat Ids')).toThrow('not a valid key');
  });

  it('refuses wrong names and versions', () => {
    expect(() => areaApi('Offers')).toThrow('"Offers" is not a valid key');
    expect(() => areaApi('offers', 0)).toThrow('needs a version from 1');
    expect(() => areaToken('offers', 'My Clock')).toThrow('not a valid key');
    expect(() => consoleOffer('sample', 'My Dialog')).toThrow('not a valid key');
  });

  it('builds permissions with one prefix', () => {
    const scopes = defineScopes('antivirus', ['read', 'write', 'read']);

    expect(scopes).toEqual(['antivirus:read', 'antivirus:write']);
    expect(scopePrefix(scopes[0])).toBe('antivirus');
  });

  it('allows underscores in permissions, which existing access tokens contain', () => {
    expect(defineScopes('system_updates', ['read'])).toEqual(['system_updates:read']);
    expect(() => defineScopes('System:Updates', ['read'])).toThrow('not a valid permission');
  });
});
