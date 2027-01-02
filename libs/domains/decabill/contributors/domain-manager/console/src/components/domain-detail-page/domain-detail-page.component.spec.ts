import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap } from '@angular/router';
import { BehaviorSubject, of } from 'rxjs';

import { DOMAIN, findByTestId, provideDomainManagerTesting } from '../../testing/domain-manager.testing';

import { DomainDetailPageComponent } from './domain-detail-page.component';

describe('DomainDetailPageComponent', () => {
  it('follows the address and shows the name and the status of the domain', () => {
    const paramMap = new BehaviorSubject(convertToParamMap({ domainId: 'd1' }));
    const domains = {
      get: jest.fn(({ id }) => of({ ...DOMAIN, id, displayName: `${id}.example` })),
      listOperations: jest.fn(() => of([])),
    };

    TestBed.configureTestingModule({
      imports: [DomainDetailPageComponent],
      providers: [
        ...provideDomainManagerTesting({ domains, contacts: { list: jest.fn(() => of([])) } }),
        { provide: ActivatedRoute, useValue: { paramMap, snapshot: { data: {} } } },
      ],
    });

    const fixture = TestBed.createComponent(DomainDetailPageComponent);

    fixture.detectChanges();
    fixture.detectChanges();
    expect(findByTestId(fixture, 'domain-detail-page')?.textContent).toContain('d1.example');
    expect(findByTestId(fixture, 'domain-status')?.textContent).toBe('Active');
    expect(fixture.componentInstance.listLink.join('/')).toBe('/addons/registered-domains');

    paramMap.next(convertToParamMap({ domainId: 'd2' }));
    fixture.detectChanges();
    expect(domains.get).toHaveBeenLastCalledWith({ kind: 'domain', id: 'd2' }, false);
    expect(fixture.componentInstance.domain()?.id).toBe('d2');
  });
});
