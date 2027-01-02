import { ChangeDetectionStrategy, Component, input, model, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { OWN_PROFILE_DIALOG } from '../constants/profile-fields.tokens';
import type { PaymentSetupReturn } from '../types/payment-setup.types';

import { OwnProfileDialogDirective } from './own-profile-dialog.directive';

@Component({
  selector: 'decabill-test-dialog',
  template: '<button (click)="open.set(false)">{{ open() }} {{ paymentSetupReturn()?.isCanceled }}</button>',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class TestDialogComponent {
  readonly open = model(false);
  readonly paymentSetupReturn = input<PaymentSetupReturn | null>(null);
}

@Component({
  selector: 'decabill-test-page',
  imports: [OwnProfileDialogDirective],
  template: '<ng-container decabillOwnProfileDialog [(open)]="open" [paymentSetupReturn]="{ isCanceled: true }" />',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class TestPageComponent {
  readonly open = signal(true);
}

describe('OwnProfileDialogDirective', () => {
  it('opens the dialog and knows when it was closed', () => {
    TestBed.configureTestingModule({
      imports: [TestPageComponent],
      providers: [{ provide: OWN_PROFILE_DIALOG, useValue: TestDialogComponent }],
    });

    const fixture = TestBed.createComponent(TestPageComponent);

    fixture.detectChanges();

    const dialog = (fixture.nativeElement as HTMLElement).querySelector('button')!;

    expect(dialog.textContent).toBe('true true');
    dialog.click();
    expect(fixture.componentInstance.open()).toBe(false);
  });
});
