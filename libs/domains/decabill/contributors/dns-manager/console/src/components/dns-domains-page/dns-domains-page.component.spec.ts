import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';

import { DOMAIN, findByTestId, provideDnsManagerTesting } from '../../testing/dns-manager.testing';

import { DnsDomainsPageComponent } from './dns-domains-page.component';

describe('DnsDomainsPageComponent', () => {
  it('shows all domains and leads back to the add-ons of the dashboard', () => {
    const limit = { canAdd: false, maxDomains: 0, domainCount: 0 };
    const list = jest.fn(() => of({ domains: [DOMAIN], limits: { ...limit, accounts: limit } }));

    TestBed.configureTestingModule({
      imports: [DnsDomainsPageComponent],
      providers: provideDnsManagerTesting({ domains: { list } }),
    });
    const fixture = TestBed.createComponent(DnsDomainsPageComponent);

    fixture.detectChanges();
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('shop.example');
    expect(findByTestId(fixture, 'dns-domains-back')?.getAttribute('href')).toBe('/dashboard?tab=modules');
  });
});
