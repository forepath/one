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
  templateUrl: './shipments-nav.component.html',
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
