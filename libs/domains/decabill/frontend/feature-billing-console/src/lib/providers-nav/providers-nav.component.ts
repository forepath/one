import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { type FpcSectionTab, FpcSectionTabsComponent } from '@forepath/shared/frontend/ui-components';

export type ProvidersSection = 'plans' | 'dns';

/** Section tabs of Administration → Providers: provisioning providers of plans and DNS zones. */
@Component({
  selector: 'framework-providers-nav',
  standalone: true,
  imports: [FpcSectionTabsComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './providers-nav.component.html',
})
export class ProvidersNavComponent {
  readonly active = input.required<ProvidersSection>();

  protected readonly tabs: readonly FpcSectionTab[] = [
    {
      id: 'plans',
      label: $localize`:@@featureProvidersNav-plans:Plans`,
      link: '/administration/service-types',
      icon: 'box',
    },
    { id: 'dns', label: $localize`:@@featureProvidersNav-dns:DNS`, link: '/administration/dns-zones', icon: 'globe2' },
  ];
}
