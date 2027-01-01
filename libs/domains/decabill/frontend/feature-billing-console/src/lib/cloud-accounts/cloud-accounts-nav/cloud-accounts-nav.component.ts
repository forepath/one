import { ChangeDetectionStrategy, Component, inject, input } from '@angular/core';
import { Router } from '@angular/router';
import { FpcTabComponent, FpcTabGroupComponent } from '@forepath/shared/frontend/ui-components';

export type CloudAccountsSection = 'cloud' | 'dns' | 'domains';

/**
 * Sections of the Cloud accounts page: server providers, DNS providers and domain registrars. All always show: accounts
 * can be set up before a plan allows using them.
 */
@Component({
  selector: 'framework-cloud-accounts-nav',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FpcTabComponent, FpcTabGroupComponent],
  templateUrl: './cloud-accounts-nav.component.html',
})
export class CloudAccountsNavComponent {
  private readonly router = inject(Router);

  readonly active = input.required<CloudAccountsSection>();

  navigate(section: string | null): void {
    if (!section || section === this.active()) return;

    void this.router.navigate(section === 'cloud' ? ['/cloud-accounts'] : ['/cloud-accounts', section]);
  }
}
