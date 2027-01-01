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
import { FormsModule } from '@angular/forms';
import {
  FpcAlertComponent,
  FpcButtonComponent,
  FpcFormControlComponent,
  FpcFormFieldComponent,
  FpcItemCardComponent,
  FpcModalComponent,
  FpcModalFooterDirective,
} from '@forepath/shared/frontend/ui-components';

import { BillingAdminUserSelectComponent } from '../../../../billing-admin-user-select/billing-admin-user-select.component';
import { containersErrorMessage } from '../container-swarms.labels';
import { ContainerSwarmsService } from '../container-swarms.service';
import type { Swarm, SwarmDetail, SwarmOptions } from '../container-swarms.types';
import {
  eligibleServers,
  SwarmServersFieldsComponent,
  toAssignments,
} from '../swarm-servers-fields/swarm-servers-fields.component';

const NAME_PATTERN = /^[\p{L}\p{N}][\p{L}\p{N} _.,:()/+-]*$/u;

/** Defines a swarm (nothing happens on the servers before two of them are ready) or renames one. */
@Component({
  selector: 'framework-swarm-form-modal',
  standalone: true,
  imports: [
    BillingAdminUserSelectComponent,
    FormsModule,
    FpcAlertComponent,
    FpcButtonComponent,
    FpcFormControlComponent,
    FpcFormFieldComponent,
    FpcItemCardComponent,
    FpcModalComponent,
    FpcModalFooterDirective,
    SwarmServersFieldsComponent,
  ],
  templateUrl: './swarm-form-modal.component.html',
  changeDetection: ChangeDetectionStrategy.Eager,
})
export class SwarmFormModalComponent {
  private readonly service = inject(ContainerSwarmsService);
  private readonly destroyRef = inject(DestroyRef);

  readonly open = model(false);
  /** Swarm to edit; null creates one. */
  readonly swarm = input<Swarm | null>(null);
  readonly adminMode = input(false);
  /** Owner, where it is known (administrators choose a customer otherwise). */
  readonly ownerId = input<string | null>(null);
  /** Server that is the first manager (service tab). */
  readonly server = input<string | null>(null);
  readonly saved = output<SwarmDetail>();

  readonly t = {
    create: $localize`:@@featureContainerSwarm-create:Create swarm`,
    edit: $localize`:@@featureContainerSwarm-edit:Edit swarm`,
    save: $localize`:@@featureContainerManager-save:Save`,
    details: $localize`:@@featureContainerSwarm-details:Details`,
    customer: $localize`:@@featureContainerSwarm-customer:Customer`,
    name: $localize`:@@featureContainerSwarm-name:Name`,
    invalidName: $localize`:@@featureContainerSwarm-invalidName:Letters, digits, spaces and . , : ( ) / + - _ only.`,
    description: $localize`:@@featureContainerSwarm-description:Description`,
    network: $localize`:@@featureContainerSwarm-network:Network`,
    networkHint: $localize`:@@featureContainerSwarm-networkHint:The servers talk to each other over this Interconnect network. It cannot be changed later.`,
    noNetworks: $localize`:@@featureContainerSwarm-noNetworks:A swarm needs an Interconnect network. Create one under Networks first.`,
    servers: $localize`:@@featureContainerSwarm-servers:Servers`,
    plannedHint: $localize`:@@featureContainerSwarm-plannedHint:The swarm starts on its own once two servers are ready, one of them a manager. You can add servers and stacks now or later.`,
  };

  readonly busy = signal(false);
  readonly error = signal<string | null>(null);
  readonly options = signal<SwarmOptions | null>(null);
  readonly customer = signal('');
  readonly networkId = signal('');
  readonly selected = signal<string[]>([]);
  readonly managers = signal<string[]>([]);
  readonly choosesCustomer = computed(() => this.adminMode() && !this.swarm() && !this.ownerId());
  name = '';
  description = '';

  constructor() {
    effect(() => {
      if (!this.open()) return;

      untracked(() => this.reset());
    });
  }

  nameValid(): boolean {
    return NAME_PATTERN.test(this.name.trim());
  }

  valid(): boolean {
    return this.nameValid() && (!!this.swarm() || !!this.networkId());
  }

  chooseCustomer(userId: string): void {
    this.customer.set(userId);
    this.options.set(null);
    this.networkId.set('');

    if (userId) this.loadOptions(userId);
  }

  /** Servers that cannot use the new network are dropped. */
  chooseNetwork(networkId: string): void {
    this.networkId.set(networkId);

    const eligible = new Set(eligibleServers(this.options(), networkId).map(({ itemId }) => itemId));
    const server = this.server();

    this.selected.update((ids) => ids.filter((id) => eligible.has(id)));

    if (this.selected().length === 0 && server && eligible.has(server)) this.selected.set([server]);

    this.managers.update((ids) => ids.filter((id) => eligible.has(id)));

    if (this.managers().length === 0) this.managers.set(this.selected().slice(0, 1));
  }

  save(): void {
    if (!this.valid() || this.busy()) return;

    const swarm = this.swarm();
    const input = { name: this.name.trim(), description: this.description.trim() };
    const owner = this.ownerId() || this.customer();

    this.busy.set(true);
    this.error.set(null);
    (swarm
      ? this.service.update(swarm.id, input, this.adminMode())
      : this.service.create(
          {
            ...input,
            networkId: this.networkId(),
            nodes: toAssignments(this.options(), this.selected(), this.managers()),
            ...(this.adminMode() ? { userId: owner } : {}),
          },
          this.adminMode(),
        )
    )
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (detail) => {
          this.busy.set(false);
          this.open.set(false);
          this.saved.emit(detail);
        },
        error: (error: unknown) => {
          this.busy.set(false);
          this.error.set(containersErrorMessage(error));
        },
      });
  }

  private reset(): void {
    const swarm = this.swarm();

    this.name = swarm?.name ?? '';
    this.description = swarm?.description ?? '';
    this.error.set(null);
    this.customer.set('');
    this.options.set(null);
    this.networkId.set('');
    this.selected.set([]);
    this.managers.set([]);

    if (!swarm && !this.choosesCustomer()) this.loadOptions(this.ownerId() ?? undefined);
  }

  private loadOptions(userId?: string): void {
    this.service
      .options(this.adminMode(), userId)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (options) => {
          const server = options.servers.find(({ itemId }) => itemId === this.server());

          this.options.set(options);
          // The network the server is in already, if there is one.
          this.chooseNetwork(
            (options.networks.find(({ id }) => server?.networkIds.includes(id)) ?? options.networks[0])?.id ?? '',
          );
        },
        error: (error: unknown) => this.error.set(containersErrorMessage(error)),
      });
  }
}
