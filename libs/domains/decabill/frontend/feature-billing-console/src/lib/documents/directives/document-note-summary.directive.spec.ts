import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { DOCUMENT_NOTE_SUMMARY } from '@forepath/decabill/frontend/util-contributor-host';

import { DocumentNoteSummaryDirective } from './document-note-summary.directive';

@Component({
  selector: 'framework-test-part',
  template: '{{ shown() }}',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class TestPartComponent {
  readonly note = input<unknown>();

  shown(): string {
    return JSON.stringify([this.note()]);
  }
}

@Component({
  selector: 'framework-test-page',
  imports: [DocumentNoteSummaryDirective],
  template: `<ng-container frameworkDocumentNoteSummary [note]="value" />`,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class TestPageComponent {
  readonly value = 'Thanks';
}

describe('DocumentNoteSummaryDirective', () => {
  it('shows the part of the documents area with its inputs', () => {
    TestBed.configureTestingModule({ providers: [{ provide: DOCUMENT_NOTE_SUMMARY, useValue: TestPartComponent }] });
    const fixture = TestBed.createComponent(TestPageComponent);

    fixture.detectChanges();

    expect(JSON.parse((fixture.nativeElement as HTMLElement).textContent ?? '')).toEqual(['Thanks']);
  });
});
