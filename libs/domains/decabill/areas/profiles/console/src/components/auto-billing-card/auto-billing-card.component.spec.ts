import { type ComponentFixture, fakeAsync, TestBed, tick } from '@angular/core/testing';
import type { PaymentSetupReturn } from '@forepath/decabill/frontend/util-contributor-host';
import { BehaviorSubject, of } from 'rxjs';

import { PAYMENT_CONFIRMATION_INTERVAL } from '../../constants/payment-confirmation.constants';
import { CustomerProfileFacade } from '../../state/customer-profile/customer-profile.facade';

import { AutoBillingCardComponent } from './auto-billing-card.component';

describe('AutoBillingCardComponent', () => {
  const profile$ = new BehaviorSubject<object>({});
  const facade = {
    getCustomerProfile$: () => profile$,
    getCustomerProfileUpdating$: () => of(false),
    loadCustomerProfile: jest.fn(),
    setupAutoBilling: jest.fn(),
    enableAutoBilling: jest.fn(),
    disableAutoBilling: jest.fn(),
  };
  let fixture: ComponentFixture<AutoBillingCardComponent>;
  const text = (): string => (fixture.nativeElement as HTMLElement).textContent ?? '';

  function open(setup: PaymentSetupReturn | null = null): void {
    fixture = TestBed.createComponent(AutoBillingCardComponent);
    fixture.componentRef.setInput('setup', setup);
    fixture.detectChanges();
  }

  function click(label: string): void {
    const buttons = [...(fixture.nativeElement as HTMLElement).querySelectorAll('button')];

    buttons.find(({ textContent }) => textContent?.includes(label))?.click();
  }

  beforeEach(() => {
    jest.clearAllMocks();
    profile$.next({});
    TestBed.configureTestingModule({
      imports: [AutoBillingCardComponent],
      providers: [{ provide: CustomerProfileFacade, useValue: facade }],
    });
  });

  it('can only be switched on with a payment method', () => {
    open();
    click('Enable auto-billing');
    expect(facade.enableAutoBilling).not.toHaveBeenCalled();

    profile$.next({ hasPaymentMethodOnFile: true });
    fixture.detectChanges();
    expect(text()).toContain('On file');
    click('Enable auto-billing');
    expect(facade.enableAutoBilling).toHaveBeenCalledTimes(1);
  });

  it('can be switched off', () => {
    profile$.next({ hasPaymentMethodOnFile: true, autoBillingEnabled: true });
    open();
    click('Disable auto-billing');
    expect(facade.disableAutoBilling).toHaveBeenCalledTimes(1);
  });

  it('asks until the payment provider has confirmed', fakeAsync(() => {
    open({ isCanceled: false });
    expect(text()).toContain('Waiting for confirmation');
    expect(facade.loadCustomerProfile).toHaveBeenCalledTimes(1);

    tick(PAYMENT_CONFIRMATION_INTERVAL);
    expect(facade.loadCustomerProfile).toHaveBeenCalledTimes(2);

    profile$.next({ hasPaymentMethodOnFile: true });
    tick(PAYMENT_CONFIRMATION_INTERVAL * 3);
    fixture.detectChanges();
    expect(facade.loadCustomerProfile).toHaveBeenCalledTimes(2);
    expect(text()).toContain('Payment method confirmed');
  }));

  it('says that the setup was canceled until a new one starts', () => {
    open({ isCanceled: true });
    expect(text()).toContain('setup was canceled');
    expect(facade.loadCustomerProfile).not.toHaveBeenCalled();

    click('Add payment method');
    fixture.detectChanges();
    expect(facade.setupAutoBilling).toHaveBeenCalledTimes(1);
    expect(text()).not.toContain('setup was canceled');
  });
});
