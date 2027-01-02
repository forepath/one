import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import {
  FpcButtonGroupComponent,
  FpcKeyValueDirective,
  FpcKeyValueListComponent,
  FpcPanelComponent,
  FpcPanelGridComponent,
} from '@forepath/shared/frontend/ui-components';

import { networkFacts } from '../../labels/container-facts.labels';
import type { ContainerManagerNetwork } from '../../types/container-manager.types';
import { ComposeLinkComponent } from '../compose-link/compose-link.component';
import { ContainerManagerTabStore } from '../container-manager-tab/container-manager-tab.store';
import { CopyButtonComponent } from '../copy-button/copy-button.component';
import { RemoveButtonComponent } from '../remove-button/remove-button.component';
import { ResourceRowListComponent } from '../resource-row-list/resource-row-list.component';

/** A network and the containers in it. */
@Component({
  selector: 'decabill-container-network-details',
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
  templateUrl: './network-details.component.html',
  styleUrl: './network-details.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class NetworkDetailsComponent {
  protected readonly tab = inject(ContainerManagerTabStore);

  readonly network = input.required<ContainerManagerNetwork>();

  protected readonly actionsLabel = $localize`:@@container-manager-resourceActionsAria:Resource actions`;
  protected readonly facts = computed(() => networkFacts(this.network()));
}
