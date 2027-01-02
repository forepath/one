import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { DOCUMENT_TERMS_FIELDS } from '@forepath/decabill/frontend/util-contributor-host';

import { DocumentTermsFieldsDirective } from './document-terms-fields.directive';

@Component({
  selector: 'framework-test-part',
  template: '{{ shown() }}',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class TestPartComponent {
  readonly form = input<unknown>();
  readonly idPrefix = input<unknown>();
  readonly disabled = input<unknown>();
  readonly inherited = input<unknown>();

  shown(): string {
    return JSON.stringify([this.form(), this.idPrefix(), this.disabled(), this.inherited()]);
  }
}

@Component({
  selector: 'framework-test-page',
  imports: [DocumentTermsFieldsDirective],
  template: `<ng-container frameworkDocumentTermsFields [form]="value" idPrefix="offer" [disabled]="true" />`,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class TestPageComponent {
  readonly value = { paymentDueDays: 3 } as never;
}

describe('DocumentTermsFieldsDirective', () => {
  it('shows the part of the documents area with its inputs', () => {
    TestBed.configureTestingModule({ providers: [{ provide: DOCUMENT_TERMS_FIELDS, useValue: TestPartComponent }] });
    const fixture = TestBed.createComponent(TestPageComponent);

    fixture.detectChanges();

    expect(JSON.parse((fixture.nativeElement as HTMLElement).textContent ?? '')).toEqual([
      { paymentDueDays: 3 },
      'offer',
      true,
      null,
    ]);
  });
});
