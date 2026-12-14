import { ChangeDetectionStrategy, Component, inject, input } from '@angular/core';
import { Router } from '@angular/router';
import { FpcTabComponent, FpcTabGroupComponent } from '@forepath/shared/frontend/ui-components';

export type ProvidersSection = 'plans' | 'dns';

export const PROVIDERS_SECTION_LINKS: Record<ProvidersSection, string> = {
  plans: '/administration/service-types',
  dns: '/administration/dns-zones',
};

/** Section tabs of Administration → Providers: provisioning providers of plans and DNS zones. */
@Component({
  selector: 'framework-providers-nav',
  standalone: true,
  imports: [FpcTabGroupComponent, FpcTabComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './providers-nav.component.html',
})
export class ProvidersNavComponent {
  readonly active = input.required<ProvidersSection>();

  private readonly router = inject(Router);

  navigate(id: string | null): void {
    const section = id as ProvidersSection | null;

    if (section && section !== this.active() && PROVIDERS_SECTION_LINKS[section]) {
      void this.router.navigateByUrl(PROVIDERS_SECTION_LINKS[section]);
    }
  }
}
