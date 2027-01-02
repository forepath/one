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

import { DOMAIN_CHANGE_NAMESERVERS_LABEL } from '../../labels/domain-manager.labels';
import type { RegisteredDomain } from '../../types/domain-manager.types';
import { canUseDomainZone, usesDomainZone } from '../../utils/domain-details.utils';
import { areNameserversValid, parseNameservers } from '../../utils/domain-nameservers.utils';

/** Sets other nameservers, or goes back to the DNS zone here. */
@Component({
  selector: 'decabill-domain-nameservers-modal',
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
  templateUrl: './domain-nameservers-modal.component.html',
})
export class DomainNameserversModalComponent {
  readonly open = model(false);
  readonly domain = input.required<RegisteredDomain>();
  readonly busy = input(false);
  readonly error = input<string | null>(null);

  readonly submitted = output<string[]>();
  readonly zoneRequested = output<void>();

  readonly title = DOMAIN_CHANGE_NAMESERVERS_LABEL;
  readonly text = signal('');
  readonly canUseZone = computed(() => canUseDomainZone(this.domain()));
  private readonly nameservers = computed(() => parseNameservers(this.text()));
  readonly valid = computed(() => areNameserversValid(this.nameservers()));

  constructor() {
    effect(() => {
      if (this.open()) untracked(() => this.reset());
    });
  }

  submit(): void {
    if (this.valid()) this.submitted.emit(this.nameservers());
  }

  private reset(): void {
    const domain = this.domain();

    this.text.set(usesDomainZone(domain) ? '' : domain.nameservers.join('\n'));
  }
}
