import { CommonModule } from '@angular/common';
import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, input, signal } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { NotifyService } from '@forepath/shared/frontend/data-access-notification-center';
import {
  FpcBadgeComponent,
  FpcButtonComponent,
  FpcConfirmDialogComponent,
  FpcDataTableComponent,
  FpcEmptyStateComponent,
  FpcFormControlComponent,
  FpcFormFieldComponent,
  FpcItemCardComponent,
  FpcModalComponent,
  FpcModalFooterDirective,
  FpcTableCellDirective,
  type FpcMenuItem,
  type FpcTableColumn,
} from '@forepath/shared/frontend/ui-components';

import { InterconnectExternalConfigModalComponent } from '../../../interconnect-external-config-modal/interconnect-external-config-modal.component';
import { InterconnectExternalMemberModalComponent } from '../../../interconnect-external-member-modal/interconnect-external-member-modal.component';
import { INTERCONNECT_MAX_NAME_LENGTH } from '../../../interconnect.constants';
import { normalizeInterconnectError } from '../../../interconnect.errors';
import { memberStatusBadge, roleLabels, syncStatusBadge } from '../../../interconnect.labels';
import { InterconnectService } from '../../../interconnect.service';
import type {
  InterconnectJoinableService,
  InterconnectMember,
  InterconnectMemberRole,
  InterconnectNetworkDetail,
} from '../../../interconnect.types';
import { hasTransitMember } from '../../../interconnect.utils';
import { InterconnectFacade } from '../../../state/interconnect.facade';

/** Members of a network: servers (services with the add-on) and external devices. */
@Component({
  // Flex child of the tab body: the table fills the tab, so its empty state centres vertically.
  host: { class: 'd-flex flex-column flex-grow-1 min-h-0' },
  selector: 'framework-interconnect-members-tab',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    FpcBadgeComponent,
    FpcButtonComponent,
    FpcConfirmDialogComponent,
    FpcDataTableComponent,
    FpcEmptyStateComponent,
    FpcFormControlComponent,
    FpcFormFieldComponent,
    FpcItemCardComponent,
    FpcModalComponent,
    FpcModalFooterDirective,
    FpcTableCellDirective,
    InterconnectExternalConfigModalComponent,
    InterconnectExternalMemberModalComponent,
  ],
  templateUrl: './interconnect-members-tab.component.html',
  changeDetection: ChangeDetectionStrategy.Eager,
})
export class InterconnectMembersTabComponent {
  private readonly facade = inject(InterconnectFacade);
  private readonly api = inject(InterconnectService);
  private readonly notify = inject(NotifyService);
  private readonly destroyRef = inject(DestroyRef);

  readonly detail = input.required<InterconnectNetworkDetail>();
  readonly writable = input(false);
  readonly adminMode = input(false);

  readonly pending = toSignal(this.facade.pending$, { initialValue: null });
  readonly roleLabels = roleLabels();
  readonly syncStatusBadge = syncStatusBadge;
  readonly maxNameLength = INTERCONNECT_MAX_NAME_LENGTH;

  readonly t = {
    title: $localize`:@@featureInterconnect-tabMembers:Members`,
    addServer: $localize`:@@featureInterconnect-addServer:Add server`,
    addExternal: $localize`:@@featureInterconnect-addExternal:Add external device`,
    empty: $localize`:@@featureInterconnect-noMembers:No members yet. Add servers that run the Interconnect add-on.`,
    colState: $localize`:@@featureInterconnect-colState:State`,
    colName: $localize`:@@featureInterconnect-colName:Name`,
    colKind: $localize`:@@featureInterconnect-colKind:Type`,
    colRole: $localize`:@@featureInterconnect-colRole:Role`,
    colAddress: $localize`:@@featureInterconnect-colAddress:Overlay address`,
    colEndpoint: $localize`:@@featureInterconnect-colEndpoint:Reachable at`,
    colPublicKey: $localize`:@@featureInterconnect-colPublicKey:Public key`,
    colSync: $localize`:@@featureInterconnect-colSync:Configuration`,
    colError: $localize`:@@featureInterconnect-colError:Error`,
    server: $localize`:@@featureInterconnect-kindServer:Server`,
    external: $localize`:@@featureInterconnect-kindExternal:External device`,
    edit: $localize`:@@featureInterconnect-editMember:Edit member`,
    config: $localize`:@@featureInterconnect-showConfig:Configuration`,
    remove: $localize`:@@featureInterconnect-removeMember:Remove member`,
    removeText: $localize`:@@featureInterconnect-removeMemberText:The member leaves the network: its links are removed and the other members are updated.`,
    service: $localize`:@@featureInterconnect-service:Service`,
    serviceHint: $localize`:@@featureInterconnect-serviceHint:Services with the Interconnect add-on that are not in this network yet.`,
    noServices: $localize`:@@featureInterconnect-noJoinableServices:None of your services with the Interconnect add-on is left to add. Order the add-on for a service first.`,
    noOwnerServices: $localize`:@@featureInterconnect-noOwnerJoinableServices:None of the network owner's services with the Interconnect add-on is left to add.`,
    suspended: $localize`:@@featureInterconnect-serviceSuspended:suspended`,
    role: $localize`:@@featureInterconnect-colRole:Role`,
    roleHint: $localize`:@@featureInterconnect-roleHint:Hubs carry the traffic of members and external devices; gateways also announce subnets and connect peerings.`,
    name: $localize`:@@featureInterconnect-joinName:Name in the network`,
    nameHint: $localize`:@@featureInterconnect-joinNameHint:Empty for the service name.`,
    membership: $localize`:@@featureInterconnect-joinCard:Membership`,
    add: $localize`:@@featureInterconnect-add:Add`,
    save: $localize`:@@featureInterconnect-save:Save`,
    needsTransit: $localize`:@@featureInterconnect-needsTransit:External devices connect to hubs and gateways only: give at least one server the role hub or gateway first.`,
  };

  readonly roleOptions = (['member', 'hub', 'gateway'] as const).map((value) => ({
    value,
    label: this.roleLabels[value],
  }));

  readonly busy = computed(() => this.pending() !== null);
  readonly canAddExternal = computed(() => hasTransitMember(this.detail().members));

  readonly columns: FpcTableColumn<InterconnectMember>[] = [
    { id: 'state', label: this.t.colState, type: 'state', state: (member) => memberStatusBadge(member.status) },
    { id: 'name', label: this.t.colName, value: (member) => member.name, required: true },
    {
      id: 'kind',
      label: this.t.colKind,
      value: (member) => (member.kind === 'external' ? this.t.external : this.t.server),
      priority: 2,
    },
    { id: 'role', label: this.t.colRole, value: (member) => this.roleLabels[member.role] ?? member.role },
    {
      id: 'address',
      label: this.t.colAddress,
      value: (member) => [member.ipv4Address, member.ipv6Address].filter(Boolean).join(', '),
      mono: true,
    },
    {
      id: 'endpoint',
      label: this.t.colEndpoint,
      value: (member) =>
        member.endpointHost ? `${member.endpointHost}${member.listenPort ? `:${member.listenPort}` : ''}` : '-',
      mono: true,
      hidden: true,
    },
    {
      id: 'publicKey',
      label: this.t.colPublicKey,
      value: (member) => member.publicKey ?? '-',
      mono: true,
      hidden: true,
    },
    { id: 'sync', label: this.t.colSync, value: (member) => syncStatusBadge(member.syncStatus).label },
    { id: 'error', label: this.t.colError, value: (member) => member.error ?? '', priority: 3 },
  ];

  readonly rowMenu = (member: InterconnectMember): FpcMenuItem[] => [
    ...(member.kind === 'external' ? [{ id: 'config', label: this.t.config, icon: 'file-earmark-code' }] : []),
    ...(this.writable()
      ? [
          { id: 'edit', label: this.t.edit, icon: 'pencil' },
          { id: 'remove', label: this.t.remove, icon: 'trash', danger: true, dividerBefore: true },
        ]
      : []),
  ];

  // ---- modals ----
  readonly serverOpen = signal(false);
  readonly services = signal<InterconnectJoinableService[]>([]);
  readonly servicesLoading = signal(false);
  serviceKey = '';
  serverRole: InterconnectMemberRole = 'member';
  serverName = '';

  readonly externalOpen = signal(false);
  readonly configOpen = signal(false);
  readonly configMember = signal<InterconnectMember | null>(null);

  readonly editOpen = signal(false);
  readonly editMember = signal<InterconnectMember | null>(null);
  editName = '';
  editRole: InterconnectMemberRole = 'member';

  readonly confirmOpen = signal(false);
  private removeTarget: InterconnectMember | null = null;

  /** Customers add their own services; admins those of the network owner (suspended ones included). */
  openAddServer(): void {
    const network = this.detail();
    const present = new Set(network.members.map((member) => member.itemId));
    const admin = this.adminMode();

    this.serviceKey = '';
    this.serverRole = 'member';
    this.serverName = '';
    this.services.set([]);
    this.servicesLoading.set(true);
    this.serverOpen.set(true);
    this.api
      .listJoinableServices(admin, admin ? network.userId : undefined)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (services) => {
          const free = services.filter(
            (service) =>
              !present.has(service.itemId) &&
              !service.memberships.includes(network.id) &&
              (admin || !service.suspended),
          );

          this.services.set(free);
          this.serviceKey = free[0] ? this.keyOf(free[0]) : '';
          this.servicesLoading.set(false);
        },
        error: (error) => {
          this.servicesLoading.set(false);
          this.serverOpen.set(false);
          this.notify.error(normalizeInterconnectError(error));
        },
      });
  }

  keyOf(service: InterconnectJoinableService): string {
    return `${service.subscriptionId}/${service.itemId}`;
  }

  submitServer(): void {
    const service = this.services().find((candidate) => this.keyOf(candidate) === this.serviceKey);

    if (!service) return;

    this.facade.mutate({
      type: 'addServerMember',
      networkId: this.detail().id,
      subscriptionId: service.subscriptionId,
      itemId: service.itemId,
      role: this.serverRole,
      ...(this.serverName.trim() ? { name: this.serverName.trim() } : {}),
    });
    this.serverOpen.set(false);
  }

  onRowAction(member: InterconnectMember, action: string): void {
    switch (action) {
      case 'config':
        this.configMember.set(member);
        this.configOpen.set(true);
        break;
      case 'edit':
        this.editMember.set(member);
        this.editName = member.name;
        this.editRole = member.role;
        this.editOpen.set(true);
        break;
      case 'remove':
        this.removeTarget = member;
        this.confirmOpen.set(true);
        break;
    }
  }

  editValid(): boolean {
    const name = this.editName.trim();

    return !!name && name.length <= INTERCONNECT_MAX_NAME_LENGTH;
  }

  submitEdit(): void {
    const member = this.editMember();

    if (!member || !this.editValid()) return;

    this.facade.mutate({
      type: 'updateMember',
      networkId: member.networkId,
      memberId: member.id,
      ...(this.editName.trim() !== member.name ? { name: this.editName.trim() } : {}),
      ...(member.kind === 'server' && this.editRole !== member.role ? { role: this.editRole } : {}),
    });
    this.editOpen.set(false);
  }

  confirmRemove(): void {
    const target = this.removeTarget;

    this.confirmOpen.set(false);
    this.removeTarget = null;

    if (target) this.facade.mutate({ type: 'removeMember', networkId: target.networkId, memberId: target.id });
  }

  cancelRemove(): void {
    this.confirmOpen.set(false);
    this.removeTarget = null;
  }
}
