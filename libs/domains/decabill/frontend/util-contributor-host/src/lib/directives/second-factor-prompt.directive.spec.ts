import { ChangeDetectionStrategy, Component, input, model, output, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { SECOND_FACTOR } from '../constants/host-services.tokens';
import type { SecondFactorChallenge, SecondFactorMethod } from '../types/second-factor.types';

import { SecondFactorPromptDirective } from './second-factor-prompt.directive';

@Component({
  selector: 'decabill-test-prompt',
  template: `<button [id]="idPrefix()" [disabled]="disabled()" (click)="answer()">{{ methods().join() }}</button>`,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class TestPromptComponent {
  readonly idPrefix = input('');
  readonly methods = input<SecondFactorMethod[]>([]);
  readonly webauthnOptions = input<object | null>(null);
  readonly autoStart = input(false);
  readonly disabled = input(false);
  readonly method = model<SecondFactorMethod | null>(null);
  readonly code = model('');
  readonly assertion = output<object>();

  answer(): void {
    this.method.set('totp');
    this.code.set('123456');
    this.assertion.emit({ autoStart: this.autoStart(), options: this.webauthnOptions() });
  }
}

@Component({
  selector: 'decabill-test-form',
  imports: [SecondFactorPromptDirective],
  template: `<ng-container
    decabillSecondFactorPrompt
    idPrefix="share"
    [challenge]="challenge()"
    [disabled]="busy()"
    [(method)]="method"
    [(code)]="code"
    (assertion)="assertion.set($event)"
  />`,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class TestFormComponent {
  readonly challenge = signal<SecondFactorChallenge>({
    code: 'STEP_UP_2FA_REQUIRED',
    method: 'totp',
    methods: ['totp', 'email'],
    webauthn: { challenge: 'x' },
  });
  readonly busy = signal(false);
  readonly method = signal<SecondFactorMethod | null>(null);
  readonly code = signal('');
  readonly assertion = signal<object | null>(null);
}

describe('SecondFactorPromptDirective', () => {
  it('shows the prompt of the console and passes the answer on', () => {
    TestBed.configureTestingModule({
      imports: [TestFormComponent],
      providers: [{ provide: SECOND_FACTOR, useValue: { component: TestPromptComponent } }],
    });

    const fixture = TestBed.createComponent(TestFormComponent);
    const form = fixture.componentInstance;

    fixture.detectChanges();

    const prompt = (fixture.nativeElement as HTMLElement).querySelector<HTMLButtonElement>('#share')!;

    expect(prompt.textContent).toBe('totp,email');
    prompt.click();
    expect([form.method(), form.code()]).toEqual(['totp', '123456']);
    expect(form.assertion()).toEqual({ autoStart: true, options: { challenge: 'x' } });

    form.busy.set(true);
    fixture.detectChanges();
    expect(prompt.disabled).toBe(true);
  });
});
