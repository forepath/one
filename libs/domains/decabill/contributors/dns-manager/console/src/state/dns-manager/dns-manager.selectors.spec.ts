import { DNS_MANAGER_KEY } from '../../constants/dns-manager.constants';

import type { DnsManagerState } from './dns-manager.reducer';
import { selectDnsBusy, selectDnsError, selectDnsLoading, selectDnsValue } from './dns-manager.selectors';

describe('dns-manager selectors', () => {
  const state: DnsManagerState = {
    values: { zones: { value: [], loading: true, error: 'Down' } },
    busy: ['records'],
  };
  const root = { [DNS_MANAGER_KEY]: state };

  it('read one value with its state', () => {
    expect(selectDnsValue('zones')(root)).toEqual([]);
    expect(selectDnsLoading('zones')(root)).toBe(true);
    expect(selectDnsError('zones')(root)).toBe('Down');
  });

  it('answer for values that nobody has loaded', () => {
    expect(selectDnsValue('domains')(root)).toBeNull();
    expect(selectDnsLoading('domains')(root)).toBe(false);
    expect(selectDnsError('domains')(root)).toBeNull();
  });

  it('tell which area waits for the server', () => {
    expect([selectDnsBusy('records')(root), selectDnsBusy('domains')(root)]).toEqual([true, false]);
  });
});
