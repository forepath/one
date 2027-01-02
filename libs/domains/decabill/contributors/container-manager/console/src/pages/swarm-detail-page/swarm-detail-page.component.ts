import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { CONTAINER_SWARMS_PAGE_ID } from '@decabill/container-manager-api';
import { contributorPageLink, PAGE_TABS, PageTabDirective } from '@forepath/decabill/frontend/util-contributor-host';
import {
  FpcAlertComponent,
  FpcBadgeComponent,
  FpcButtonComponent,
  FpcConfirmDialogComponent,
  FpcEmptyStateComponent,
  FpcFormCheckComponent,
  FpcPageHeaderComponent,
  FpcTabComponent,
  FpcTabGroupComponent,
} from '@forepath/shared/frontend/ui-components';
import { interval, type Subscription } from 'rxjs';

import { SwarmFormModalComponent } from '../../components/swarm-form-modal/swarm-form-modal.component';
import { SwarmHistoryTabComponent } from '../../components/swarm-history-tab/swarm-history-tab.component';
import { SwarmActionsStore } from '../../components/swarm-local-data-dialog/swarm-actions.store';
import { SwarmLocalDataDialogComponent } from '../../components/swarm-local-data-dialog/swarm-local-data-dialog.component';
import { SwarmNodesTabComponent } from '../../components/swarm-nodes-tab/swarm-nodes-tab.component';
import { SwarmRecoveryModalComponent } from '../../components/swarm-recovery-modal/swarm-recovery-modal.component';
import { SwarmServicesTabComponent } from '../../components/swarm-services-tab/swarm-services-tab.component';
import { SwarmStacksTabComponent } from '../../components/swarm-stacks-tab/swarm-stacks-tab.component';
import { SwarmVolumesTabComponent } from '../../components/swarm-volumes-tab/swarm-volumes-tab.component';
import { CONTAINER_SWARMS_ADMIN_ROUTE_DATA_KEY } from '../../constants/container-manager.constants';
import { containersErrorMessage, isBusy, swarmStates, warningText } from '../../labels/container-swarms.labels';
import { SwarmsFacade } from '../../state/swarms/swarms.facade';
import type { SwarmDetail } from '../../types/container-swarms.types';

const POLL_MS = 5000;
/** Without anything going on every third look is enough. */
const IDLE_TICKS = 3;
/** Tabs of the page itself. Those of other add-ons come after the servers. */
const OWN_TABS = ['nodes', 'stacks', 'services', 'volumes', 'history'] as const;

/** One swarm: its servers, stacks, services and history, and what other add-ons show about it. `?tab=` opens a tab. */
@Component({
  selector: 'decabill-container-swarm-detail-page',
  imports: [
    FormsModule,
    FpcAlertComponent,
    FpcBadgeComponent,
    FpcButtonComponent,
    FpcConfirmDialogComponent,
    FpcEmptyStateComponent,
    FpcFormCheckComponent,
    FpcPageHeaderComponent,
    FpcTabComponent,
    FpcTabGroupComponent,
    NgTemplateOutlet,
    PageTabDirective,
    RouterLink,
    SwarmFormModalComponent,
    SwarmHistoryTabComponent,
    SwarmLocalDataDialogComponent,
    SwarmNodesTabComponent,
    SwarmRecoveryModalComponent,
    SwarmServicesTabComponent,
    SwarmStacksTabComponent,
    SwarmVolumesTabComponent,
  ],
  providers: [SwarmActionsStore],
  templateUrl: './swarm-detail-page.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SwarmDetailPageComponent {
  private readonly facade = inject(SwarmsFacade);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);
  private readonly actions = inject(SwarmActionsStore);

  readonly adminMode = this.route.snapshot.data?.[CONTAINER_SWARMS_ADMIN_ROUTE_DATA_KEY] === true;
  readonly listLink = contributorPageLink(this.adminMode ? 'admin' : 'customer', CONTAINER_SWARMS_PAGE_ID);
  readonly pageId = CONTAINER_SWARMS_PAGE_ID;
  readonly states = swarmStates();

  readonly t = {
    back: $localize`:@@container-manager-swarm-back:Back to swarms`,
    edit: $localize`:@@container-manager-swarm-edit:Edit swarm`,
    retry: $localize`:@@container-manager-swarm-retry:Try again`,
    retried: $localize`:@@container-manager-swarm-retried:The swarm is being checked.`,
    recover: $localize`:@@container-manager-swarm-recover:Recover swarm`,
    recovering: $localize`:@@container-manager-swarm-recoveringInfo:The swarm is being started again with one manager. Nothing can be changed until that is done.`,
    dissolve: $localize`:@@container-manager-swarm-dissolve:Dissolve swarm`,
    dissolving: $localize`:@@container-manager-swarm-dissolveStarted:The swarm is being dissolved.`,
    dissolveText: $localize`:@@container-manager-swarm-dissolveText:All stacks and their containers are removed and every server leaves the swarm. Volumes stay on the servers.`,
    dissolvePlanned: $localize`:@@container-manager-swarm-dissolvePlanned:The swarm has not started: only its definition is deleted.`,
    force: $localize`:@@container-manager-swarm-dissolveForce:Also when servers do not answer (they keep their part of the swarm)`,
    planned: $localize`:@@container-manager-swarm-plannedInfo:Nothing has changed on the servers yet. The swarm starts once two servers are ready, one of them a manager.`,
    routing: $localize`:@@container-manager-swarm-routingInfo:Published ports are reachable on every server of the swarm, and Docker opens them past the server's firewall.`,
  };
  readonly tabLabels: Record<(typeof OWN_TABS)[number], string> = {
    nodes: $localize`:@@container-manager-swarm-servers:Servers`,
    stacks: $localize`:@@container-manager-swarm-tabStacks:Stacks`,
    services: $localize`:@@container-manager-swarm-tabServices:Services`,
    volumes: $localize`:@@container-manager-swarm-tabVolumes:Volumes`,
    history: $localize`:@@container-manager-swarm-tabHistory:History`,
  };

  readonly tabs: ReadonlyArray<{ id: string; label: string }> = [
    { id: 'nodes', label: this.tabLabels.nodes },
    ...inject(PAGE_TABS).list(CONTAINER_SWARMS_PAGE_ID),
    ...OWN_TABS.filter((id) => id !== 'nodes').map((id) => ({ id, label: this.tabLabels[id] })),
  ];

  readonly swarm = signal<SwarmDetail | null>(null);
  readonly error = signal<string | null>(null);
  readonly activeTab = signal('nodes');
  readonly editOpen = signal(false);
  readonly dissolveOpen = signal(false);
  readonly busy = this.actions.busy;
  readonly recoveryOpen = signal(false);
  readonly manageable = computed(() => !!this.swarm() && this.swarm()?.state !== 'dissolving');
  readonly editable = computed(() => this.manageable() && this.swarm()?.state !== 'recovering');
  /** The dialog asks the servers whether it is possible; while it runs, another server can be chosen if that one is gone. */
  readonly recoverable = computed(() => ['unreachable', 'recovering'].includes(this.swarm()?.state ?? ''));
  readonly retryable = computed(() => {
    const swarm = this.swarm();

    return (
      !!swarm &&
      (swarm.state === 'failed' ||
        swarm.state === 'unreachable' ||
        swarm.nodes.some(({ state }) => state === 'failed') ||
        swarm.stacks.some(({ state }) => state === 'failed'))
    );
  });
  readonly warnings = computed(() => {
    const swarm = this.swarm();

    return swarm ? swarm.warnings.map((warning) => warningText(warning, swarm)) : [];
  });
  readonly force = signal(false);
  private swarmId = '';
  private request?: Subscription;

  constructor() {
    this.route.paramMap.pipe(takeUntilDestroyed()).subscribe((params) => {
      this.swarmId = params.get('swarmId') ?? '';
      this.swarm.set(null);
      this.error.set(null);
      this.load();
    });
    this.route.queryParamMap.pipe(takeUntilDestroyed()).subscribe((params) => this.selectTab(params.get('tab')));
    interval(POLL_MS)
      .pipe(takeUntilDestroyed())
      .subscribe((tick) => {
        const swarm = this.swarm();

        if ((swarm && isBusy(swarm)) || tick % IDLE_TICKS === 0) this.load();
      });
  }

  openTab(id: string | null): void {
    if (!id || id === this.activeTab() || !this.selectTab(id)) return;

    // Kept in the address, so that links to a tab work from another tab as well.
    void this.router.navigate([], { relativeTo: this.route, queryParams: { tab: id }, replaceUrl: true });
  }

  load(): void {
    if (!this.swarmId) return;

    this.request?.unsubscribe();
    this.request = this.facade
      .get(this.swarmId, this.adminMode)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (swarm) => {
          this.error.set(null);
          this.swarm.set(swarm);
        },
        error: (error: unknown) => {
          // A dissolved swarm is gone: back to the list.
          if ((error as { status?: number })?.status === 404 && this.swarm()?.state === 'dissolving') {
            void this.router.navigate(this.listLink);

            return;
          }

          this.error.set(containersErrorMessage(error));
        },
      });
  }

  retry(): void {
    this.actions.run(this.facade.retry(this.swarmId, this.adminMode), {
      success: this.t.retried,
      done: () => this.load(),
    });
  }

  askDissolve(): void {
    this.force.set(false);
    this.dissolveOpen.set(true);
  }

  dissolve(): void {
    const planned = this.swarm()?.state === 'planned';
    const force = this.force();

    this.actions.runConfirmed((confirm) => this.facade.dissolve(this.swarmId, force, this.adminMode, confirm), {
      success: planned ? undefined : this.t.dissolving,
      done: () => (planned ? void this.router.navigate(this.listLink) : this.load()),
    });
  }

  private selectTab(id: string | null): boolean {
    const known = this.tabs.some((tab) => tab.id === id);

    if (id && known) this.activeTab.set(id);

    return known;
  }
}
