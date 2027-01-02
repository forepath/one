import { ChangeDetectionStrategy, Component, computed, effect, inject, model, signal, untracked } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { CurrencySelectComponent } from '@forepath/decabill/frontend/ui-currency';
import {
  FpcAlertComponent,
  FpcButtonComponent,
  FpcFormControlComponent,
  FpcFormFieldComponent,
  FpcItemCardComponent,
  FpcModalComponent,
  FpcModalFooterDirective,
} from '@forepath/shared/frontend/ui-components';
import { normalizeCurrency } from '@forepath/shared/shared/util-currency';
import { localDay } from '@forepath/shared/shared/util-iso-dates';

import { ExchangeRatesFacade } from '../../state/exchange-rates/exchange-rates.facade';
import { isValidRate } from '../../utils/exchange-rate.utils';

/** Sets the rate of a currency on one day by hand. It replaces an earlier manual rate of that day. */
@Component({
  selector: 'decabill-exchange-rate-modal',
  imports: [
    CurrencySelectComponent,
    FormsModule,
    FpcAlertComponent,
    FpcButtonComponent,
    FpcFormControlComponent,
    FpcFormFieldComponent,
    FpcItemCardComponent,
    FpcModalComponent,
    FpcModalFooterDirective,
  ],
  templateUrl: './exchange-rate-modal.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ExchangeRateModalComponent {
  protected readonly facade = inject(ExchangeRatesFacade);

  readonly open = model(false);

  protected readonly title = $localize`:@@tax-currency-setRate:Set rate`;
  protected readonly currency = signal('');
  protected readonly rateDate = signal(localDay());
  protected readonly rate = signal<number | string | null>(null);
  protected readonly isValid = computed(() =>
    isValidRate({ currency: this.currency(), rateDate: this.rateDate(), rate: this.rate() }),
  );

  constructor() {
    effect(() => {
      if (this.open()) untracked(() => this.reset());
    });

    let wasSaving = false;

    effect(() => {
      const isSaving = this.facade.isSaving();

      if (wasSaving && !isSaving && !untracked(this.facade.saveError)) this.open.set(false);

      wasSaving = isSaving;
    });
  }

  protected save(): void {
    if (!this.isValid() || this.facade.isSaving()) return;

    this.facade.setRate({
      currency: normalizeCurrency(this.currency(), ''),
      rateDate: this.rateDate(),
      rate: Number(this.rate()),
    });
  }

  private reset(): void {
    this.facade.openForm();
    this.currency.set('');
    this.rateDate.set(localDay());
    this.rate.set(null);
  }
}
