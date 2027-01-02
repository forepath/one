import { ChangeDetectionStrategy, Component, computed, inject, input, LOCALE_ID } from '@angular/core';
import {
  FpcButtonGroupComponent,
  FpcKeyValueDirective,
  FpcKeyValueListComponent,
  FpcPanelComponent,
  FpcPanelGridComponent,
} from '@forepath/shared/frontend/ui-components';

import { volumeFacts } from '../../labels/container-facts.labels';
import type { ContainerManagerVolume } from '../../types/container-manager.types';
import { ComposeLinkComponent } from '../compose-link/compose-link.component';
import { ContainerManagerTabStore } from '../container-manager-tab/container-manager-tab.store';
import { CopyButtonComponent } from '../copy-button/copy-button.component';
import { RemoveButtonComponent } from '../remove-button/remove-button.component';
import { ResourceRowListComponent } from '../resource-row-list/resource-row-list.component';

/** A volume and the containers that use it. */
@Component({
  selector: 'decabill-container-volume-details',
  imports: [
    FpcButtonGroupComponent,
    FpcKeyValueDirective,
    FpcKeyValueListComponent,
    FpcPanelComponent,
    FpcPanelGridComponent,
    CopyButtonComponent,
    RemoveButtonComponent,
    ResourceRowListComponent,
    ComposeLinkComponent,
  ],
  templateUrl: './volume-details.component.html',
  styleUrl: './volume-details.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class VolumeDetailsComponent {
  protected readonly tab = inject(ContainerManagerTabStore);
  private readonly locale = inject(LOCALE_ID);

  readonly volume = input.required<ContainerManagerVolume>();

  protected readonly actionsLabel = $localize`:@@container-manager-resourceActionsAria:Resource actions`;
  protected readonly facts = computed(() => volumeFacts(this.volume(), this.locale));
}
