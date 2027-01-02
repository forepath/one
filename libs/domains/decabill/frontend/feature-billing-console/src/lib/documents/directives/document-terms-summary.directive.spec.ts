import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { DOCUMENT_TERMS_SUMMARY } from '@forepath/decabill/frontend/util-contributor-host';

import { DocumentTermsSummaryDirective } from './document-terms-summary.directive';

@Component({
  selector: 'framework-test-part',
  template: '{{ shown() }}',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class TestPartComponent {
  readonly terms = input<unknown>();
  readonly layout = input<unknown>();

  shown(): string {
    return JSON.stringify([this.terms(), this.layout()]);
  }
}

@Component({
  selector: 'framework-test-page',
  imports: [DocumentTermsSummaryDirective],
  template: `<ng-container frameworkDocumentTermsSummary [terms]="value" layout="inline" />`,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class TestPageComponent {
  readonly value = { paymentDueDays: 3 };
}

describe('DocumentTermsSummaryDirective', () => {
  it('shows the part of the documents area with its inputs', () => {
    TestBed.configureTestingModule({ providers: [{ provide: DOCUMENT_TERMS_SUMMARY, useValue: TestPartComponent }] });
    const fixture = TestBed.createComponent(TestPageComponent);

    fixture.detectChanges();

    expect(JSON.parse((fixture.nativeElement as HTMLElement).textContent ?? '')).toEqual([
      { paymentDueDays: 3 },
      'inline',
    ]);
  });
});
