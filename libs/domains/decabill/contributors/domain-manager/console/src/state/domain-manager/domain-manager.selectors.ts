import { createFeatureSelector, createSelector, type MemoizedSelector } from '@ngrx/store';

import { DOMAIN_MANAGER_KEY } from '../../constants/domain-manager.constants';
import type { DomainChangeArea, DomainValueName, DomainValues } from '../../types/domain-requests.types';

import type { DomainManagerState } from './domain-manager.reducer';

export const selectDomainManagerState = createFeatureSelector<DomainManagerState>(DOMAIN_MANAGER_KEY);

export const selectDomainValue = <Name extends DomainValueName>(
  name: Name,
): MemoizedSelector<object, DomainValues[Name] | null> =>
  createSelector(
    selectDomainManagerState,
    ({ values }) => (values[name]?.value as DomainValues[Name] | undefined) ?? null,
  );

export const selectDomainLoading = (name: DomainValueName): MemoizedSelector<object, boolean> =>
  createSelector(selectDomainManagerState, ({ values }) => values[name]?.loading ?? false);

export const selectDomainError = (name: DomainValueName): MemoizedSelector<object, string | null> =>
  createSelector(selectDomainManagerState, ({ values }) => values[name]?.error ?? null);

export const selectDomainBusy = (area: DomainChangeArea): MemoizedSelector<object, boolean> =>
  createSelector(selectDomainManagerState, ({ busy }) => busy.includes(area));
