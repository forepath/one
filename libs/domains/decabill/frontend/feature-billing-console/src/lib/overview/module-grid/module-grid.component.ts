import { ChangeDetectionStrategy, Component, computed, input, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import {
  FpcBadgeComponent,
  FpcEmptyStateComponent,
  FpcSearchFieldComponent,
} from '@forepath/shared/frontend/ui-components';

import type { ContributorAreaRow } from '../../contributors/contributor-ui.registry';

/** Add-on areas with their own page as searchable cards, like the catalog of the shop. */
@Component({
  selector: 'framework-module-grid',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FpcBadgeComponent, FpcEmptyStateComponent, FpcSearchFieldComponent, RouterLink],
  styleUrl: './module-grid.component.scss',
  templateUrl: './module-grid.component.html',
})
export class ModuleGridComponent {
  readonly modules = input.required<readonly ContributorAreaRow[]>();

  readonly searchPlaceholder = $localize`:@@featureOverview-searchModules:Search modules`;
  readonly search = signal('');
  readonly visible = computed(() => {
    const words = this.search().trim().toLowerCase().split(/\s+/).filter(Boolean);

    return this.modules().filter((module) => {
      const text = `${module.label} ${module.description} ${module.moduleName}`.toLowerCase();

      return words.every((word) => text.includes(word));
    });
  });
}
