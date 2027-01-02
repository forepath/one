import { SimpleChange } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import {
  CustomerCloudAccountsService,
  ServicePlansService,
  type OfferLineResponse,
} from '@forepath/decabill/frontend/data-access-billing-console';
import { of } from 'rxjs';

import { OfferCloudAccountChoicesComponent } from './offer-cloud-account-choices.component';

describe('OfferCloudAccountChoicesComponent', () => {
  const choices = jest.fn(() => of([{ id: 'a', name: 'A', providerId: 'hetzner' }]));
  const adminChoices = jest.fn(() => of([{ id: 'b', name: 'B', providerId: 'hetzner' }]));
  const lines = [
    { id: 'l1', planId: 'p1', description: 'VM', customerCloud: true, recommendedCloudAccountId: null },
    { id: 'l2', planId: 'p1', description: 'Other', customerCloud: false },
  ] as unknown as OfferLineResponse[];

  function create(mode: 'customer' | 'admin') {
    TestBed.configureTestingModule({
      providers: [
        { provide: CustomerCloudAccountsService, useValue: { choices, adminChoices } },
        { provide: ServicePlansService, useValue: { getServicePlan: () => of({ id: 'p1', serviceTypeId: 'st' }) } },
      ],
    });

    const fixture = TestBed.createComponent(OfferCloudAccountChoicesComponent);

    fixture.componentRef.setInput('prefix', 't');
    fixture.componentRef.setInput('lines', lines);
    fixture.componentRef.setInput('mode', mode);
    fixture.componentRef.setInput('userId', 'user-1');
    fixture.componentInstance.ngOnChanges({ lines: new SimpleChange(null, lines, true) });
    fixture.detectChanges();

    expect(fixture.nativeElement.textContent).toContain('VM');

    return fixture.componentInstance;
  }

  afterEach(() => TestBed.resetTestingModule());

  it("loads the customer's own accounts and preselects one per customer cloud line", () => {
    const component = create('customer');

    expect(choices).toHaveBeenCalledWith('st');
    expect(component.selections()).toEqual({ l1: 'a' });
  });

  it("loads the customer's accounts for an admin recording the acceptance", () => {
    const component = create('admin');

    expect(adminChoices).toHaveBeenCalledWith('user-1', 'st');
    expect(component.selections()).toEqual({ l1: 'b' });
  });

  it('does not reload when only the selections change', () => {
    const component = create('customer');

    choices.mockClear();
    component.select('l1', 'a');
    component.ngOnChanges({ selections: new SimpleChange({}, { l1: 'a' }, false) });

    expect(choices).not.toHaveBeenCalled();
  });
});
