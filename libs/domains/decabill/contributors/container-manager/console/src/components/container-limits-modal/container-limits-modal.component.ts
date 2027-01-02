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
import {
  fromLimitsRow,
  type HostResources,
  limitsProblems,
  memoryLimitSum,
  NO_RESOURCE_LIMITS,
  ResourceLimitsFieldsComponent,
  type ResourceLimitsRow,
  sameLimits,
  toLimitsRow,
} from '@forepath/decabill/frontend/ui-server-resources';
import {
  FpcAlertComponent,
  FpcButtonComponent,
  FpcEmptyStateComponent,
  FpcItemCardComponent,
  FpcModalComponent,
  FpcModalFooterDirective,
} from '@forepath/shared/frontend/ui-components';
import { NOTIFY } from '@forepath/shared/frontend/util-contributor-ui';

import { containersErrorMessage } from '../../labels/container-swarms.labels';
import { ContainerLimitsFacade } from '../../state/container-limits/container-limits.facade';
import type { ContainerLimitsTarget } from '../../types/container-limits.types';
import type { ContainerManagerHost } from '../../types/container-manager.types';
import type { ComposeServiceLimits, ContainerLimits } from '../../types/container-swarms.types';

@Component({
  selector: 'decabill-container-limits-modal',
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
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ContainerLimitsModalComponent {
  private readonly facade = inject(ContainerLimitsFacade);
  private readonly notify = inject(NOTIFY);
  private readonly destroyRef = inject(DestroyRef);

  readonly open = model(false);
  readonly target = input<ContainerLimitsTarget | null>(null);
  readonly adminMode = input(false);
  /** The server the containers run on; left out for stacks, which run on several. */
  readonly server = input<ContainerManagerHost | null>(null);
  readonly saved = output<void>();

  readonly t = {
    title: $localize`:@@container-manager-limitsTitle:Resource limits`,
    card: $localize`:@@container-manager-limitsCard:Limits`,
    save: $localize`:@@container-manager-save:Save`,
    saveDeploy: $localize`:@@container-manager-saveDeploy:Save and deploy`,
    redeployHint: $localize`:@@container-manager-limitsRedeployHint:The limits are written to the compose file. Changed services are recreated and briefly unavailable.`,
    empty: $localize`:@@container-manager-limitsEmpty:The compose file has no services.`,
    dynamic: $localize`:@@container-manager-limitsDynamic:Set by a variable: change it in the compose file`,
    saved: $localize`:@@container-manager-limitsSaved:The limits were saved.`,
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
    this.facade
      .save(target, changed, this.adminMode())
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

  private load(target: ContainerLimitsTarget): void {
    this.error.set(null);

    this.loading.set(true);
    this.rows.set([]);
    this.facade
      .load(target, this.adminMode())
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (services) => {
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
