import { TestBed } from '@angular/core/testing';
import { CustomerReferencesService } from '@forepath/decabill/frontend/data-access-billing-console';
import { of, throwError } from 'rxjs';

import { SubscriptionReferencesModalComponent } from './subscription-references-modal.component';

describe('SubscriptionReferencesModalComponent', () => {
  let service: { updateSubscriptionReferences: jest.Mock; list: jest.Mock };

  function create() {
    TestBed.configureTestingModule({
      imports: [SubscriptionReferencesModalComponent],
      providers: [{ provide: CustomerReferencesService, useValue: service }],
    });

    const fixture = TestBed.createComponent(SubscriptionReferencesModalComponent);

    fixture.componentRef.setInput('scope', { kind: 'customer' });
    fixture.componentRef.setInput('subscriptionId', 's1');
    fixture.componentRef.setInput('references', {
      orderReference: 'PO-1',
      orderDate: null,
      contractReference: null,
      projectReference: null,
      buyerReference: null,
    });
    fixture.componentInstance.open.set(true);
    fixture.detectChanges();

    return fixture;
  }

  beforeEach(() => {
    service = {
      updateSubscriptionReferences: jest.fn().mockReturnValue(of({ id: 's1' })),
      list: jest.fn().mockReturnValue(of({ items: [], total: 0 })),
    };
  });

  it('prefills the stored references and saves the changed set', () => {
    const fixture = create();
    const component = fixture.componentInstance;
    const saved = jest.fn();

    component.saved.subscribe(saved);
    expect(component.form().orderReference).toBe('PO-1');

    component.form.update((form) => ({ ...form, orderReference: 'PO-2026' }));
    component.save();

    expect(service.updateSubscriptionReferences).toHaveBeenCalledWith(
      { kind: 'customer' },
      's1',
      expect.objectContaining({ orderReference: 'PO-2026' }),
    );
    expect(saved).toHaveBeenCalledWith({ id: 's1' });
    expect(component.open()).toBe(false);
  });

  it('keeps the dialog open with the server error', () => {
    service.updateSubscriptionReferences.mockReturnValue(throwError(() => ({ error: { message: 'ended' } })));

    const component = create().componentInstance;

    component.save();

    expect(component.error()).toBe('ended');
    expect(component.open()).toBe(true);
  });
});
