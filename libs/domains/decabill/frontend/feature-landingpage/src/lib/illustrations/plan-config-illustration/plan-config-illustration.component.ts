import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import {
  LANDING_PRICE_EN,
  LandingCurrencyService,
  LandingPricePipe,
  SharedAppIllustrationComponent,
} from '@forepath/shared/frontend/feature-landingpage';
import {
  FpcBadgeComponent,
  FpcButtonComponent,
  FpcFormControlComponent,
  FpcFormFieldComponent,
  FpcFormCheckComponent,
  FpcLaneHeaderComponent,
  FpcListComponent,
  FpcListItemComponent,
} from '@forepath/shared/frontend/ui-components';
import { currencyMinorUnits } from '@forepath/shared/shared/util-currency';

/** "Built for how you sell" scene: editing a service plan with pricing, billing rules and meters. */
@Component({
  selector: 'framework-portal-plan-config-illustration',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    SharedAppIllustrationComponent,
    LandingPricePipe,
    FpcBadgeComponent,
    FpcButtonComponent,
    FpcFormControlComponent,
    FpcFormFieldComponent,
    FpcFormCheckComponent,
    FpcLaneHeaderComponent,
    FpcListComponent,
    FpcListItemComponent,
  ],
  templateUrl: './plan-config-illustration.component.html',
  styleUrl: './plan-config-illustration.component.scss',
})
export class PlanConfigIllustrationComponent {
  /** English mock screen: `€1,240.00` on every page language, converted into the visitor's currency. */
  protected readonly enPrice = LANDING_PRICE_EN;

  private readonly landingCurrency = inject(LandingCurrencyService);

  /** Net base price of the edited plan (EUR 49.00) in the visitor's currency, without a symbol as in the form. */
  protected readonly basePrice = computed(() => {
    const converted = this.landingCurrency.convert(49);

    return converted === null ? '49.00' : converted.toFixed(currencyMinorUnits(this.landingCurrency.currency()));
  });

  readonly label = input.required<string>();

  protected readonly plans = [
    { name: 'Managed hosting S', price: 29, per: 'month', active: false },
    { name: 'Managed hosting M', price: 49, per: 'month', active: true },
    { name: 'Managed hosting L', price: 89, per: 'month', active: false },
    { name: 'Website care', price: 390, per: 'month', active: false },
  ];

  protected readonly meters = [
    { name: 'Traffic', included: '1 TB included', price: 1, per: 'TB' },
    { name: 'Backup storage', included: '50 GB included', price: 0.05, per: 'GB' },
    { name: 'Support hours', included: '1 hour included', price: 95, per: 'hour' },
  ];
}
