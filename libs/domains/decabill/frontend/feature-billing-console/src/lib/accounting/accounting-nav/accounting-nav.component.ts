import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { BillingCapabilitiesFacade } from '@forepath/decabill/frontend/data-access-billing-console';
import { type FpcSectionTab, FpcSectionTabsComponent } from '@forepath/shared/frontend/ui-components';

export type AccountingSection =
  | 'overview'
  | 'journal'
  | 'accounts'
  | 'banking'
  | 'open-items'
  | 'statements'
  | 'vat-returns'
  | 'assets';

/** Section tabs of the accounting pages; VAT returns and assets are entity-wide (global access only). */
@Component({
  selector: 'framework-accounting-nav',
  standalone: true,
  imports: [FpcSectionTabsComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './accounting-nav.component.html',
})
export class AccountingNavComponent {
  readonly active = input.required<AccountingSection>();

  private readonly capabilities = inject(BillingCapabilitiesFacade);
  private readonly accountingGlobalAccess = toSignal(this.capabilities.accountingGlobalAccess$, {
    initialValue: false,
  });

  readonly globalAccess = computed(() => this.accountingGlobalAccess() === true);

  protected readonly tabs = computed((): FpcSectionTab[] => [
    {
      id: 'overview',
      label: $localize`:@@featureAccountingNav-overview:Overview`,
      link: '/administration/accounting',
      icon: 'speedometer2',
    },
    {
      id: 'journal',
      label: $localize`:@@featureAccountingNav-journal:Journal`,
      link: '/administration/accounting/journal',
      icon: 'journal-text',
    },
    {
      id: 'accounts',
      label: $localize`:@@featureAccountingNav-accounts:Accounts`,
      link: '/administration/accounting/accounts',
      icon: 'list-ol',
    },
    {
      id: 'banking',
      label: $localize`:@@featureAccountingNav-banking:Banking`,
      link: '/administration/accounting/banking',
      icon: 'bank',
    },
    {
      id: 'open-items',
      label: $localize`:@@featureAccountingNav-openItems:Open items`,
      link: '/administration/accounting/open-items',
      icon: 'hourglass-split',
    },
    {
      id: 'statements',
      label: $localize`:@@featureAccountingNav-statements:Statements`,
      link: '/administration/accounting/statements',
      icon: 'file-earmark-bar-graph',
    },
    ...(this.globalAccess()
      ? [
          {
            id: 'vat-returns',
            label: $localize`:@@featureAccountingNav-vatReturns:VAT returns`,
            link: '/administration/accounting/vat-returns',
            icon: 'percent',
          },
          {
            id: 'assets',
            label: $localize`:@@featureAccountingNav-assets:Assets`,
            link: '/administration/accounting/assets',
            icon: 'pc-display',
          },
        ]
      : []),
  ]);
}
