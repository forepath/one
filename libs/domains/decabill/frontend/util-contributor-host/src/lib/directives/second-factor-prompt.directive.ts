import {
  Directive,
  inject,
  input,
  inputBinding,
  model,
  type ModelSignal,
  type OnInit,
  output,
  outputBinding,
  twoWayBinding,
  ViewContainerRef,
} from '@angular/core';

import { SECOND_FACTOR } from '../constants/host-services.tokens';
import type { SecondFactorChallenge, SecondFactorMethod } from '../types/second-factor.types';

/**
 * Shows the console's prompt for a second factor: a field for a code, or the security key of the browser.
 * `<ng-container decabillSecondFactorPrompt idPrefix="share" [challenge]="challenge" [(method)]="method" [(code)]="code" (assertion)="confirm($event)" />`.
 */
@Directive({ selector: 'ng-container[decabillSecondFactorPrompt]' })
export class SecondFactorPromptDirective implements OnInit {
  private readonly component = inject(SECOND_FACTOR).component;
  private readonly container = inject(ViewContainerRef);

  /** Start of the ids of the fields. */
  readonly idPrefix = input.required<string>();
  readonly challenge = input.required<SecondFactorChallenge>();
  readonly disabled = input(false);
  // Written out, as the built library would lose `null` otherwise.
  readonly method: ModelSignal<SecondFactorMethod | null> = model<SecondFactorMethod | null>(null);
  readonly code = model('');
  /** Answer of a security key, only passed on. */
  readonly assertion = output<object>();

  ngOnInit(): void {
    this.container.createComponent(this.component, {
      bindings: [
        inputBinding('idPrefix', this.idPrefix),
        inputBinding('methods', () => this.challenge().methods),
        inputBinding('webauthnOptions', () => this.challenge().webauthn),
        inputBinding('autoStart', () => true),
        inputBinding('disabled', this.disabled),
        twoWayBinding('method', this.method),
        twoWayBinding('code', this.code),
        outputBinding<object>('assertion', (assertion) => this.assertion.emit(assertion)),
      ],
    });
  }
}
