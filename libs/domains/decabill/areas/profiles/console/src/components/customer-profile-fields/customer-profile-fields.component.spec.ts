import { ChangeDetectionStrategy, Component, input, model, signal } from '@angular/core';
import { type ComponentFixture, TestBed } from '@angular/core/testing';
import {
  CONSOLE_CAPABILITIES,
  COUNTRIES,
  NOTIFICATION_ROUTING_FIELDS,
} from '@forepath/decabill/frontend/util-contributor-host';

import { CustomerProfileFieldsComponent } from './customer-profile-fields.component';

@Component({ selector: 'decabill-test-part', template: '', changeDetection: ChangeDetectionStrategy.OnPush })
class TestPartComponent {
  readonly prefix = input<unknown>();
  readonly disabled = input<unknown>();
  readonly routing = model<unknown>();
}

describe('CustomerProfileFieldsComponent', () => {
  const isPostalDeliveryAvailable = signal(true);
  let fixture: ComponentFixture<CustomerProfileFieldsComponent>;
  const find = <T extends Element>(selector: string): T | null =>
    (fixture.nativeElement as HTMLElement).querySelector<T>(selector);

  beforeEach(() => {
    isPostalDeliveryAvailable.set(true);
    TestBed.configureTestingModule({
      providers: [
        { provide: COUNTRIES, useValue: [{ code: 'DE', name: 'Germany' }] },
        { provide: NOTIFICATION_ROUTING_FIELDS, useValue: TestPartComponent },
        {
          provide: CONSOLE_CAPABILITIES,
          useValue: {
            einvoiceFormats: signal([{ format: 'xrechnung-cii', label: 'XRechnung 3.0 (CII)' }]),
            einvoiceDefaultFormat: signal('factur-x-en16931'),
            isPostalDeliveryAvailable,
          },
        },
      ],
    });
    fixture = TestBed.createComponent(CustomerProfileFieldsComponent);
    fixture.componentRef.setInput('form', { lastName: '', vatIdValidationStatus: 'valid', einvoiceEndpoint: 'x' });
    fixture.componentRef.setInput('prefix', 'edit');
    fixture.componentRef.setInput('routing', {});
    fixture.detectChanges();
  });

  it('writes what is typed into the form of the page', async () => {
    await fixture.whenStable();

    const field = find<HTMLInputElement>('#editLastName');

    field!.value = 'Lovelace';
    field!.dispatchEvent(new Event('input'));

    expect(fixture.componentInstance.form().lastName).toBe('Lovelace');
  });

  it('offers letters only when they can be sent, and the formats of the server', () => {
    expect(find('decabill-delivery-preference-field')).not.toBeNull();
    expect((fixture.nativeElement as HTMLElement).textContent).toContain('XRechnung 3.0 (CII)');

    isPostalDeliveryAvailable.set(false);
    fixture.detectChanges();
    expect(find('decabill-delivery-preference-field')).toBeNull();
  });

  it('shows the check of the VAT ID only for a stored customer', () => {
    expect(find('#editVatIdValidation')).not.toBeNull();
    fixture.componentRef.setInput('prefix', 'create');
    fixture.detectChanges();
    expect(find('[data-testid="vat-id-validation-icon"]')).toBeNull();
  });
});
