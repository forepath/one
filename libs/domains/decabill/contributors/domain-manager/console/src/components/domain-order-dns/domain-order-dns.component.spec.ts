import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { findByTestId } from '../../testing/domain-manager.testing';
import type { DomainOrderForm } from '../../types/domain-order.types';
import { createDomainOrder } from '../../utils/domain-order.utils';

import { DomainOrderDnsComponent } from './domain-order-dns.component';

describe('DomainOrderDnsComponent', () => {
  const changed = jest.fn();

  function create(form: Partial<DomainOrderForm> = {}, inputs: Record<string, unknown> = {}) {
    const fixture = TestBed.createComponent(DomainOrderDnsComponent);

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

  it('checks own nameservers once something is entered', () => {
    const invalid = (nameservers: string): boolean =>
      create({ nameserverMode: 'external', nameservers }).componentInstance.nameserversInvalid();

    expect([invalid(''), invalid('ns1.x.example'), invalid('ns1.x.example ns2.x.example')]).toEqual([
      false,
      true,
      false,
    ]);
    expect(findByTestId(create({ nameserverMode: 'external' }), 'domain-order-nameservers')).not.toBeNull();
  });

  it('needs an own DNS account when the plan says so', () => {
    const accounts = [{ id: 'a1', name: 'Mine' }];

    expect(create({}, { accountRequired: true }).componentInstance.accountMissing()).toBe(true);
    expect(create({}, { accountRequired: true, accounts }).componentInstance.accountMissing()).toBe(false);
    expect((create({}, { accounts }).nativeElement as HTMLElement).textContent).toContain('Our DNS');
  });
});
