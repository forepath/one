import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { of } from 'rxjs';

import { DOMAIN, findByTestId, provideDomainManagerTesting } from '../../testing/domain-manager.testing';

import { RegisteredDomainsListComponent } from './registered-domains-list.component';

describe('RegisteredDomainsListComponent', () => {
  const domains = { list: jest.fn(() => of({ items: [{ ...DOMAIN, ownAccount: true }], total: 1 })) };
  const clipboard = { copy: jest.fn() };

  function create(adminMode = false) {
    const fixture = TestBed.createComponent(RegisteredDomainsListComponent);

    fixture.componentRef.setInput('adminMode', adminMode);
    fixture.detectChanges();
    fixture.detectChanges();

    return fixture;
  }

  beforeEach(() => {
    jest.clearAllMocks();
    localStorage.clear();
    TestBed.configureTestingModule({
      imports: [RegisteredDomainsListComponent],
      providers: provideDomainManagerTesting({ domains, clipboard }),
    });
  });

  it('shows a page of domains and filters them at the server', () => {
    const fixture = create();

    expect(domains.list).toHaveBeenLastCalledWith(expect.objectContaining({ status: '', offset: 0 }), false);
    expect(findByTestId(fixture, 'registered-domains-list')?.textContent).toContain('example.com');
    expect(findByTestId(fixture, 'registered-domains-list')?.textContent).toContain('Own account');
    fixture.componentInstance.statusFilter.set('failed');
    fixture.detectChanges();
    expect(domains.list).toHaveBeenLastCalledWith(expect.objectContaining({ status: 'failed', offset: 0 }), false);
  });

  it('names the customer only to staff', () => {
    const ids = (adminMode: boolean): string[] =>
      create(adminMode)
        .componentInstance.columns()
        .map(({ id }) => id);

    expect(ids(false)).not.toContain('customer');
    expect(ids(true)).toContain('customer');
  });

  it('opens a domain in its area and copies its name or id', () => {
    const list = create(true).componentInstance;
    const navigate = jest.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);

    list.onRowAction(DOMAIN, 'open');
    expect(navigate.mock.calls[0][0].join('/')).toBe('/administration/extensions/registered-domains/d1');
    list.onRowAction(DOMAIN, 'copy');
    list.onRowAction(DOMAIN, 'copy-id');
    expect(clipboard.copy.mock.calls).toEqual([['example.com'], ['d1']]);
  });
});
