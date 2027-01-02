import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';

import { DOMAIN, findByTestId, provideDomainManagerTesting } from '../../testing/domain-manager.testing';

import { DomainTabComponent } from './domain-tab.component';

describe('DomainTabComponent', () => {
  it('shows the domain of the subscription, without a link to the service that is open already', () => {
    const domains = { get: jest.fn(() => of(DOMAIN)), listOperations: jest.fn(() => of([])) };

    TestBed.configureTestingModule({
      imports: [DomainTabComponent],
      providers: provideDomainManagerTesting({ domains, contacts: { list: jest.fn(() => of([])) } }),
    });

    const fixture = TestBed.createComponent(DomainTabComponent);

    fixture.componentRef.setInput('subscriptionId', 's1');
    fixture.componentRef.setInput('itemId', 'i1');
    fixture.componentRef.setInput('adminMode', true);
    fixture.detectChanges();

    expect(domains.get).toHaveBeenCalledWith({ kind: 'subscription', id: 's1' }, true);
    expect(findByTestId(fixture, 'domain-details')?.textContent).toContain('example.com');
    expect(findByTestId(fixture, 'domain-service-link')).toBeNull();
  });
});
