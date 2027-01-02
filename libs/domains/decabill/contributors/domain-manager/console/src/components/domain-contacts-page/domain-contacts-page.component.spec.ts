import { TestBed } from '@angular/core/testing';
import { ActivatedRoute } from '@angular/router';
import { of } from 'rxjs';

import { findByTestId, provideDomainManagerTesting } from '../../testing/domain-manager.testing';

import { DomainContactsPageComponent } from './domain-contacts-page.component';

describe('DomainContactsPageComponent', () => {
  it.each([
    [false, {}],
    [true, { registeredDomainsAdmin: true }],
  ])('shows the contacts of the area (administration: %s)', (adminMode, data) => {
    const contacts = { list: jest.fn(() => of([])) };

    TestBed.configureTestingModule({
      imports: [DomainContactsPageComponent],
      providers: [
        ...provideDomainManagerTesting({ contacts }),
        { provide: ActivatedRoute, useValue: { snapshot: { data } } },
      ],
    });

    const fixture = TestBed.createComponent(DomainContactsPageComponent);

    fixture.detectChanges();
    expect(contacts.list).toHaveBeenCalledWith(adminMode);
    expect(findByTestId(fixture, 'domain-contacts-list')).not.toBeNull();
    expect(findByTestId(fixture, 'domain-contacts-back') === null).toBe(adminMode);
  });
});
