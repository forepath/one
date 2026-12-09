import { TestBed } from '@angular/core/testing';
import { PublicWithdrawalFacade } from '@forepath/decabill/frontend/data-access-billing-console';
import { ENVIRONMENT } from '@forepath/decabill/frontend/util-configuration';
import { BehaviorSubject, of } from 'rxjs';

import { PublicWithdrawalComponent } from './public-withdrawal.component';

describe('PublicWithdrawalComponent (subscription or article order)', () => {
  let facade: Record<string, unknown>;
  let step$: BehaviorSubject<string>;
  let component: PublicWithdrawalComponent;
  const fillPersonalDetails = () => {
    component.detailsForm.patchValue({
      customerName: ' Jane Doe ',
      email: 'jane@example.com',
      orderedOn: '2026-12-01',
    });
  };

  beforeEach(() => {
    step$ = new BehaviorSubject('details');
    facade = {
      requestId$: of('req-1'),
      confirmationToken$: of('token-1'),
      step$,
      resumed$: of(false),
      addressee$: of(null),
      addresseeLoading$: of(false),
      addresseeError$: of(null),
      loading$: of(false),
      verifying$: of(false),
      confirming$: of(false),
      error$: of(null),
      successMessage$: of(null),
      loadAddressee: jest.fn(),
      requestWithdrawal: jest.fn(),
      verifyCode: jest.fn(),
      confirmWithdrawal: jest.fn(),
      clearError: jest.fn(),
      clearSuccessMessage: jest.fn(),
    };
    TestBed.configureTestingModule({
      providers: [
        { provide: PublicWithdrawalFacade, useValue: facade },
        { provide: ENVIRONMENT, useValue: { billing: {} } },
      ],
    });
    component = TestBed.runInInjectionContext(() => new PublicWithdrawalComponent());
    component.ngOnInit();
  });

  it('withdraws a subscription by default and sends the subscription number', () => {
    expect(component.targetType()).toBe('subscription');

    component.detailsForm.patchValue({ subscriptionNumber: 'sub-000001' });
    fillPersonalDetails();
    component.onSubmitDetails();

    expect(facade['requestWithdrawal']).toHaveBeenCalledWith({
      targetType: 'subscription',
      subscriptionNumber: 'SUB-000001',
      customerName: 'Jane Doe',
      email: 'jane@example.com',
      company: undefined,
      orderedOn: '2026-12-01',
      receivedOn: undefined,
    });
  });

  it('switches to article orders: validates and sends the order number instead', () => {
    component.onTargetTypeSelect('article_order');
    fillPersonalDetails();

    expect(component.targetType()).toBe('article_order');
    expect(component.detailsForm.get('subscriptionNumber')?.disabled).toBe(true);

    component.detailsForm.patchValue({ orderNumber: 'SUB-000001' });
    component.onSubmitDetails();
    expect(facade['requestWithdrawal']).not.toHaveBeenCalled();
    expect(component.detailsForm.get('orderNumber')?.errors?.['pattern']).toBeTruthy();

    component.detailsForm.patchValue({ orderNumber: ' ord-2026-00001 ' });
    component.onSubmitDetails();
    expect(facade['requestWithdrawal']).toHaveBeenCalledWith(
      expect.objectContaining({ targetType: 'article_order', orderNumber: 'ORD-2026-00001' }),
    );
    expect((facade['requestWithdrawal'] as jest.Mock).mock.calls[0][0]).not.toHaveProperty('subscriptionNumber');
  });

  it('switching back to subscriptions requires the subscription number again', () => {
    component.onTargetTypeSelect('article_order');
    component.onTargetTypeSelect('subscription');
    fillPersonalDetails();
    component.onSubmitDetails();

    expect(component.detailsForm.get('orderNumber')?.disabled).toBe(true);
    expect(component.detailsForm.get('subscriptionNumber')?.errors?.['required']).toBeTruthy();
    expect(facade['requestWithdrawal']).not.toHaveBeenCalled();
  });

  it('adapts the acknowledgement text to the target type', () => {
    expect(component.subscriptionAcknowledgeLabel).toContain('subscription');
    expect(component.articleOrderAcknowledgeLabel).toContain('order of goods');
  });

  it('keeps the code and acknowledge steps for article orders', () => {
    component.onTargetTypeSelect('article_order');

    component.codeForm.setValue({ code: 'ABC123' });
    component.onSubmitCode();
    expect(facade['verifyCode']).toHaveBeenCalledWith({ requestId: 'req-1', code: 'ABC123' });

    step$.next('acknowledge');
    component.acknowledgeForm.setValue({ acknowledgeWithdrawal: true });
    component.onSubmitAcknowledge();
    expect(facade['confirmWithdrawal']).toHaveBeenCalledWith({
      requestId: 'req-1',
      acknowledgeWithdrawal: true,
      confirmationToken: 'token-1',
    });
    // The type selection survives the later steps (texts of the acknowledge step).
    expect(component.targetType()).toBe('article_order');
  });
});
