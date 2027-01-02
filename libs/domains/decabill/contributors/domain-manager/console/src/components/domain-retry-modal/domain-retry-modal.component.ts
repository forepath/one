import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  input,
  model,
  output,
  signal,
  untracked,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import {
  FpcAlertComponent,
  FpcButtonComponent,
  FpcFormControlComponent,
  FpcFormFieldComponent,
  FpcItemCardComponent,
  FpcModalComponent,
  FpcModalFooterDirective,
} from '@forepath/shared/frontend/ui-components';

import { DOMAIN_RETRY_LABEL } from '../../labels/domain-manager.labels';
import type { DomainContact, DomainRetryInput, RegisteredDomain } from '../../types/domain-manager.types';

/** Sends a refused order again, with another owner or transfer code. */
@Component({
  selector: 'decabill-domain-retry-modal',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FormsModule,
    FpcAlertComponent,
    FpcButtonComponent,
    FpcFormControlComponent,
    FpcFormFieldComponent,
    FpcItemCardComponent,
    FpcModalComponent,
    FpcModalFooterDirective,
  ],
  templateUrl: './domain-retry-modal.component.html',
})
export class DomainRetryModalComponent {
  readonly open = model(false);
  readonly domain = input.required<RegisteredDomain>();
  /** Contacts of the domain's customer. */
  readonly contacts = input.required<DomainContact[]>();
  readonly busy = input(false);
  readonly error = input<string | null>(null);

  readonly submitted = output<DomainRetryInput>();

  readonly title = DOMAIN_RETRY_LABEL;
  readonly authCode = signal('');
  readonly owner = signal('');
  readonly valid = computed(() => this.domain().action !== 'transfer' || !!this.authCode().trim());

  constructor() {
    effect(() => {
      if (this.open()) untracked(() => this.reset());
    });
  }

  submit(): void {
    if (!this.valid()) return;

    const authCode = this.authCode().trim();
    const ownerContactId = this.owner();

    this.submitted.emit({ ...(authCode ? { authCode } : {}), ...(ownerContactId ? { ownerContactId } : {}) });
  }

  private reset(): void {
    this.authCode.set('');
    this.owner.set(this.domain().contacts.owner ?? '');
  }
}
