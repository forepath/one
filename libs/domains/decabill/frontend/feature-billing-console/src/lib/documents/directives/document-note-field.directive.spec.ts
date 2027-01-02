import { ChangeDetectionStrategy, Component, EventEmitter, Input, Output, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { DOCUMENT_NOTE_FIELD } from '@forepath/decabill/frontend/util-contributor-host';

import { DocumentNoteFieldDirective } from './document-note-field.directive';

@Component({
  selector: 'framework-test-field',
  template: '{{ controlId }} {{ label }} {{ value }}',
  changeDetection: ChangeDetectionStrategy.Eager,
})
class TestFieldComponent {
  static shown: TestFieldComponent;

  @Input() controlId = '';
  @Input() label = 'Own label';
  @Input() value = '';
  @Output() readonly valueChange = new EventEmitter<string>();

  constructor() {
    TestFieldComponent.shown = this;
  }
}

@Component({
  selector: 'framework-test-page',
  imports: [DocumentNoteFieldDirective],
  template: `<ng-container frameworkDocumentNoteField controlId="note" [(value)]="note" />`,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class TestPageComponent {
  readonly note = signal('Before');
}

describe('DocumentNoteFieldDirective', () => {
  it('keeps the label of the field and passes changes on', () => {
    TestBed.configureTestingModule({ providers: [{ provide: DOCUMENT_NOTE_FIELD, useValue: TestFieldComponent }] });
    const fixture = TestBed.createComponent(TestPageComponent);

    fixture.detectChanges();
    expect((fixture.nativeElement as HTMLElement).textContent).toContain('note Own label Before');

    TestFieldComponent.shown.valueChange.emit('After');
    expect(fixture.componentInstance.note()).toBe('After');
  });
});
