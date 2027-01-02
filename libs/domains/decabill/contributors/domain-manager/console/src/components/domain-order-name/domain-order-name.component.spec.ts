import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { findByTestId } from '../../testing/domain-manager.testing';
import type { DomainOrderForm } from '../../types/domain-order.types';
import { createDomainOrder } from '../../utils/domain-order.utils';

import { DomainOrderNameComponent } from './domain-order-name.component';

describe('DomainOrderNameComponent', () => {
  const changed = jest.fn();

  function create(form: Partial<DomainOrderForm> = {}, inputs: Record<string, unknown> = {}) {
    const fixture = TestBed.createComponent(DomainOrderNameComponent);

    fixture.componentInstance.changed.subscribe(changed);
    Object.entries({ form: { ...createDomainOrder(), ...form }, ...inputs }).forEach(([name, value]) =>
      fixture.componentRef.setInput(name, value),
    );
    fixture.detectChanges();

    return fixture;
  }

  beforeEach(() => {
    changed.mockReset();
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
  });

  it('only offers results that can be ordered', () => {
    const results = [
      { name: 'taken.com', displayName: 'taken.com', availability: 'taken' },
      { name: 'free.com', displayName: 'free.com', availability: 'available' },
    ];
    const choices = Array.from(
      findByTestId(create({}, { results }), 'domain-order-results')?.querySelectorAll('input') ?? [],
    );

    expect(choices.map(({ disabled }) => disabled)).toEqual([true, false]);
    choices[1].click();
    expect(changed).toHaveBeenCalledWith({ name: 'free.com' });
  });

  it('asks for a check when there is a name, and for the code of a transfer', () => {
    const fixture = create({ action: 'transfer' }, { query: 'a.com', actions: ['register', 'transfer'] });
    const asked = jest.fn();

    fixture.componentInstance.checkRequested.subscribe(asked);
    findByTestId(fixture, 'domain-order-check')?.querySelector('button')?.click();
    expect(asked).toHaveBeenCalledTimes(1);
    expect(findByTestId(fixture, 'domain-order-auth-code')).not.toBeNull();
    expect(findByTestId(fixture, 'domain-order-action-transfer')).not.toBeNull();
  });

  it('offers our registrar unless the plan needs an own account', () => {
    const accounts = [{ id: 'a1', name: 'Mine', providerId: 'opensrs' }];
    const text = (accountRequired: boolean): string =>
      findByTestId(create({}, { accounts, accountRequired }), 'domain-order-account')?.textContent ?? '';

    expect(text(false)).toContain('Our registrar');
    expect(text(true)).not.toContain('Our registrar');
  });

  it('chooses from the domains of the account to connect one', () => {
    const fixture = create({ action: 'connect' }, { connectable: [{ name: 'mine.com' }] });

    expect(findByTestId(fixture, 'domain-order-connect')?.textContent).toContain('mine.com');
    expect(findByTestId(fixture, 'domain-order-name')).toBeNull();
  });
});
