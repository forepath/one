import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import {
  FpcAlertComponent,
  FpcButtonComponent,
  FpcButtonGroupComponent,
  FpcKeyValueListComponent,
  FpcPanelComponent,
  FpcPanelGridComponent,
} from '@forepath/shared/frontend/ui-components';

import { composeFacts } from '../../labels/container-facts.labels';
import { ownerTitle } from '../../labels/container-resources.labels';
import type { ContainerManagerComposeProject } from '../../types/container-manager.types';
import { isComposeEditable, isComposeRemovable } from '../../utils/container-resources.utils';
import { ComposeEditorStore } from '../compose-editor/compose-editor.store';
import { ContainerActionsStore } from '../container-manager-tab/container-actions.store';
import { ContainerManagerTabStore } from '../container-manager-tab/container-manager-tab.store';
import { CopyButtonComponent } from '../copy-button/copy-button.component';
import { ResourceRowListComponent } from '../resource-row-list/resource-row-list.component';

/** A compose project with its containers, volumes and networks. */
@Component({
  selector: 'decabill-container-compose-details',
  imports: [
    FpcAlertComponent,
    FpcButtonComponent,
    FpcButtonGroupComponent,
    FpcKeyValueListComponent,
    FpcPanelComponent,
    FpcPanelGridComponent,
    CopyButtonComponent,
    ResourceRowListComponent,
  ],
  templateUrl: './compose-details.component.html',
  styleUrl: './compose-details.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ComposeDetailsComponent {
  protected readonly tab = inject(ContainerManagerTabStore);
  protected readonly actions = inject(ContainerActionsStore);
  protected readonly editor = inject(ComposeEditorStore);

  readonly project = input.required<ContainerManagerComposeProject>();

  protected readonly isComposeEditable = isComposeEditable;
  protected readonly isComposeRemovable = isComposeRemovable;
  protected readonly actionsLabel = $localize`:@@container-manager-composeActionsAria:Compose project actions`;
  protected readonly editComposeLabel = $localize`:@@container-manager-editCompose:Edit compose files`;
  protected readonly limitsLabel = $localize`:@@container-manager-limitsTitle:Resource limits`;
  protected readonly redeployLabel = $localize`:@@container-manager-redeploy:Redeploy`;
  protected readonly removeComposeLabel = $localize`:@@container-manager-removeCompose:Remove project`;
  protected readonly multiFileHint = $localize`:@@container-manager-multiFileHint:Started from several compose files: edit them on the host`;
  /** Why an add-on's project cannot be changed here. */
  protected readonly ownedText = computed(() => {
    const owner = this.project().owner;

    return owner ? ownerTitle(owner) : null;
  });
  protected readonly facts = computed(() => composeFacts(this.project()));
}
