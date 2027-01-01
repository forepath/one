import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { type FpcSectionTab, FpcSectionTabsComponent } from '@forepath/shared/frontend/ui-components';

export type ShipmentsSection = 'shipments' | 'zones';

/** Section tabs of the shipments pages (like the inventory sections): shipments and shipping zones. */
@Component({
  selector: 'framework-shipments-nav',
  standalone: true,
  imports: [FpcSectionTabsComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './shipments-nav.component.html',
})
export class ShipmentsNavComponent {
  readonly active = input.required<ShipmentsSection>();

  protected readonly tabs: readonly FpcSectionTab[] = [
    {
      id: 'shipments',
      label: $localize`:@@featureShipmentsNav-shipments:Shipments`,
      link: '/administration/shipments',
      icon: 'send',
    },
    {
      id: 'zones',
      label: $localize`:@@featureShipmentsNav-zones:Shipping zones`,
      link: '/administration/shipments/zones',
      icon: 'globe2',
    },
  ];
}
