import { ChangeDetectionStrategy, Component, input, model, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { REFERENCE_FIELDS } from '../constants/profile-fields.tokens';

import { ReferenceFieldsDirective } from './reference-fields.directive';

@Component({
  selector: 'decabill-test-part',
  template:
    '<button type="button" (click)="value.set(\'PO-2\')">{{ prefix() }} {{ disabled() }} {{ requireOrderReference() }} {{ suggestionScope() }} {{ value() }}</button>',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class TestPartComponent {
  readonly prefix = input<unknown>();
  readonly disabled = input<unknown>();
  readonly requireOrderReference = input<unknown>();
  readonly suggestionScope = input<unknown>();
  readonly value = model<unknown>();
}

@Component({
  selector: 'decabill-test-page',
  imports: [ReferenceFieldsDirective],
  template: `<ng-container
    decabillReferenceFields
    [prefix]="'refs'"
    [disabled]="true"
    [requireOrderReference]="true"
    [suggestionScope]="'own'"
    [(value)]="value"
  />`,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class TestPageComponent {
  readonly value = signal<never>('PO-1' as never);
}

describe('ReferenceFieldsDirective', () => {
  it('shows the part of the console and passes changes on', () => {
    TestBed.configureTestingModule({
      imports: [TestPageComponent],
      providers: [{ provide: REFERENCE_FIELDS, useValue: TestPartComponent }],
    });

    const fixture = TestBed.createComponent(TestPageComponent);

    fixture.detectChanges();

    const part = (fixture.nativeElement as HTMLElement).querySelector('button')!;

    expect(part.textContent?.trim()).toBe('refs true true own PO-1');
    part.click();
    expect(fixture.componentInstance.value()).toBe('PO-2');
  });
});
