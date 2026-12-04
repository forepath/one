import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { FpcBadgeComponent } from '@forepath/shared/frontend/ui-components';

import { dunningBadges } from './dunning-labels';

/** Dunning level and status of an invoice as separate badges (table cells, panel headers). */
@Component({
  selector: 'framework-dunning-badges',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FpcBadgeComponent],
  // Plain styles instead of the d-inline-flex utility: the data tables shrink d-flex / d-inline-flex cell wrappers to the
  // column (min-width 0, ellipsis), which clipped the second badge. This keeps the cell's min-content at the full
  // badge row, so the column sizes to its content: one row, a gap, no wrapping.
  host: { class: 'dunning-badges' },
  styles: [
    ':host { display: inline-flex; flex-wrap: nowrap; align-items: center; gap: 0.25rem; white-space: nowrap; vertical-align: middle; }',
    ':host > fpc-badge { flex-shrink: 0; }',
  ],
  template: `
    @for (badge of badges(); track badge.label) {
      <fpc-badge [tone]="badge.tone" [icon]="badge.icon" data-testid="dunning-badge">{{ badge.label }}</fpc-badge>
    }
  `,
})
export class DunningBadgesComponent {
  readonly level = input<number | null | undefined>(null);
  readonly status = input<string | null | undefined>(null);

  readonly badges = computed(() => dunningBadges(this.level(), this.status()));
}
