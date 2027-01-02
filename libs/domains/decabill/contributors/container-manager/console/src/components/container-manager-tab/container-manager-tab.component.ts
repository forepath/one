import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  inject,
  input,
  untracked,
} from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import {
  FpcAlertComponent,
  FpcButtonComponent,
  FpcConfirmDialogComponent,
  FpcPanelGridComponent,
} from '@forepath/shared/frontend/ui-components';
import { NOTIFY, toastContributorFeedback } from '@forepath/shared/frontend/util-contributor-ui';
import { interval } from 'rxjs';

import { SWARM_POLL_MS } from '../../constants/container-manager.constants';
import { ContainerDraftsFacade } from '../../state/container-drafts/container-drafts.facade';
import { ContainerManagerFacade } from '../../state/container-manager/container-manager.facade';
import type { ContainerServiceRef } from '../../types/container-manager-tab.types';
import { ComposeDetailsComponent } from '../compose-details/compose-details.component';
import { ComposeEditorComponent } from '../compose-editor/compose-editor.component';
import { ComposeEditorStore } from '../compose-editor/compose-editor.store';
import { ContainerDetailsComponent } from '../container-details/container-details.component';
import { ContainerLimitsModalComponent } from '../container-limits-modal/container-limits-modal.component';
import { ContainerResourcesComponent } from '../container-resources/container-resources.component';
import { ImageDetailsComponent } from '../image-details/image-details.component';
import { NetworkDetailsComponent } from '../network-details/network-details.component';
import { RedeployModalComponent } from '../redeploy-modal/redeploy-modal.component';
import { RemoveComposeModalComponent } from '../remove-compose-modal/remove-compose-modal.component';
import { ServiceSwarmPanelComponent } from '../service-swarm-panel/service-swarm-panel.component';
import { VolumeDetailsComponent } from '../volume-details/volume-details.component';

import { ContainerActionsStore } from './container-actions.store';
import { ContainerManagerTabStore } from './container-manager-tab.store';

/** Service tab: everything Docker knows on the server, and the details of what is open. */
@Component({
  selector: 'decabill-container-manager-tab',
  imports: [
    ComposeDetailsComponent,
    ComposeEditorComponent,
    ContainerDetailsComponent,
    ContainerLimitsModalComponent,
    ContainerResourcesComponent,
    FpcAlertComponent,
    FpcButtonComponent,
    FpcConfirmDialogComponent,
    FpcPanelGridComponent,
    ImageDetailsComponent,
    NetworkDetailsComponent,
    RedeployModalComponent,
    RemoveComposeModalComponent,
    ServiceSwarmPanelComponent,
    VolumeDetailsComponent,
  ],
  providers: [ContainerManagerTabStore, ContainerActionsStore, ComposeEditorStore],
  templateUrl: './container-manager-tab.component.html',
  styleUrl: './container-manager-tab.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ContainerManagerTabComponent {
  private readonly drafts = inject(ContainerDraftsFacade);
  private readonly editor = inject(ComposeEditorStore);
  protected readonly facade = inject(ContainerManagerFacade);
  protected readonly tab = inject(ContainerManagerTabStore);
  protected readonly actions = inject(ContainerActionsStore);

  readonly subscriptionId = input.required<string>();
  readonly itemId = input.required<string>();
  readonly adminMode = input(false);

  protected readonly error = toSignal(this.facade.error$, { initialValue: null });
  protected readonly actionError = toSignal(this.facade.actionError$, { initialValue: null });
  protected readonly overcommitText = $localize`:@@container-manager-overcommit:The memory limits of the running containers add up to more than the server has. If they are used up, the server ends processes.`;
  private readonly service = computed<ContainerServiceRef>(
    () => ({
      subscriptionId: this.subscriptionId().trim(),
      itemId: this.itemId().trim(),
      adminMode: this.adminMode(),
    }),
    {
      equal: (a, b) => a.subscriptionId === b.subscriptionId && a.itemId === b.itemId && a.adminMode === b.adminMode,
    },
  );

  constructor() {
    const destroyRef = inject(DestroyRef);

    destroyRef.onDestroy(() => this.facade.clear());
    interval(SWARM_POLL_MS)
      .pipe(takeUntilDestroyed())
      .subscribe(() => this.tab.loadSwarm());
    // Failed actions are notices. While the editor is open, its errors stay above it.
    toastContributorFeedback({
      notify: inject(NOTIFY),
      destroyRef,
      error$: this.facade.actionError$,
      clear: () => this.facade.clearActionError(),
      inline: () => this.tab.composeEditor() !== null,
    });
    effect(() => {
      const service = this.service();

      if (service.subscriptionId && service.itemId) untracked(() => this.enter(service));
    });
  }

  protected toggleSidebar(): void {
    this.tab.sidebarOpen.update((isOpen) => !isOpen);
  }

  private enter(service: ContainerServiceRef): void {
    this.tab.enter(service);

    // Files that another add-on prepared open the editor of a new project.
    const draft = this.drafts.takeProject(service.subscriptionId, service.itemId);

    if (draft) this.editor.create(draft);
  }
}
