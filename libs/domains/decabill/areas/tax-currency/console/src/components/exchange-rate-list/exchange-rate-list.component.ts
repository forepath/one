import { ChangeDetectionStrategy, Component, computed, inject, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import type { ExchangeRate } from '@decabill/tax-currency-api';
import { CurrencySelectComponent } from '@forepath/decabill/frontend/ui-currency';
import { dbCopyIdItem } from '@forepath/decabill/frontend/ui-texts';
import {
  FpcBadgeComponent,
  FpcButtonComponent,
  fpcCopyText,
  FpcDataTableComponent,
  FpcEmptyStateComponent,
  FpcFormControlComponent,
  FpcFormFieldComponent,
  type FpcMenuItem,
  fpcServerPaging,
  FpcTableCellDirective,
} from '@forepath/shared/frontend/ui-components';
import { normalizeCurrency } from '@forepath/shared/shared/util-currency';

import { EXCHANGE_RATE_COLUMNS } from '../../constants/exchange-rate-columns.constants';
import { describeRateSource } from '../../labels/exchange-rate.labels';
import { ExchangeRatesFacade } from '../../state/exchange-rates/exchange-rates.facade';
import { createRateSearch } from '../../utils/exchange-rate.utils';

/** All stored rates. Only tenants that may change them see the buttons. */
@Component({
  selector: 'decabill-exchange-rate-list',
  imports: [
    CurrencySelectComponent,
    FormsModule,
    FpcBadgeComponent,
    FpcButtonComponent,
    FpcDataTableComponent,
    FpcEmptyStateComponent,
    FpcFormControlComponent,
    FpcFormFieldComponent,
    FpcTableCellDirective,
  ],
  templateUrl: './exchange-rate-list.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'd-flex flex-column flex-grow-1 min-h-0' },
})
export class ExchangeRateListComponent {
  protected readonly facade = inject(ExchangeRatesFacade);

  /** Someone wants to set a rate. */
  readonly added = output();

  protected readonly title = $localize`:@@tax-currency-title:Exchange rates`;
  protected readonly searchPlaceholder = $localize`:@@tax-currency-searchPlaceholder:Search currency, source or date`;
  protected readonly setRateLabel = $localize`:@@tax-currency-setRate:Set rate`;
  protected readonly fetchLabel = $localize`:@@tax-currency-fetchEcb:Fetch ECB rates`;

  protected readonly columns = EXCHANGE_RATE_COLUMNS;
  protected readonly describeSource = describeRateSource;
  protected readonly canEdit = computed(() => this.facade.overview()?.canEdit === true);
  protected readonly isBusy = computed(() => this.facade.isSaving() || this.facade.isFetching());

  protected readonly filtersOpen = signal(false);
  private readonly filters = { currency: signal<string>(''), from: signal<string>(''), to: signal<string>('') };
  protected readonly paging = fpcServerPaging(
    ({ search, page, pageSize }) =>
      this.facade.loadRates({
        ...createRateSearch(search),
        currency: normalizeCurrency(this.filters.currency(), '') || undefined,
        from: this.filters.from() || undefined,
        to: this.filters.to() || undefined,
        limit: pageSize,
        offset: (page - 1) * pageSize,
      }),
    { fields: this.filters, filtersOpen: this.filtersOpen, url: 'fx-' },
  );

  protected readonly rowMenu = (): FpcMenuItem[] => [dbCopyIdItem()];

  protected reload(): void {
    this.facade.loadOverview();
    this.paging.reload();
  }

  protected runAction(rate: ExchangeRate, action: string): void {
    if (action === 'copy-id') fpcCopyText(rate.id);
  }
}
