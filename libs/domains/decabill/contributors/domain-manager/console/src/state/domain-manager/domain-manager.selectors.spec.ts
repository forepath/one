import { DOMAIN_MANAGER_KEY } from '../../constants/domain-manager.constants';

import type { DomainManagerState } from './domain-manager.reducer';
import {
  selectDomainBusy,
  selectDomainError,
  selectDomainLoading,
  selectDomainValue,
} from './domain-manager.selectors';

describe('domain-manager selectors', () => {
  const state: DomainManagerState = {
    values: { plans: { value: [], loading: true, error: 'Down' } },
    busy: ['contacts'],
  };
  const root = { [DOMAIN_MANAGER_KEY]: state };

  it('read one value with its state', () => {
    expect(selectDomainValue('plans')(root)).toEqual([]);
    expect(selectDomainLoading('plans')(root)).toBe(true);
    expect(selectDomainError('plans')(root)).toBe('Down');
  });

  it('answer for values that nobody has loaded', () => {
    expect(selectDomainValue('domain')(root)).toBeNull();
    expect(selectDomainLoading('domain')(root)).toBe(false);
    expect(selectDomainError('domain')(root)).toBeNull();
  });

  it('tell which area waits for the server', () => {
    expect([selectDomainBusy('contacts')(root), selectDomainBusy('domain')(root)]).toEqual([true, false]);
  });
});
