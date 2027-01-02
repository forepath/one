import { ChangeDetectionStrategy, Component, input, model, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { REFERENCE_ORDER_FIELDS } from '../constants/profile-fields.tokens';

import { ReferenceOrderFieldsDirective } from './reference-order-fields.directive';

@Component({
  selector: 'decabill-test-part',
  template:
    '<button type="button" (click)="value.set(\'PO-2\')">{{ prefix() }} {{ disabled() }} {{ requireOrderReference() }} {{ suggestionScope() }} {{ value() }} {{ file() }}</button>',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class TestPartComponent {
  readonly prefix = input<unknown>();
  readonly disabled = input<unknown>();
  readonly requireOrderReference = input<unknown>();
  readonly suggestionScope = input<unknown>();
  readonly value = model<unknown>();
  readonly file = model<unknown>();
}

@Component({
  selector: 'decabill-test-page',
  imports: [ReferenceOrderFieldsDirective],
  template: `<ng-container
    decabillReferenceOrderFields
    [prefix]="'accept'"
    [disabled]="true"
    [requireOrderReference]="true"
    [suggestionScope]="'own'"
    [(value)]="value"
    [(file)]="file"
  />`,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class TestPageComponent {
  readonly value = signal<never>('PO-1' as never);
  readonly file = signal<never>('a.pdf' as never);
}

describe('ReferenceOrderFieldsDirective', () => {
  it('shows the part of the console and passes changes on', () => {
    TestBed.configureTestingModule({
      imports: [TestPageComponent],
      providers: [{ provide: REFERENCE_ORDER_FIELDS, useValue: TestPartComponent }],
    });

    const fixture = TestBed.createComponent(TestPageComponent);

    fixture.detectChanges();

    const part = (fixture.nativeElement as HTMLElement).querySelector('button')!;

    expect(part.textContent?.trim()).toBe('accept true true own PO-1 a.pdf');
    part.click();
    expect(fixture.componentInstance.value()).toBe('PO-2');
  });
});
