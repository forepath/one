import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { InventoryFacade } from '@forepath/decabill/frontend/data-access-billing-console';
import { type FpcSectionTab, FpcSectionTabsComponent } from '@forepath/shared/frontend/ui-components';

export type InventorySection = 'warehouses' | 'articles' | 'requests' | 'lendings' | 'documents';

/** Section tabs of the inventory pages; requests show the pending count, lendings the overdue count. */
@Component({
  selector: 'framework-inventory-nav',
  standalone: true,
  imports: [FpcSectionTabsComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './inventory-nav.component.html',
})
export class InventoryNavComponent {
  readonly active = input.required<InventorySection>();

  private readonly facade = inject(InventoryFacade);
  private readonly summary = toSignal(this.facade.summary$, { initialValue: null });

  readonly pending = computed(() => {
    const count = this.summary()?.pendingRequestCount ?? 0;

    return count > 0 ? count : null;
  });

  readonly overdue = computed(() => {
    const count = this.summary()?.overdueLendingCount ?? 0;

    return count > 0 ? count : null;
  });

  protected readonly tabs = computed((): FpcSectionTab[] => [
    {
      id: 'warehouses',
      label: $localize`:@@featureInventoryNav-warehouses:Warehouses`,
      link: '/administration/inventory',
      icon: 'building',
    },
    {
      id: 'articles',
      label: $localize`:@@featureInventoryNav-articles:Articles`,
      link: '/administration/inventory/articles',
      icon: 'box-seam',
    },
    {
      id: 'requests',
      label: $localize`:@@featureInventoryNav-requests:Requests`,
      link: '/administration/inventory/requests',
      icon: 'inbox',
      badge: this.pending(),
      badgeLabel: $localize`:@@featureInventoryNav-pendingBadge:Pending withdrawal requests`,
    },
    {
      id: 'lendings',
      label: $localize`:@@featureInventoryNav-lendings:Lendings`,
      link: '/administration/inventory/lendings',
      icon: 'person-up',
      badge: this.overdue(),
      badgeLabel: $localize`:@@featureInventoryNav-overdueBadge:Overdue lendings`,
    },
    {
      id: 'documents',
      label: $localize`:@@featureInventoryNav-documents:Documents`,
      link: '/administration/inventory/documents',
      icon: 'file-earmark-text',
    },
  ]);
}
