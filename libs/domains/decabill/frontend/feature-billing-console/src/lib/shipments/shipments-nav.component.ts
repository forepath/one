import { ChangeDetectionStrategy, Component, inject, input } from '@angular/core';
import { Router } from '@angular/router';
import { FpcTabComponent, FpcTabGroupComponent } from '@forepath/shared/frontend/ui-components';

export type ShipmentsSection = 'shipments' | 'zones';

const SECTION_LINKS: Record<ShipmentsSection, string> = {
  shipments: '/administration/shipments',
  zones: '/administration/shipments/zones',
};

/** Section tabs of the shipments pages (like the inventory sections): shipments and shipping zones. */
@Component({
  selector: 'framework-shipments-nav',
  standalone: true,
  imports: [FpcTabGroupComponent, FpcTabComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <fpc-tab-group
      class="flex-shrink-0"
      [activeId]="active()"
      (activeIdChange)="navigate($event)"
      i18n-ariaLabel="@@featureShipmentsNav-aria"
      ariaLabel="Shipments sections"
      data-testid="shipments-nav"
    >
      <fpc-tab id="shipments" icon="send" i18n-label="@@featureShipmentsNav-shipments" label="Shipments" />
      <fpc-tab id="zones" icon="globe2" i18n-label="@@featureShipmentsNav-zones" label="Shipping zones" />
    </fpc-tab-group>
  `,
})
export class ShipmentsNavComponent {
  readonly active = input.required<ShipmentsSection>();

  private readonly router = inject(Router);

  navigate(id: string | null): void {
    const section = id as ShipmentsSection | null;

    if (section && section !== this.active() && SECTION_LINKS[section]) {
      void this.router.navigateByUrl(SECTION_LINKS[section]);
    }
  }
}
