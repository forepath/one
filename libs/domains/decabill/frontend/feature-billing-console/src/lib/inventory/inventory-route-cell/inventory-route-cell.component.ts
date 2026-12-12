import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import type { InventoryMovementLocation } from '@forepath/decabill/frontend/data-access-billing-console';

/**
 * Where a movement took stock from and put it to, styled like Agenstra's audit transfer cell: one icon + value per
 * side (leaves: box-arrow-up, arrives: box-arrow-in-down — the withdrawal / putaway icons); a missing side is omitted.
 */
@Component({
  selector: 'framework-inventory-route-cell',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './inventory-route-cell.component.html',
})
export class InventoryRouteCellComponent {
  readonly source = input<InventoryMovementLocation | null>(null);
  readonly target = input<InventoryMovementLocation | null>(null);

  readonly fromLabel = $localize`:@@featureInventoryMove-source:From`;
  readonly toLabel = $localize`:@@featureInventoryMove-target:To`;
}
