import type { AdminEmployeeProfileListItem } from '@decabill/profiles-api';

import { employeeColumns, employeeRoleLabel, employeeTitle } from './employee-list.utils';

describe('list of employees', () => {
  const row = (fields: Partial<AdminEmployeeProfileListItem>) => fields as AdminEmployeeProfileListItem;

  it('names a person, else an email address', () => {
    expect(employeeTitle(row({ firstName: ' Ada ', lastName: 'Admin' }))).toBe('Ada Admin');
    expect(employeeTitle(row({ userEmail: 'ada@example.com' }))).toBe('ada@example.com');
  });

  it('names the role, also of a deleted account', () => {
    expect(employeeRoleLabel(row({ userRole: 'manager' }))).toBe('Manager');
    expect(employeeRoleLabel(row({ userRole: null }))).toBe('Deleted account');
  });

  it('shows the country by its name and a missing rate as None', () => {
    const columns = employeeColumns(new Map([['DE', 'Germany']]));
    const text = (id: string, profile: AdminEmployeeProfileListItem) =>
      columns.find((column) => column.id === id)?.value?.(profile);

    expect(text('country', row({ country: 'DE' }))).toBe('Germany');
    expect(text('internalRate', row({}))).toBe('None');
  });
});
