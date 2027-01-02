import { ChangeDetectionStrategy, Component, computed, DestroyRef, inject, input, OnInit, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { LogOutputComponent } from '@forepath/decabill/frontend/ui-server-resources';
import {
  FpcAlertComponent,
  FpcButtonComponent,
  FpcConfirmDialogComponent,
  FpcDataTableComponent,
  FpcEmptyStateComponent,
  FpcFormControlComponent,
  FpcFormFieldComponent,
  FpcItemCardComponent,
  FpcModalComponent,
  FpcModalFooterDirective,
  FpcTableRowDetailDirective,
  type FpcMenuItem,
  type FpcTableColumn,
} from '@forepath/shared/frontend/ui-components';
import { interval, type Subscription } from 'rxjs';

import { containersErrorMessage, serviceState } from '../../labels/container-swarms.labels';
import { SwarmWorkloadsFacade } from '../../state/swarm-workloads/swarm-workloads.facade';
import type { SwarmDetail, SwarmService, SwarmServiceTask } from '../../types/container-swarms.types';
import { SwarmActionsStore } from '../swarm-local-data-dialog/swarm-actions.store';

const POLL_MS = 15_000;
const MAX_REPLICAS = 1000;

/** Services that run in the swarm; a click shows on which servers their containers are. */
@Component({
  host: { class: 'd-flex flex-column flex-grow-1 min-h-0' },
  selector: 'decabill-swarm-services-tab',
  imports: [
    FormsModule,
    FpcAlertComponent,
    FpcButtonComponent,
    FpcConfirmDialogComponent,
    FpcDataTableComponent,
    FpcEmptyStateComponent,
    FpcFormControlComponent,
    FpcFormFieldComponent,
    FpcItemCardComponent,
    FpcModalComponent,
    FpcModalFooterDirective,
    FpcTableRowDetailDirective,
    LogOutputComponent,
  ],
  providers: [SwarmActionsStore],
  templateUrl: './swarm-services-tab.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SwarmServicesTabComponent implements OnInit {
  private readonly facade = inject(SwarmWorkloadsFacade);
  private readonly actions = inject(SwarmActionsStore);
  private readonly destroyRef = inject(DestroyRef);

  readonly swarm = input.required<SwarmDetail>();
  readonly adminMode = input(false);
  readonly editable = input(true);

  readonly t = {
    title: $localize`:@@container-manager-swarm-tabServices:Services`,
    empty: $localize`:@@container-manager-swarm-noServices:No services run in this swarm.`,
    tasks: $localize`:@@container-manager-swarm-showTasks:Show containers`,
    noTasks: $localize`:@@container-manager-swarm-noTasks:No containers.`,
    scale: $localize`:@@container-manager-swarm-scale:Scale service`,
    replicas: $localize`:@@container-manager-swarm-replicas:Number of containers`,
    scaleHint: $localize`:@@container-manager-swarm-scaleHint:Deploying the stack again sets the number from its compose file.`,
    restart: $localize`:@@container-manager-swarm-restart:Restart service`,
    restarted: $localize`:@@container-manager-swarm-restarted:The service is being restarted.`,
    logs: $localize`:@@container-manager-swarm-logs:Show logs`,
    noLogs: $localize`:@@container-manager-noLogs:No log output yet.`,
    refresh: $localize`:@@container-manager-refresh:Refresh`,
    details: $localize`:@@container-manager-swarm-details:Details`,
  };

  readonly services = signal<SwarmService[]>([]);
  readonly loading = signal(true);
  readonly error = signal<string | null>(null);
  readonly expandedId = signal<string | null>(null);
  readonly busy = this.actions.busy;
  readonly target = signal<SwarmService | null>(null);
  readonly scaleOpen = signal(false);
  readonly restartOpen = signal(false);
  readonly logsOpen = signal(false);
  readonly logs = signal<string[] | null>(null);
  readonly logText = computed(() => (this.logs() ?? []).join('\n'));
  readonly logsTitle = computed(
    () => `${$localize`:@@container-manager-swarm-logsTitle:Logs`}: ${this.target()?.name}`,
  );
  readonly restartText = computed(() => {
    const name = this.target()?.name ?? '';

    return $localize`:@@container-manager-swarm-restartText:The containers of ${name}:service: are recreated one after another.`;
  });
  /** Local data nobody protects: somebody deployed the service by hand. */
  readonly unprotectedText = computed(() => {
    const names = this.services()
      .filter(({ unprotected }) => unprotected)
      .map(({ name }) => name)
      .join(', ');

    return names
      ? $localize`:@@container-manager-swarm-unprotected:Not protected: ${names}:services: keeps local data, but was not deployed as a stack here. It can start without its data on another server.`
      : null;
  });
  readonly maxReplicas = MAX_REPLICAS;
  readonly replicas = signal<number | string>(1);
  private request?: Subscription;
  readonly columns: FpcTableColumn<SwarmService>[] = [
    {
      id: 'state',
      label: $localize`:@@container-manager-swarm-colState:State`,
      type: 'state',
      state: serviceState,
    },
    { id: 'name', label: $localize`:@@container-manager-swarm-name:Name`, value: ({ name }) => name, required: true },
    {
      id: 'stack',
      label: $localize`:@@container-manager-swarm-colStack:Stack`,
      value: ({ stack }) => stack ?? '-',
      priority: 2,
    },
    {
      id: 'image',
      label: $localize`:@@container-manager-colImage:Image`,
      value: ({ image }) => image,
      priority: 2,
    },
    {
      id: 'replicas',
      label: $localize`:@@container-manager-swarm-colTasks:Containers`,
      value: ({ running, replicas }) => `${running} / ${replicas}`,
      align: 'end',
    },
    {
      id: 'ports',
      label: $localize`:@@container-manager-factPorts:Ports`,
      value: ({ ports }) =>
        ports
          .map(({ published, target, protocol }) =>
            published === null ? `${target}/${protocol}` : `${published}:${target}/${protocol}`,
          )
          .join(', ') || '-',
      mono: true,
      priority: 3,
    },
  ];

  constructor() {
    interval(POLL_MS)
      .pipe(takeUntilDestroyed())
      .subscribe(() => this.load());
  }

  readonly rowMenu = (service: SwarmService): FpcMenuItem[] => [
    { id: 'tasks', label: this.t.tasks, icon: 'list-ul' },
    { id: 'logs', label: this.t.logs, icon: 'terminal' },
    ...(this.editable() && !service.owner
      ? [
          { id: 'scale', label: this.t.scale, icon: 'arrows-expand', disabled: service.mode !== 'replicated' },
          { id: 'restart', label: this.t.restart, icon: 'arrow-clockwise', disabled: service.mode === 'job' },
        ]
      : []),
  ];

  ngOnInit(): void {
    this.load();
  }

  load(): void {
    // A planned swarm has no manager to ask.
    if (!this.swarm().startedAt) {
      this.loading.set(false);

      return;
    }

    this.request?.unsubscribe();
    this.request = this.facade
      .services(this.swarm().id, this.adminMode())
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: ({ services }) => {
          this.loading.set(false);
          this.error.set(null);
          this.services.set(services);
        },
        error: (error: unknown) => {
          this.loading.set(false);
          this.error.set(containersErrorMessage(error));
        },
      });
  }

  toggle(service: SwarmService): void {
    this.expandedId.update((id) => (id === service.id ? null : service.id));
  }

  taskText({ state, desiredState }: SwarmServiceTask): string {
    return state === desiredState ? state : `${state} (${desiredState})`;
  }

  onRowAction(service: SwarmService, action: string): void {
    this.target.set(service);

    switch (action) {
      case 'tasks':
        this.toggle(service);
        break;
      case 'logs':
        this.logsOpen.set(true);
        this.loadLogs();
        break;
      case 'scale':
        this.replicas.set(service.replicas);
        this.scaleOpen.set(true);
        break;
      case 'restart':
        this.restartOpen.set(true);
        break;
    }
  }

  replicasValid(): boolean {
    const replicas = Number(this.replicas());

    return (
      String(this.replicas()).trim() !== '' && Number.isInteger(replicas) && replicas >= 0 && replicas <= MAX_REPLICAS
    );
  }

  scale(): void {
    const target = this.target();

    if (!target || !this.replicasValid()) return;

    this.actions.run(this.facade.scale(this.swarm().id, target.id, Number(this.replicas()), this.adminMode()), {
      done: () => {
        this.scaleOpen.set(false);
        this.load();
      },
    });
  }

  restart(): void {
    const target = this.target();

    if (!target) return;

    this.actions.run(this.facade.restart(this.swarm().id, target.id, this.adminMode()), {
      success: this.t.restarted,
      done: () => this.load(),
    });
  }

  loadLogs(): void {
    const target = this.target();

    if (!target) return;

    this.logs.set(null);
    this.actions.run(this.facade.logs(this.swarm().id, target.id, this.adminMode()), {
      done: (lines) => this.logs.set(lines),
    });
  }
}
