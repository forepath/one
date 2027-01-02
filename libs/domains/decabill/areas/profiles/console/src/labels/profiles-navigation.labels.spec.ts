import { customersNavigation, employeesNavigation, suppliersNavigation } from './profiles-navigation.labels';

describe('navigation of profiles', () => {
  it('has one page per kind of profile in the group it belongs to', () => {
    const entries = [customersNavigation(), employeesNavigation(), suppliersNavigation()].flatMap(
      ({ admin }) => admin ?? [],
    );

    expect(entries.map(({ group, position, item }) => [group, position, item.label, item.routerLink[0]])).toEqual([
      ['sales', 10, 'Customers', '/administration/customer-profiles'],
      ['hr', 10, 'Employees', '/administration/employee-profiles'],
      ['operations', 20, 'Suppliers', '/administration/supplier-profiles'],
    ]);
  });

  it('shows employees only to full administrators', () => {
    const isVisible = employeesNavigation().admin?.[0].isVisible;

    expect(isVisible?.({ isFullAdmin: true } as never)).toBe(true);
    expect(isVisible?.({ isFullAdmin: false } as never)).toBe(false);
  });
});
