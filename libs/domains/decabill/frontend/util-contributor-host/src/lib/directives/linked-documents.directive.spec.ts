import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { LINKED_DOCUMENTS } from '../constants/document-fields.tokens';

import { LinkedDocumentsDirective } from './linked-documents.directive';

@Component({
  selector: 'decabill-test-part',
  template: '<button type="button">{{ linkType() }} {{ targetId() }} {{ nested() }}</button>',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class TestPartComponent {
  readonly linkType = input<unknown>();
  readonly targetId = input<unknown>();
  readonly hostModalOpen = input<unknown>();
  readonly nested = input<unknown>();
}

@Component({
  selector: 'decabill-test-page',
  imports: [LinkedDocumentsDirective],
  template: `<ng-container
    decabillLinkedDocuments
    [linkType]="'customer_profile'"
    [targetId]="'p1'"
    [nested]="false"
  />`,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class TestPageComponent {}

describe('LinkedDocumentsDirective', () => {
  it('shows the part of the console', () => {
    TestBed.configureTestingModule({
      imports: [TestPageComponent],
      providers: [{ provide: LINKED_DOCUMENTS, useValue: TestPartComponent }],
    });

    const fixture = TestBed.createComponent(TestPageComponent);

    fixture.detectChanges();

    const part = (fixture.nativeElement as HTMLElement).querySelector('button')!;

    expect(part.textContent?.trim()).toBe('customer_profile p1 false');
  });
});
