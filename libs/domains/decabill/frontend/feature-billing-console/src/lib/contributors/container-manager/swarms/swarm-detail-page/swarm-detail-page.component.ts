import { NgComponentOutlet, NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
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

import { contributorPageLink } from '../../../contributor-ui.registry';
import { CONTRIBUTOR_PAGE_TABS } from '../../../contributor-ui.types';
import { CONTAINER_SWARMS_ADMIN_ROUTE_DATA_KEY, CONTAINER_SWARMS_PAGE_ID } from '../../container-manager.constants';
import { containersErrorMessage, isBusy, swarmStates, warningText } from '../container-swarms.labels';
import { ContainerSwarmsService } from '../container-swarms.service';
import type { SwarmDetail } from '../container-swarms.types';
import { SwarmActionRunner } from '../swarm-action-runner';
import { SwarmFormModalComponent } from '../swarm-form-modal/swarm-form-modal.component';
import { SwarmLocalDataDialogComponent } from '../swarm-local-data-dialog/swarm-local-data-dialog.component';

import { SwarmRecoveryModalComponent } from './swarm-recovery-modal/swarm-recovery-modal.component';
import { SwarmHistoryTabComponent } from './tabs/swarm-history-tab/swarm-history-tab.component';
import { SwarmNodesTabComponent } from './tabs/swarm-nodes-tab/swarm-nodes-tab.component';
import { SwarmServicesTabComponent } from './tabs/swarm-services-tab/swarm-services-tab.component';
import { SwarmStacksTabComponent } from './tabs/swarm-stacks-tab/swarm-stacks-tab.component';
import { SwarmVolumesTabComponent } from './tabs/swarm-volumes-tab/swarm-volumes-tab.component';

export const SWARM_DETAIL_TABS = ['nodes', 'stacks', 'services', 'volumes', 'history'] as const;
export type SwarmDetailTab = (typeof SWARM_DETAIL_TABS)[number];

const POLL_MS = 5000;
/** Without anything going on every third look is enough. */
const IDLE_TICKS = 3;

/** One swarm: its servers, stacks, services and history, and what other add-ons show about it. `?tab=` opens a tab. */
@Component({
  selector: 'framework-container-swarm-detail-page',
  standalone: true,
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
    NgComponentOutlet,
    NgTemplateOutlet,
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
  providers: [SwarmActionRunner],
  templateUrl: './swarm-detail-page.component.html',
  changeDetection: ChangeDetectionStrategy.Eager,
})
export class SwarmDetailPageComponent {
  private readonly service = inject(ContainerSwarmsService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);
  private readonly actions = inject(SwarmActionRunner);

  readonly adminMode = this.route.snapshot.data?.[CONTAINER_SWARMS_ADMIN_ROUTE_DATA_KEY] === true;
  readonly listLink = contributorPageLink(this.adminMode ? 'admin' : 'customer', CONTAINER_SWARMS_PAGE_ID);
  readonly states = swarmStates();

  readonly t = {
    back: $localize`:@@featureContainerSwarm-back:Back to swarms`,
    edit: $localize`:@@featureContainerSwarm-edit:Edit swarm`,
    retry: $localize`:@@featureContainerSwarm-retry:Try again`,
    retried: $localize`:@@featureContainerSwarm-retried:The swarm is being checked.`,
    recover: $localize`:@@featureContainerSwarm-recover:Recover swarm`,
    recovering: $localize`:@@featureContainerSwarm-recoveringInfo:The swarm is being started again with one manager. Nothing can be changed until that is done.`,
    dissolve: $localize`:@@featureContainerSwarm-dissolve:Dissolve swarm`,
    dissolving: $localize`:@@featureContainerSwarm-dissolveStarted:The swarm is being dissolved.`,
    dissolveText: $localize`:@@featureContainerSwarm-dissolveText:All stacks and their containers are removed and every server leaves the swarm. Volumes stay on the servers.`,
    dissolvePlanned: $localize`:@@featureContainerSwarm-dissolvePlanned:The swarm has not started: only its definition is deleted.`,
    force: $localize`:@@featureContainerSwarm-dissolveForce:Also when servers do not answer (they keep their part of the swarm)`,
    planned: $localize`:@@featureContainerSwarm-plannedInfo:Nothing has changed on the servers yet. The swarm starts once two servers are ready, one of them a manager.`,
    routing: $localize`:@@featureContainerSwarm-routingInfo:Published ports are reachable on every server of the swarm, and Docker opens them past the server's firewall.`,
  };
  readonly tabLabels: Record<SwarmDetailTab, string> = {
    nodes: $localize`:@@featureContainerSwarm-servers:Servers`,
    stacks: $localize`:@@featureContainerSwarm-tabStacks:Stacks`,
    services: $localize`:@@featureContainerSwarm-tabServices:Services`,
    volumes: $localize`:@@featureContainerSwarm-tabVolumes:Volumes`,
    history: $localize`:@@featureContainerSwarm-tabHistory:History`,
  };

  private readonly addonTabs = inject(CONTRIBUTOR_PAGE_TABS)[CONTAINER_SWARMS_PAGE_ID] ?? [];
  readonly tabs: ReadonlyArray<{ id: string; label: string }> = [
    { id: 'nodes', label: this.tabLabels.nodes },
    ...this.addonTabs,
    ...SWARM_DETAIL_TABS.filter((id) => id !== 'nodes').map((id) => ({ id, label: this.tabLabels[id] })),
  ];

  readonly swarm = signal<SwarmDetail | null>(null);
  readonly error = signal<string | null>(null);
  readonly activeTab = signal('nodes');
  readonly addonTab = computed(() => this.addonTabs.find(({ id }) => id === this.activeTab()) ?? null);
  readonly addonInputs = computed(() => ({ recordId: this.swarm()?.id ?? '', adminMode: this.adminMode }));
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
  force = false;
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

  private selectTab(id: string | null): boolean {
    const known = this.tabs.some((tab) => tab.id === id);

    if (id && known) this.activeTab.set(id);

    return known;
  }

  load(): void {
    if (!this.swarmId) return;

    this.request?.unsubscribe();
    this.request = this.service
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
    this.actions.run(this.service.retry(this.swarmId, this.adminMode), {
      success: this.t.retried,
      done: () => this.load(),
    });
  }

  askDissolve(): void {
    this.force = false;
    this.dissolveOpen.set(true);
  }

  dissolve(): void {
    const planned = this.swarm()?.state === 'planned';
    const force = this.force;

    this.actions.runConfirmed((confirm) => this.service.dissolve(this.swarmId, force, this.adminMode, confirm), {
      success: planned ? undefined : this.t.dissolving,
      done: () => (planned ? void this.router.navigate(this.listLink) : this.load()),
    });
  }
}
