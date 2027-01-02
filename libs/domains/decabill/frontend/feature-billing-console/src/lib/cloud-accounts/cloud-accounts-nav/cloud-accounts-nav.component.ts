import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { type FpcSectionTab, FpcSectionTabsComponent } from '@forepath/shared/frontend/ui-components';

export type CloudAccountsSection = 'cloud' | 'dns' | 'domains';

/**
 * Sections of the Cloud accounts page: server providers, DNS providers and domain registrars. All always show: accounts
 * can be set up before a plan allows using them.
 */
@Component({
  selector: 'framework-cloud-accounts-nav',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FpcSectionTabsComponent],
  templateUrl: './cloud-accounts-nav.component.html',
})
export class CloudAccountsNavComponent {
  readonly active = input.required<CloudAccountsSection>();

  protected readonly tabs: readonly FpcSectionTab[] = [
    { id: 'cloud', label: $localize`:@@featureCloudAccounts-navCloud:Cloud`, link: '/cloud-accounts' },
    { id: 'dns', label: $localize`:@@featureCloudAccounts-navDns:DNS`, link: '/cloud-accounts/dns' },
    { id: 'domains', label: $localize`:@@featureCloudAccounts-navDomains:Domains`, link: '/cloud-accounts/domains' },
  ];
}
