import { ChangeDetectionStrategy, Component, computed, effect, input, model, output, signal } from '@angular/core';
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

import { EMPTY_DS_FORM } from '../../constants/domain-manager.constants';
import type { DomainDsForm, DomainDsRecord } from '../../types/domain-manager.types';
import { parseDsRecord } from '../../utils/domain-dnssec.utils';

/** Takes the key of a zone that is signed at other nameservers. */
@Component({
  selector: 'decabill-domain-dnssec-modal',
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
  templateUrl: './domain-dnssec-modal.component.html',
})
export class DomainDnssecModalComponent {
  readonly open = model(false);
  readonly busy = input(false);
  readonly error = input<string | null>(null);

  readonly submitted = output<DomainDsRecord>();

  readonly title = $localize`:@@domain-manager-dnssecTitle:Set up DNSSEC`;
  readonly form = signal<DomainDsForm>(EMPTY_DS_FORM);
  readonly record = computed(() => parseDsRecord(this.form()));

  constructor() {
    effect(() => {
      if (this.open()) this.form.set(EMPTY_DS_FORM);
    });
  }

  set(change: Partial<DomainDsForm>): void {
    this.form.update((form) => ({ ...form, ...change }));
  }

  submit(): void {
    const record = this.record();

    if (record) this.submitted.emit(record);
  }
}
