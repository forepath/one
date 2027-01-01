import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  effect,
  inject,
  input,
  model,
  output,
  signal,
  untracked,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NotifyService } from '@forepath/shared/frontend/data-access-notification-center';
import {
  FpcAlertComponent,
  FpcButtonComponent,
  FpcEmptyStateComponent,
  FpcItemCardComponent,
  FpcModalComponent,
  FpcModalFooterDirective,
} from '@forepath/shared/frontend/ui-components';
import { map, type Observable } from 'rxjs';

import { ResourceLimitsFieldsComponent } from '../../../shared/resource-limits-fields/resource-limits-fields.component';
import {
  fromLimitsRow,
  limitsProblems,
  memoryLimitSum,
  NO_RESOURCE_LIMITS,
  sameLimits,
  toLimitsRow,
  type HostResources,
  type ResourceLimitsRow,
} from '../../../shared/resource-limits-fields/resource-limits.util';
import { ContainerManagerService } from '../container-manager.service';
import type { ContainerManagerContainer, ContainerManagerHost } from '../container-manager.types';
import { containersErrorMessage } from '../swarms/container-swarms.labels';
import { ContainerSwarmsService } from '../swarms/container-swarms.service';
import type { ComposeServiceLimits, ContainerLimits } from '../swarms/container-swarms.types';

/** What gets limits: one container (changed live), or the services of a compose project or a stack (redeployed). */
export type ContainerLimitsTarget =
  | { kind: 'container'; subscriptionId: string; itemId: string; container: ContainerManagerContainer }
  | { kind: 'compose'; subscriptionId: string; itemId: string; name: string }
  | { kind: 'stack'; swarmId: string; stackId: string; name: string };

@Component({
  selector: 'framework-container-limits-modal',
  standalone: true,
  imports: [
    FpcAlertComponent,
    FpcButtonComponent,
    FpcEmptyStateComponent,
    FpcItemCardComponent,
    FpcModalComponent,
    FpcModalFooterDirective,
    ResourceLimitsFieldsComponent,
  ],
  templateUrl: './container-limits-modal.component.html',
  changeDetection: ChangeDetectionStrategy.Eager,
})
export class ContainerLimitsModalComponent {
  private readonly containers = inject(ContainerManagerService);
  private readonly swarms = inject(ContainerSwarmsService);
  private readonly notify = inject(NotifyService);
  private readonly destroyRef = inject(DestroyRef);

  readonly open = model(false);
  readonly target = input<ContainerLimitsTarget | null>(null);
  readonly adminMode = input(false);
  /** The server the containers run on; left out for stacks, which run on several. */
  readonly server = input<ContainerManagerHost | null>(null);
  readonly saved = output<void>();

  readonly t = {
    title: $localize`:@@featureContainerManager-limitsTitle:Resource limits`,
    card: $localize`:@@featureContainerManager-limitsCard:Limits`,
    save: $localize`:@@featureContainerManager-save:Save`,
    saveDeploy: $localize`:@@featureContainerManager-saveDeploy:Save and deploy`,
    redeployHint: $localize`:@@featureContainerManager-limitsRedeployHint:The limits are written to the compose file. Changed services are recreated and briefly unavailable.`,
    empty: $localize`:@@featureContainerManager-limitsEmpty:The compose file has no services.`,
    dynamic: $localize`:@@featureContainerManager-limitsDynamic:Set by a variable: change it in the compose file`,
    saved: $localize`:@@featureContainerManager-limitsSaved:The limits were saved.`,
  };

  readonly loading = signal(false);
  readonly busy = signal(false);
  readonly error = signal<string | null>(null);
  readonly rows = signal<ResourceLimitsRow[]>([]);
  readonly revision = signal(0);
  private readonly original = signal<ComposeServiceLimits[]>([]);

  readonly title = computed(() => {
    const target = this.target();
    const name = target?.kind === 'container' ? target.container.name : target?.name;

    return name ? `${this.t.title}: ${name}` : this.t.title;
  });
  readonly replicas = computed(() =>
    Object.fromEntries(this.original().map(({ service, replicas }) => [service, replicas])),
  );
  /** The server without the containers that are edited here. */
  readonly host = computed((): HostResources | null => {
    const server = this.server();

    if (!server) return null;

    return {
      memoryBytes: server.memoryBytes,
      limitedMemoryBytes: Math.max(0, server.limitedMemoryBytes - memoryLimitSum(this.original())),
    };
  });

  constructor() {
    effect(() => {
      const target = this.target();

      if (!this.open() || !target) return;

      untracked(() => this.load(target));
    });
  }

  valid(): boolean {
    this.revision();

    return this.rows().length > 0 && this.rows().every((row) => limitsProblems(row).length === 0);
  }

  save(): void {
    const target = this.target();

    if (!target || this.busy() || !this.valid()) return;

    const changed = this.changes();

    if (Object.keys(changed).length === 0) {
      this.open.set(false);

      return;
    }

    this.busy.set(true);
    this.error.set(null);
    this.store(target, changed)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.busy.set(false);
          this.notify.success(this.t.saved);
          this.saved.emit();
          this.open.set(false);
        },
        error: (error: unknown) => {
          this.busy.set(false);
          this.error.set(containersErrorMessage(error));
        },
      });
  }

  /** Only what differs: other services keep theirs. */
  private changes(): Record<string, ContainerLimits> {
    const originals = new Map(this.original().map((entry) => [entry.service, entry]));

    return Object.fromEntries(
      this.rows().flatMap((row) => {
        const original = originals.get(row.name) ?? NO_RESOURCE_LIMITS;
        const limits = fromLimitsRow(row, original);

        return row.locked || sameLimits(limits, original) ? [] : [[row.name, limits]];
      }),
    );
  }

  private store(target: ContainerLimitsTarget, changed: Record<string, ContainerLimits>): Observable<unknown> {
    const admin = this.adminMode();

    switch (target.kind) {
      case 'container':
        return this.containers.updateContainerLimits(
          target.subscriptionId,
          target.itemId,
          target.container.id,
          changed[target.container.name] as ContainerLimits,
          admin,
        );
      case 'compose':
        return this.containers.updateComposeLimits(target.subscriptionId, target.itemId, target.name, changed, admin);
      case 'stack':
        return this.swarms.updateStackLimits(target.swarmId, target.stackId, changed, admin);
    }
  }

  private load(target: ContainerLimitsTarget): void {
    this.error.set(null);

    if (target.kind === 'container') {
      const { name, limits } = target.container;

      this.show([{ service: name, replicas: 1, dynamic: false, ...(limits ?? NO_RESOURCE_LIMITS) }]);

      return;
    }

    this.loading.set(true);
    this.rows.set([]);
    (target.kind === 'compose'
      ? this.containers.getComposeLimits(target.subscriptionId, target.itemId, target.name, this.adminMode())
      : this.swarms
          .getStack(target.swarmId, target.stackId, this.adminMode())
          .pipe(map(({ limits }) => ({ services: limits })))
    )
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: ({ services }) => {
          this.loading.set(false);
          this.show(services);
        },
        error: (error: unknown) => {
          this.loading.set(false);
          this.error.set(containersErrorMessage(error));
        },
      });
  }

  private show(services: ComposeServiceLimits[]): void {
    this.original.set(services);
    this.rows.set(
      services.map((entry) =>
        toLimitsRow(entry.service, entry, entry.dynamic ? { locked: true, note: this.t.dynamic } : {}),
      ),
    );
  }
}
