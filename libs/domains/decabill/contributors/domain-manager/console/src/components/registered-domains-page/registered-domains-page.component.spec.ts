import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router } from '@angular/router';
import { of } from 'rxjs';

import { findByTestId, provideDomainManagerTesting } from '../../testing/domain-manager.testing';

import { RegisteredDomainsPageComponent } from './registered-domains-page.component';

describe('RegisteredDomainsPageComponent', () => {
  function create(plans: object[], data: object = {}) {
    const orders = { listPlans: jest.fn(() => of(plans)) };
    const domains = { list: jest.fn(() => of({ items: [], total: 0 })) };

    TestBed.configureTestingModule({
      imports: [RegisteredDomainsPageComponent],
      providers: [
        ...provideDomainManagerTesting({ orders, domains }),
        { provide: ActivatedRoute, useValue: { snapshot: { data } } },
      ],
    });

    const fixture = TestBed.createComponent(RegisteredDomainsPageComponent);

    fixture.detectChanges();

    return { fixture, orders };
  }

  it('opens the order of domains when a plan is on offer', () => {
    const { fixture } = create([{ id: 'p1' }]);
    const navigate = jest.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);

    findByTestId(fixture, 'registered-domains-order')?.querySelector('button')?.click();
    expect(navigate).toHaveBeenCalledWith(['/orders/subscriptions'], {
      queryParams: { order: 'true', serviceType: 'domain' },
    });
  });

  it('offers no order without a plan', () => {
    const { fixture } = create([]);

    expect(findByTestId(fixture, 'registered-domains-order')).toBeNull();
    expect(findByTestId(fixture, 'registered-domains-back')).not.toBeNull();
  });

  it('offers no order to staff', () => {
    const { fixture, orders } = create([{ id: 'p1' }], { registeredDomainsAdmin: true });

    expect(orders.listPlans).not.toHaveBeenCalled();
    expect(fixture.componentInstance.canOrder()).toBe(false);
    expect(findByTestId(fixture, 'registered-domains-back')).toBeNull();
  });
});
