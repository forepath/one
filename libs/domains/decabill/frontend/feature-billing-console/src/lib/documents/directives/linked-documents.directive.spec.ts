import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { LINKED_DOCUMENTS } from '@forepath/decabill/frontend/util-contributor-host';

import { LinkedDocumentsDirective } from './linked-documents.directive';

@Component({
  selector: 'framework-test-part',
  template: '{{ shown() }}',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class TestPartComponent {
  readonly linkType = input<unknown>();
  readonly targetId = input<unknown>();
  readonly hostModalOpen = input<unknown>();
  readonly nested = input<unknown>();

  shown(): string {
    return JSON.stringify([this.linkType(), this.targetId(), this.hostModalOpen(), this.nested()]);
  }
}

@Component({
  selector: 'framework-test-page',
  imports: [LinkedDocumentsDirective],
  template: `<ng-container frameworkLinkedDocuments linkType="offer" [targetId]="value" [nested]="false" />`,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class TestPageComponent {
  readonly value = 'o1';
}

describe('LinkedDocumentsDirective', () => {
  it('shows the part of the documents area with its inputs', () => {
    TestBed.configureTestingModule({ providers: [{ provide: LINKED_DOCUMENTS, useValue: TestPartComponent }] });
    const fixture = TestBed.createComponent(TestPageComponent);

    fixture.detectChanges();

    expect(JSON.parse((fixture.nativeElement as HTMLElement).textContent ?? '')).toEqual(['offer', 'o1', null, false]);
  });
});
