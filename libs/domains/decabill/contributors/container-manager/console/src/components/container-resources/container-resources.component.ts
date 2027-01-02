import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import {
  FpcBadgeComponent,
  FpcButtonComponent,
  FpcButtonGroupComponent,
  FpcEmptyStateComponent,
  FpcLaneHeaderComponent,
  FpcListComponent,
  FpcListHeaderComponent,
  FpcListItemComponent,
  FpcListSearchComponent,
  FpcTruncateTitleDirective,
} from '@forepath/shared/frontend/ui-components';

import { swarmRow } from '../../labels/container-resource-rows.labels';
import { hostLimitsText, resourceTypeTitles } from '../../labels/container-resources.labels';
import { ContainerManagerFacade } from '../../state/container-manager/container-manager.facade';
import { buildResourceGroups } from '../../utils/container-resources.utils';
import { ComposeEditorStore } from '../compose-editor/compose-editor.store';
import { ContainerManagerTabStore } from '../container-manager-tab/container-manager-tab.store';
import { ResourceRowListComponent } from '../resource-row-list/resource-row-list.component';

/** Searchable list of everything Docker knows on the server. */
@Component({
  selector: 'decabill-container-resources',
  imports: [
    FpcBadgeComponent,
    FpcButtonComponent,
    FpcButtonGroupComponent,
    FpcEmptyStateComponent,
    FpcLaneHeaderComponent,
    FpcListComponent,
    FpcListHeaderComponent,
    FpcListItemComponent,
    FpcListSearchComponent,
    FpcTruncateTitleDirective,
    ResourceRowListComponent,
  ],
  templateUrl: './container-resources.component.html',
  styleUrl: './container-resources.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ContainerResourcesComponent {
  protected readonly facade = inject(ContainerManagerFacade);
  protected readonly tab = inject(ContainerManagerTabStore);
  protected readonly editor = inject(ComposeEditorStore);

  protected readonly loadingResources = toSignal(this.facade.loadingResources$, { initialValue: false });
  protected readonly dockerMissing = toSignal(this.facade.dockerMissing$, { initialValue: null });
  protected readonly searchQuery = signal('');

  protected readonly newComposeLabel = $localize`:@@container-manager-newCompose:New compose project`;
  protected readonly refreshLabel = $localize`:@@container-manager-refresh:Refresh`;
  protected readonly searchPlaceholder = $localize`:@@container-manager-searchResources:Search resources`;
  protected readonly swarmTitle = $localize`:@@container-manager-swarm-groupSwarm:Swarm`;
  protected readonly noDockerText = $localize`:@@container-manager-noDocker:Docker is not installed on this host.`;
  protected readonly installingDockerText = $localize`:@@container-manager-installingDocker:Installing Docker. This can take a few minutes; the list refreshes on its own.`;
  private readonly titles = resourceTypeTitles();

  protected readonly groups = computed(() => buildResourceGroups(this.tab.rows(), this.searchQuery(), this.titles));
  protected readonly isEmpty = computed(() => Object.values(this.tab.rows() ?? {}).every(({ length }) => length === 0));
  protected readonly swarmRow = computed(() => swarmRow(this.tab.serviceSwarm(), this.tab.resources()?.swarm));
  protected readonly hostText = computed(() => hostLimitsText(this.tab.resources()?.host));
}
