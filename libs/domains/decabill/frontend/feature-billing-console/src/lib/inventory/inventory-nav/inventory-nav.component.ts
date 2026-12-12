import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { Router } from '@angular/router';
import { InventoryFacade } from '@forepath/decabill/frontend/data-access-billing-console';
import { FpcTabComponent, FpcTabGroupComponent } from '@forepath/shared/frontend/ui-components';

export type InventorySection = 'warehouses' | 'articles' | 'requests' | 'lendings' | 'documents';

const SECTION_LINKS: Record<InventorySection, string> = {
  warehouses: '/administration/inventory',
  articles: '/administration/inventory/articles',
  requests: '/administration/inventory/requests',
  lendings: '/administration/inventory/lendings',
  documents: '/administration/inventory/documents',
};

/** Section tabs of the inventory pages; requests show the pending count, lendings the overdue count. */
@Component({
  selector: 'framework-inventory-nav',
  standalone: true,
  imports: [FpcTabGroupComponent, FpcTabComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './inventory-nav.component.html',
})
export class InventoryNavComponent {
  readonly active = input.required<InventorySection>();

  private readonly router = inject(Router);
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

  navigate(id: string | null): void {
    const section = id as InventorySection | null;

    if (section && section !== this.active() && SECTION_LINKS[section]) {
      void this.router.navigateByUrl(SECTION_LINKS[section]);
    }
  }
}
