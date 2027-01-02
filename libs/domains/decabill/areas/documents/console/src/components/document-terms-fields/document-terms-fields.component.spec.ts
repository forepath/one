import { TestBed } from '@angular/core/testing';
import { emptyDocumentTermsForm } from '@decabill/documents-api';

import { DocumentTermsFieldsComponent } from './document-terms-fields.component';

describe('DocumentTermsFieldsComponent', () => {
  function create(form: object, inputs: Record<string, unknown> = {}) {
    const fixture = TestBed.createComponent(DocumentTermsFieldsComponent);

    fixture.componentRef.setInput('form', { ...emptyDocumentTermsForm(), ...form });

    for (const [name, value] of Object.entries(inputs)) fixture.componentRef.setInput(name, value);

    fixture.detectChanges();

    return fixture;
  }

  it('asks for the place of an Incoterm and for the text of other terms', () => {
    expect(create({ deliveryTermsCode: 'DAP' }).componentInstance).toMatchObject({
      showPlace: true,
      showCustomText: false,
    });
    expect(create({ deliveryTermsCode: 'CUSTOM' }).componentInstance).toMatchObject({
      showPlace: false,
      showCustomText: true,
    });
  });

  it('says what applies when a field stays empty', () => {
    const own = create({}).componentInstance;
    const inherited = create({}, { inherited: { paymentDueDays: 30, deliveryTermsCode: null } }).componentInstance;

    expect(own.paymentDueDaysHint).toBe('Default if empty: plan or global');
    expect(own.inheritOptionLabel).toBe('Default (service plan or global setting)');
    expect(inherited.paymentDueDaysHint).toBe('Default if empty: 30 days');
    expect(inherited.inheritOptionLabel).toBe('Default: none');
  });

  it('can leave out the payment terms', () => {
    expect(create({}, { includePaymentTerms: false }).nativeElement.textContent).not.toContain('Payment terms');
  });
});
