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
import { CustomerSelectDirective } from '@forepath/decabill/frontend/util-contributor-host';
import {
  FpcAlertComponent,
  FpcButtonComponent,
  FpcFormControlComponent,
  FpcFormFieldComponent,
  FpcItemCardComponent,
  FpcModalComponent,
  FpcModalFooterDirective,
} from '@forepath/shared/frontend/ui-components';

import { containersErrorMessage } from '../../labels/container-swarms.labels';
import { SwarmsFacade } from '../../state/swarms/swarms.facade';
import type { Swarm, SwarmDetail, SwarmOptions } from '../../types/container-swarms.types';
import { eligibleServers, toAssignments } from '../../utils/swarm-servers-fields.utils';
import { SwarmServersFieldsComponent } from '../swarm-servers-fields/swarm-servers-fields.component';

const NAME_PATTERN = /^[\p{L}\p{N}][\p{L}\p{N} _.,:()/+-]*$/u;

/** Defines a swarm (nothing happens on the servers before two of them are ready) or renames one. */
@Component({
  selector: 'decabill-swarm-form-modal',
  imports: [
    CustomerSelectDirective,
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
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SwarmFormModalComponent {
  private readonly facade = inject(SwarmsFacade);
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
    create: $localize`:@@container-manager-swarm-create:Create swarm`,
    edit: $localize`:@@container-manager-swarm-edit:Edit swarm`,
    save: $localize`:@@container-manager-save:Save`,
    details: $localize`:@@container-manager-swarm-details:Details`,
    customer: $localize`:@@container-manager-swarm-customer:Customer`,
    name: $localize`:@@container-manager-swarm-name:Name`,
    invalidName: $localize`:@@container-manager-swarm-invalidName:Letters, digits, spaces and . , : ( ) / + - _ only.`,
    description: $localize`:@@container-manager-swarm-description:Description`,
    network: $localize`:@@container-manager-swarm-network:Network`,
    networkHint: $localize`:@@container-manager-swarm-networkHint:The servers talk to each other over this Interconnect network. It cannot be changed later.`,
    noNetworks: $localize`:@@container-manager-swarm-noNetworks:A swarm needs an Interconnect network. Create one under Networks first.`,
    servers: $localize`:@@container-manager-swarm-servers:Servers`,
    plannedHint: $localize`:@@container-manager-swarm-plannedHint:The swarm starts on its own once two servers are ready, one of them a manager. You can add servers and stacks now or later.`,
  };

  readonly busy = signal(false);
  readonly error = signal<string | null>(null);
  readonly options = signal<SwarmOptions | null>(null);
  readonly customer = signal('');
  readonly networkId = signal('');
  readonly selected = signal<string[]>([]);
  readonly managers = signal<string[]>([]);
  readonly choosesCustomer = computed(() => this.adminMode() && !this.swarm() && !this.ownerId());
  readonly name = signal('');
  readonly description = signal('');

  constructor() {
    effect(() => {
      if (!this.open()) return;

      untracked(() => this.reset());
    });
  }

  nameValid(): boolean {
    return NAME_PATTERN.test(this.name().trim());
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
    const input = { name: this.name().trim(), description: this.description().trim() };
    const owner = this.ownerId() || this.customer();

    this.busy.set(true);
    this.error.set(null);
    (swarm
      ? this.facade.update(swarm.id, input, this.adminMode())
      : this.facade.create(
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

    this.name.set(swarm?.name ?? '');
    this.description.set(swarm?.description ?? '');
    this.error.set(null);
    this.customer.set('');
    this.options.set(null);
    this.networkId.set('');
    this.selected.set([]);
    this.managers.set([]);

    if (!swarm && !this.choosesCustomer()) this.loadOptions(this.ownerId() ?? undefined);
  }

  private loadOptions(userId?: string): void {
    this.facade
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
