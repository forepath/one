import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { REFERENCE_SUMMARY } from '../constants/profile-fields.tokens';

import { ReferenceSummaryDirective } from './reference-summary.directive';

@Component({
  selector: 'decabill-test-part',
  template: '<button type="button">{{ references() }} {{ heading() }}</button>',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class TestPartComponent {
  readonly references = input<unknown>();
  readonly heading = input<unknown>();
}

@Component({
  selector: 'decabill-test-page',
  imports: [ReferenceSummaryDirective],
  template: `<ng-container decabillReferenceSummary [references]="'PO-1'" [heading]="'Ours'" />`,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class TestPageComponent {}

describe('ReferenceSummaryDirective', () => {
  it('shows the part of the console', () => {
    TestBed.configureTestingModule({
      imports: [TestPageComponent],
      providers: [{ provide: REFERENCE_SUMMARY, useValue: TestPartComponent }],
    });

    const fixture = TestBed.createComponent(TestPageComponent);

    fixture.detectChanges();

    const part = (fixture.nativeElement as HTMLElement).querySelector('button')!;

    expect(part.textContent?.trim()).toBe('PO-1 Ours');
  });
});
