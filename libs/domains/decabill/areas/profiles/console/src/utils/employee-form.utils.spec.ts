import type { AdminEmployeeProfileDetail } from '@decabill/profiles-api';

import { emptyEmployeeForm, toEmployeeForm, toEmployeeValues } from './employee-form.utils';

describe('form of an employee', () => {
  const stored = {
    id: 'e1',
    userId: 'u1',
    employeeNumber: 'EMP-1',
    firstName: 'Ada',
    city: null,
    hourlyCostRateNet: 50,
    hourlyCostRateCurrency: 'CHF',
  } as unknown as AdminEmployeeProfileDetail;

  it('shows an empty text where nothing is stored', () => {
    expect(toEmployeeForm(stored)).toMatchObject({ id: 'e1', firstName: 'Ada', city: '', language: null });
    expect(emptyEmployeeForm()).toMatchObject({ userId: '', firstName: '' });
  });

  it('compares only what a person can change', () => {
    const values = toEmployeeValues(stored);

    expect(values).toMatchObject({ firstName: 'Ada', rateAmount: '50', rateCurrency: 'CHF', ratePrices: [] });

    for (const field of ['id', 'userId', 'employeeNumber']) expect(values).not.toHaveProperty(field);
  });
});
