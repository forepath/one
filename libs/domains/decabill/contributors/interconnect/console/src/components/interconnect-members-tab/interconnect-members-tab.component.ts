import { CommonModule } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, DestroyRef, inject, input, signal } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import {
  FpcBadgeComponent,
  FpcButtonComponent,
  FpcConfirmDialogComponent,
  FpcDataTableComponent,
  FpcEmptyStateComponent,
  FpcFormControlComponent,
  FpcFormFieldComponent,
  FpcItemCardComponent,
  type FpcMenuItem,
  FpcModalComponent,
  FpcModalFooterDirective,
  FpcTableCellDirective,
  type FpcTableColumn,
} from '@forepath/shared/frontend/ui-components';
import { NOTIFY } from '@forepath/shared/frontend/util-contributor-ui';

import { INTERCONNECT_MAX_NAME_LENGTH } from '../../constants/interconnect-limits.constants';
import { IDLE_LOOKUP } from '../../constants/interconnect-lookups.constants';
import { memberStatusBadge, syncStatusBadge } from '../../labels/interconnect-badges.labels';
import { roleLabels } from '../../labels/interconnect.labels';
import { InterconnectFacade } from '../../state/interconnect/interconnect.facade';
import { InterconnectLookupsFacade } from '../../state/interconnect-lookups/interconnect-lookups.facade';
import type {
  InterconnectJoinableService,
  InterconnectMember,
  InterconnectMemberRole,
  InterconnectNetworkDetail,
} from '../../types/interconnect.types';
import { hasTransitMember } from '../../utils/interconnect-members.utils';
import { InterconnectExternalConfigModalComponent } from '../interconnect-external-config-modal/interconnect-external-config-modal.component';
import { InterconnectExternalMemberModalComponent } from '../interconnect-external-member-modal/interconnect-external-member-modal.component';

/** Members of a network: servers (services with the add-on) and external devices. */
@Component({
  // Flex child of the tab body: the table fills the tab, so its empty state centres vertically.
  host: { class: 'd-flex flex-column flex-grow-1 min-h-0' },
  selector: 'decabill-interconnect-members-tab',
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
  private readonly lookups = inject(InterconnectLookupsFacade);
  private readonly notify = inject(NOTIFY);
  private readonly destroyRef = inject(DestroyRef);

  readonly detail = input.required<InterconnectNetworkDetail>();
  readonly writable = input(false);
  readonly adminMode = input(false);

  readonly pending = toSignal(this.facade.pending$, { initialValue: null });
  readonly roleLabels = roleLabels();
  readonly syncStatusBadge = syncStatusBadge;
  readonly maxNameLength = INTERCONNECT_MAX_NAME_LENGTH;

  readonly t = {
    title: $localize`:@@interconnect-tabMembers:Members`,
    addServer: $localize`:@@interconnect-addServer:Add server`,
    addExternal: $localize`:@@interconnect-addExternal:Add external device`,
    empty: $localize`:@@interconnect-noMembers:No members yet. Add servers that run the Interconnect add-on.`,
    colState: $localize`:@@interconnect-colState:State`,
    colName: $localize`:@@interconnect-colName:Name`,
    colKind: $localize`:@@interconnect-colKind:Type`,
    colRole: $localize`:@@interconnect-colRole:Role`,
    colAddress: $localize`:@@interconnect-colAddress:Overlay address`,
    colEndpoint: $localize`:@@interconnect-colEndpoint:Reachable at`,
    colPublicKey: $localize`:@@interconnect-colPublicKey:Public key`,
    colSync: $localize`:@@interconnect-colSync:Configuration`,
    colError: $localize`:@@interconnect-colError:Error`,
    server: $localize`:@@interconnect-kindServer:Server`,
    external: $localize`:@@interconnect-kindExternal:External device`,
    edit: $localize`:@@interconnect-editMember:Edit member`,
    config: $localize`:@@interconnect-showConfig:Configuration`,
    remove: $localize`:@@interconnect-removeMember:Remove member`,
    removeText: $localize`:@@interconnect-removeMemberText:The member leaves the network: its links are removed and the other members are updated.`,
    service: $localize`:@@interconnect-service:Service`,
    serviceHint: $localize`:@@interconnect-serviceHint:Services with the Interconnect add-on that are not in this network yet.`,
    noServices: $localize`:@@interconnect-noJoinableServices:None of your services with the Interconnect add-on is left to add. Order the add-on for a service first.`,
    noOwnerServices: $localize`:@@interconnect-noOwnerJoinableServices:None of the network owner's services with the Interconnect add-on is left to add.`,
    suspended: $localize`:@@interconnect-serviceSuspended:suspended`,
    role: $localize`:@@interconnect-colRole:Role`,
    roleHint: $localize`:@@interconnect-roleHint:Hubs carry the traffic of members and external devices; gateways also announce subnets and connect peerings.`,
    name: $localize`:@@interconnect-joinName:Name in the network`,
    nameHint: $localize`:@@interconnect-joinNameHint:Empty for the service name.`,
    membership: $localize`:@@interconnect-joinCard:Membership`,
    add: $localize`:@@interconnect-add:Add`,
    save: $localize`:@@interconnect-save:Save`,
    needsTransit: $localize`:@@interconnect-needsTransit:External devices connect to hubs and gateways only: give at least one server the role hub or gateway first.`,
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

  readonly serverOpen = signal(false);
  readonly services = signal<InterconnectJoinableService[]>([]);
  private readonly servicesLookup = toSignal(this.lookups.services$, { initialValue: IDLE_LOOKUP });
  readonly servicesLoading = computed(() => this.servicesLookup().loading);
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

  constructor() {
    this.destroyRef.onDestroy(() => this.lookups.clear('services'));
    this.lookups.services$
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(({ data, error }) => (error ? this.cancelAddServer(error) : data && this.offerServices(data)));
  }

  readonly rowMenu = (member: InterconnectMember): FpcMenuItem[] => [
    ...(member.kind === 'external' ? [{ id: 'config', label: this.t.config, icon: 'file-earmark-code' }] : []),
    ...(this.writable()
      ? [
          { id: 'edit', label: this.t.edit, icon: 'pencil' },
          { id: 'remove', label: this.t.remove, icon: 'trash', danger: true, dividerBefore: true },
        ]
      : []),
  ];

  /** Customers add their own services; admins those of the network owner (suspended ones included). */
  openAddServer(): void {
    const network = this.detail();
    const admin = this.adminMode();

    this.serviceKey = '';
    this.serverRole = 'member';
    this.serverName = '';
    this.services.set([]);
    this.serverOpen.set(true);
    this.lookups.load({ kind: 'services', adminMode: admin, ...(admin ? { userId: network.userId } : {}) });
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

  private offerServices(services: readonly InterconnectJoinableService[]): void {
    const network = this.detail();
    const present = new Set(network.members.map((member) => member.itemId));
    const free = services.filter(
      (service) =>
        !present.has(service.itemId) &&
        !service.memberships.includes(network.id) &&
        (this.adminMode() || !service.suspended),
    );

    this.services.set(free);
    this.serviceKey = free[0] ? this.keyOf(free[0]) : '';
  }

  private cancelAddServer(error: string): void {
    this.serverOpen.set(false);
    this.notify.error(error);
    this.lookups.clear('services');
  }
}
