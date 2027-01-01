import { ChangeDetectionStrategy, Component, computed, DestroyRef, inject, input, OnInit, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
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

import { LogOutputComponent } from '../../../../../../shared/log-output/log-output.component';
import { containersErrorMessage, serviceState } from '../../../container-swarms.labels';
import { ContainerSwarmsService } from '../../../container-swarms.service';
import type { SwarmDetail, SwarmService, SwarmServiceTask } from '../../../container-swarms.types';
import { SwarmActionRunner } from '../../../swarm-action-runner';

const POLL_MS = 15_000;
const MAX_REPLICAS = 1000;

/** Services that run in the swarm; a click shows on which servers their containers are. */
@Component({
  host: { class: 'd-flex flex-column flex-grow-1 min-h-0' },
  selector: 'framework-swarm-services-tab',
  standalone: true,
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
  providers: [SwarmActionRunner],
  templateUrl: './swarm-services-tab.component.html',
  changeDetection: ChangeDetectionStrategy.Eager,
})
export class SwarmServicesTabComponent implements OnInit {
  private readonly service = inject(ContainerSwarmsService);
  private readonly actions = inject(SwarmActionRunner);
  private readonly destroyRef = inject(DestroyRef);

  readonly swarm = input.required<SwarmDetail>();
  readonly adminMode = input(false);
  readonly editable = input(true);

  readonly t = {
    title: $localize`:@@featureContainerSwarm-tabServices:Services`,
    empty: $localize`:@@featureContainerSwarm-noServices:No services run in this swarm.`,
    tasks: $localize`:@@featureContainerSwarm-showTasks:Show containers`,
    noTasks: $localize`:@@featureContainerSwarm-noTasks:No containers.`,
    scale: $localize`:@@featureContainerSwarm-scale:Scale service`,
    replicas: $localize`:@@featureContainerSwarm-replicas:Number of containers`,
    scaleHint: $localize`:@@featureContainerSwarm-scaleHint:Deploying the stack again sets the number from its compose file.`,
    restart: $localize`:@@featureContainerSwarm-restart:Restart service`,
    restarted: $localize`:@@featureContainerSwarm-restarted:The service is being restarted.`,
    logs: $localize`:@@featureContainerSwarm-logs:Show logs`,
    noLogs: $localize`:@@featureContainerManager-noLogs:No log output yet.`,
    refresh: $localize`:@@featureContainerManager-refresh:Refresh`,
    details: $localize`:@@featureContainerSwarm-details:Details`,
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
  readonly logsTitle = computed(() => `${$localize`:@@featureContainerSwarm-logsTitle:Logs`}: ${this.target()?.name}`);
  readonly restartText = computed(() => {
    const name = this.target()?.name ?? '';

    return $localize`:@@featureContainerSwarm-restartText:The containers of ${name}:service: are recreated one after another.`;
  });
  /** Local data nobody protects: somebody deployed the service by hand. */
  readonly unprotectedText = computed(() => {
    const names = this.services()
      .filter(({ unprotected }) => unprotected)
      .map(({ name }) => name)
      .join(', ');

    return names
      ? $localize`:@@featureContainerSwarm-unprotected:Not protected: ${names}:services: keeps local data, but was not deployed as a stack here. It can start without its data on another server.`
      : null;
  });
  readonly maxReplicas = MAX_REPLICAS;
  replicas: number | string = 1;
  private request?: Subscription;

  readonly columns: FpcTableColumn<SwarmService>[] = [
    {
      id: 'state',
      label: $localize`:@@featureContainerSwarm-colState:State`,
      type: 'state',
      state: serviceState,
    },
    { id: 'name', label: $localize`:@@featureContainerSwarm-name:Name`, value: ({ name }) => name, required: true },
    {
      id: 'stack',
      label: $localize`:@@featureContainerSwarm-colStack:Stack`,
      value: ({ stack }) => stack ?? '-',
      priority: 2,
    },
    {
      id: 'image',
      label: $localize`:@@featureContainerManager-colImage:Image`,
      value: ({ image }) => image,
      priority: 2,
    },
    {
      id: 'replicas',
      label: $localize`:@@featureContainerSwarm-colTasks:Containers`,
      value: ({ running, replicas }) => `${running} / ${replicas}`,
      align: 'end',
    },
    {
      id: 'ports',
      label: $localize`:@@featureContainerManager-factPorts:Ports`,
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

  constructor() {
    interval(POLL_MS)
      .pipe(takeUntilDestroyed())
      .subscribe(() => this.load());
  }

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
    this.request = this.service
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
        this.replicas = service.replicas;
        this.scaleOpen.set(true);
        break;
      case 'restart':
        this.restartOpen.set(true);
        break;
    }
  }

  replicasValid(): boolean {
    const replicas = Number(this.replicas);

    return (
      String(this.replicas).trim() !== '' && Number.isInteger(replicas) && replicas >= 0 && replicas <= MAX_REPLICAS
    );
  }

  scale(): void {
    const target = this.target();

    if (!target || !this.replicasValid()) return;

    this.actions.run(this.service.scale(this.swarm().id, target.id, Number(this.replicas), this.adminMode()), {
      done: () => {
        this.scaleOpen.set(false);
        this.load();
      },
    });
  }

  restart(): void {
    const target = this.target();

    if (!target) return;

    this.actions.run(this.service.restart(this.swarm().id, target.id, this.adminMode()), {
      success: this.t.restarted,
      done: () => this.load(),
    });
  }

  loadLogs(): void {
    const target = this.target();

    if (!target) return;

    this.logs.set(null);
    this.actions.run(this.service.logs(this.swarm().id, target.id, this.adminMode()), {
      done: (lines) => this.logs.set(lines),
    });
  }
}
