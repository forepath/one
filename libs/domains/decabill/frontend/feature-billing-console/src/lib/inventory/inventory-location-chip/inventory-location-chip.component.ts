import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { FpcBadgeComponent } from '@forepath/shared/frontend/ui-components';

/**
 * A chosen compartment (`HQ / A-01-01`) as chip, like a picked user in the admin user select: an info badge with an
 * optional close button that clears the choice (instead of an underlined "Change" link).
 */
@Component({
  selector: 'framework-inventory-location-chip',
  standalone: true,
  imports: [FpcBadgeComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './inventory-location-chip.component.html',
  styleUrl: './inventory-location-chip.component.scss',
})
export class InventoryLocationChipComponent {
  readonly warehouseCode = input.required<string>();
  readonly compartmentCode = input.required<string>();
  readonly clearable = input(false);
  readonly cleared = output<void>();

  readonly clearLabel = $localize`:@@featureInventoryMove-change:Change`;
}
