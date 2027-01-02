import type { DestroyRef } from '@angular/core';
import { BehaviorSubject } from 'rxjs';

import { formatCurrencyAmounts, onMutationSuccess, todayIso } from './profile-detail.util';

describe('utilities of the detail pages', () => {
  it('never add up different currencies', () => {
    expect(formatCurrencyAmounts([])).toBe('-');
    expect(formatCurrencyAmounts(null)).toBe('-');
    expect(
      formatCurrencyAmounts([
        { currency: 'EUR', amount: 1 },
        { currency: 'USD', amount: 2 },
      ]).split(' / '),
    ).toHaveLength(2);
  });

  it('name the day', () => {
    expect(todayIso(new Date('2026-12-20T22:00:00Z'))).toBe('2026-12-20');
  });

  it('react only to changes that worked', () => {
    const mutating = new BehaviorSubject(false);
    const error = new BehaviorSubject<string | null>(null);
    const callback = jest.fn();

    onMutationSuccess(mutating, error, { onDestroy: () => () => undefined } as unknown as DestroyRef, callback);
    mutating.next(true);
    error.next('failed');
    mutating.next(false);
    expect(callback).not.toHaveBeenCalled();

    mutating.next(true);
    error.next(null);
    mutating.next(false);
    expect(callback).toHaveBeenCalledTimes(1);
  });
});
