import { ChangeDetectionStrategy, Component, LOCALE_ID, afterNextRender, computed, inject } from '@angular/core';
import { FpcLanguageSwitcherComponent, type FpcLocaleOption } from '@forepath/shared/frontend/ui-components';

import { LandingCurrencyService } from './landing-currency.service';

/** Localized currency name (`US Dollar`); the code when the runtime does not know it. */
function currencyName(code: string, locale: string): string {
  try {
    return new Intl.DisplayNames([locale], { type: 'currency' }).of(code) ?? code;
  } catch {
    return code;
  }
}

/**
 * Price currency picker of the landing page footer, beside the language switcher and the same footer chip
 * (`fpc-language-switcher` with `appearance="footer"`): icon + the active currency code (`EUR`), named "Currency" for
 * assistive technology and as tooltip, like the language chip (globe + `English`). The menu lists EUR and
 * every currency with a current exchange rate (loaded in the browser after the first render). A choice converts all
 * prices on the page.
 */
@Component({
  selector: 'shared-landing-currency-toggle',
  standalone: true,
  imports: [FpcLanguageSwitcherComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'shared-landing-currency-toggle' },
  template: `
    <fpc-language-switcher
      appearance="footer"
      icon="bi-currency-exchange"
      [locales]="options()"
      [locale]="currencyService.currency()"
      [ariaLabel]="ariaLabel"
      [triggerLabel]="currencyService.currency()"
      (localeChange)="select($event)"
      data-testid="landing-currency-toggle"
    />
  `,
  styles: `
    :host {
      display: inline-flex;
      align-items: center;
    }
  `,
})
export class LandingCurrencyToggleComponent {
  protected readonly currencyService = inject(LandingCurrencyService);
  private readonly locale = inject(LOCALE_ID);

  protected readonly ariaLabel = $localize`:@@sharedFeatureLandingpageCurrency-toggleAriaLabel:Currency`;

  /** Menu rows: `Euro (EUR)`, `US Dollar (USD)`; the bare code when the runtime has no name for it. */
  protected readonly options = computed<FpcLocaleOption[]>(() =>
    this.currencyService.options().map((code) => {
      const name = currencyName(code, this.locale);

      return { code, label: name === code ? code : `${name} (${code})` };
    }),
  );

  constructor() {
    // Browser only: prerendered pages stay in EUR, the rates arrive after hydration.
    afterNextRender(() => this.currencyService.loadRates());
  }

  select(code: string | null): void {
    if (code) {
      this.currencyService.select(code);
    }
  }
}
