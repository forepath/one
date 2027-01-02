import { ChangeDetectionStrategy, Component, inject, input } from '@angular/core';
import {
  FpcBadgeComponent,
  FpcListComponent,
  FpcListItemComponent,
  FpcTruncateTitleDirective,
} from '@forepath/shared/frontend/ui-components';

import type { ResourceRow } from '../../types/container-manager-tab.types';
import { ContainerManagerTabStore } from '../container-manager-tab/container-manager-tab.store';

/** Resources to open, in the list and as related ones in the details. */
@Component({
  selector: 'decabill-container-resource-row-list',
  imports: [FpcBadgeComponent, FpcListComponent, FpcListItemComponent, FpcTruncateTitleDirective],
  templateUrl: './resource-row-list.component.html',
  styleUrl: './resource-row-list.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ResourceRowListComponent {
  protected readonly tab = inject(ContainerManagerTabStore);

  readonly rows = input.required<readonly ResourceRow[]>();
}
