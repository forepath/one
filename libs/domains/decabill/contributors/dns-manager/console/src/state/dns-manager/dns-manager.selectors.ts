import { createFeatureSelector, createSelector, type MemoizedSelector } from '@ngrx/store';

import { DNS_MANAGER_KEY } from '../../constants/dns-manager.constants';
import type { DnsChangeArea, DnsValueName, DnsValues } from '../../types/dns-requests.types';

import type { DnsManagerState } from './dns-manager.reducer';

export const selectDnsManagerState = createFeatureSelector<DnsManagerState>(DNS_MANAGER_KEY);

export const selectDnsValue = <Name extends DnsValueName>(
  name: Name,
): MemoizedSelector<object, DnsValues[Name] | null> =>
  createSelector(selectDnsManagerState, ({ values }) => (values[name]?.value as DnsValues[Name] | undefined) ?? null);

export const selectDnsLoading = (name: DnsValueName): MemoizedSelector<object, boolean> =>
  createSelector(selectDnsManagerState, ({ values }) => values[name]?.loading ?? false);

export const selectDnsError = (name: DnsValueName): MemoizedSelector<object, string | null> =>
  createSelector(selectDnsManagerState, ({ values }) => values[name]?.error ?? null);

export const selectDnsBusy = (area: DnsChangeArea): MemoizedSelector<object, boolean> =>
  createSelector(selectDnsManagerState, ({ busy }) => busy.includes(area));
