import { CommonModule } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, DestroyRef, inject, input, signal } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import {
  FpcAlertComponent,
  FpcButtonComponent,
  FpcConfirmDialogComponent,
  fpcCopyText,
  FpcDataTableComponent,
  FpcDatePipe,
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

import { INTERCONNECT_MAX_PEERING_PREFIXES, TOKEN_PATTERN } from '../../constants/interconnect-limits.constants';
import { peeringStatusBadge } from '../../labels/interconnect-badges.labels';
import { InterconnectFacade } from '../../state/interconnect/interconnect.facade';
import type {
  InterconnectNetworkDetail,
  InterconnectPeering,
  InterconnectPeeringInvitation,
} from '../../types/interconnect.types';
import { isPrivatePeeringPrefix, looksLikeCidr, parsePrefixes } from '../../utils/interconnect-inputs.utils';
import { gatewayMembers, memberNames } from '../../utils/interconnect-members.utils';

/**
 * Peerings with networks of other customers: one side creates an expiring single-use invitation and hands the token
 * over; the other side accepts it with one of its gateways. Each side lists the prefixes the other may reach.
 */
@Component({
  // Flex child of the tab body: the table fills the tab, so its empty state centres vertically.
  host: { class: 'd-flex flex-column flex-grow-1 min-h-0' },
  selector: 'decabill-interconnect-peerings-tab',
  imports: [
    CommonModule,
    FormsModule,
    FpcAlertComponent,
    FpcButtonComponent,
    FpcConfirmDialogComponent,
    FpcDataTableComponent,
    FpcDatePipe,
    FpcEmptyStateComponent,
    FpcFormControlComponent,
    FpcFormFieldComponent,
    FpcItemCardComponent,
    FpcModalComponent,
    FpcModalFooterDirective,
    FpcTableCellDirective,
  ],
  templateUrl: './interconnect-peerings-tab.component.html',
  changeDetection: ChangeDetectionStrategy.Eager,
})
export class InterconnectPeeringsTabComponent {
  private readonly facade = inject(InterconnectFacade);
  private readonly notify = inject(NOTIFY);
  private readonly destroyRef = inject(DestroyRef);

  readonly detail = input.required<InterconnectNetworkDetail>();
  readonly writable = input(false);
  readonly adminMode = input(false);

  readonly sections = toSignal(this.facade.sections$, { initialValue: null });
  readonly sectionLoading = toSignal(this.facade.sectionLoading$, { initialValue: null });
  readonly sectionErrors = toSignal(this.facade.sectionErrors$, { initialValue: {} });
  readonly limits = toSignal(this.facade.limits$, { initialValue: null });
  readonly pending = toSignal(this.facade.pending$, { initialValue: null });
  readonly peeringStatusBadge = peeringStatusBadge;

  readonly t = {
    title: $localize`:@@interconnect-tabPeerings:Peerings`,
    empty: $localize`:@@interconnect-noPeerings:No peerings. Connect this network with a network of another customer through an invitation.`,
    disabled: $localize`:@@interconnect-errorPeeringDisabled:Peering between networks is not available.`,
    create: $localize`:@@interconnect-createInvitation:Create invitation`,
    accept: $localize`:@@interconnect-acceptInvitation:Accept invitation`,
    colState: $localize`:@@interconnect-colState:State`,
    colRemote: $localize`:@@interconnect-colRemoteNetwork:Other network`,
    colGateway: $localize`:@@interconnect-colGateway:Gateway`,
    colPrefixes: $localize`:@@interconnect-colSharedPrefixes:Shared from here`,
    colRemotePrefixes: $localize`:@@interconnect-colRemotePrefixes:Shared by the other side`,
    colExpires: $localize`:@@interconnect-colExpires:Invitation valid until`,
    colSide: $localize`:@@interconnect-colSide:Started by`,
    sideA: $localize`:@@interconnect-sideA:This network`,
    sideB: $localize`:@@interconnect-sideB:The other side`,
    awaiting: $localize`:@@interconnect-awaitingAcceptance:Not accepted yet`,
    editPrefixes: $localize`:@@interconnect-editPrefixes:Change shared prefixes`,
    revoke: $localize`:@@interconnect-revokePeering:Revoke peering`,
    revokeText: $localize`:@@interconnect-revokePeeringText:The link between the two gateways is removed; the other side is informed.`,
    gateway: $localize`:@@interconnect-colGateway:Gateway`,
    gatewayHint: $localize`:@@interconnect-peeringGatewayHint:The gateway of this network that connects to the other side.`,
    prefixes: $localize`:@@interconnect-sharedPrefixes:Prefixes the other side may reach`,
    prefixesHint: $localize`:@@interconnect-sharedPrefixesHint:Private networks in CIDR notation (inside 10.0.0.0/8, 172.16.0.0/12, 192.168.0.0/16, 100.64.0.0/10 or fc00::/7, at least /8 or /32), separated by commas or new lines: the network range or announced subnets. Extensions of an accepted peering wait for the other side's confirmation.`,
    privatePrefixes: $localize`:@@interconnect-privatePrefixes:Only private networks can be shared (inside 10.0.0.0/8, 172.16.0.0/12, 192.168.0.0/16, 100.64.0.0/10 or fc00::/7, at least /8 for IPv4 and /32 for IPv6).`,
    colProposal: $localize`:@@interconnect-colProposal:Proposed change`,
    confirmPrefixes: $localize`:@@interconnect-confirmPrefixes:Confirm proposed prefixes`,
    rejectPrefixes: $localize`:@@interconnect-rejectPrefixes:Reject proposed prefixes`,
    proposalAlert: $localize`:@@interconnect-proposalAlert:The other side proposes new shared prefixes. Confirm or reject them in the row menu; until then the current prefixes stay.`,
    proposalSaved: $localize`:@@interconnect-proposalSaved:The extension waits for the other side's confirmation; the current prefixes stay until then.`,
    token: $localize`:@@interconnect-invitationToken:Invitation token`,
    tokenHint: $localize`:@@interconnect-invitationTokenHint:The token the other customer gave you.`,
    invalidToken: $localize`:@@interconnect-invalidToken:Not a valid invitation token.`,
    invalidPrefixes: $localize`:@@interconnect-invalidPrefixes:One or more entries are not networks in CIDR notation.`,
    peeringCard: $localize`:@@interconnect-peeringCard:Peering`,
    noGateway: $localize`:@@interconnect-noGatewayPeering:Peerings connect through gateways: give a server the role gateway first.`,
    tokenTitle: $localize`:@@interconnect-tokenTitle:Invitation created`,
    tokenText: $localize`:@@interconnect-tokenText:Hand this token to the other customer (e.g. by email). It works once and is shown only now.`,
    copy: $localize`:@@interconnect-copy:Copy`,
    copied: $localize`:@@interconnect-copied:Copied to the clipboard.`,
    done: $localize`:@@interconnect-done:Done`,
    save: $localize`:@@interconnect-save:Save`,
  };

  readonly peerings = computed(() => this.sections()?.peerings ?? []);
  readonly loading = computed(() => !!this.sectionLoading()?.peerings && !this.sections()?.peerings);
  readonly error = computed(() => (this.sectionErrors() as Record<string, string | undefined>)['peerings'] ?? null);
  readonly busy = computed(() => this.pending() !== null);
  readonly gateways = computed(() => gatewayMembers(this.detail().members));
  readonly names = computed(() => memberNames(this.detail().members));
  /** Peering switched off by the platform (known from the customer list). */
  readonly peeringDisabled = computed(() => this.limits()?.peeringEnabled === false);
  readonly canCreate = computed(() => this.writable() && !this.peeringDisabled() && this.gateways().length > 0);
  readonly canAccept = computed(() => this.canCreate() && !this.adminMode());

  readonly columns: FpcTableColumn<InterconnectPeering>[] = [
    { id: 'state', label: this.t.colState, type: 'state', state: (row) => peeringStatusBadge(row.status) },
    {
      id: 'remote',
      label: this.t.colRemote,
      value: (row) => row.remote?.networkName ?? this.t.awaiting,
      required: true,
    },
    {
      id: 'side',
      label: this.t.colSide,
      value: (row) => (row.side === 'a' ? this.t.sideA : this.t.sideB),
      priority: 3,
    },
    {
      id: 'gateway',
      label: this.t.colGateway,
      value: (row) => (row.gatewayMemberId ? (this.names().get(row.gatewayMemberId) ?? '-') : '-'),
    },
    { id: 'prefixes', label: this.t.colPrefixes, value: (row) => row.prefixes.join(', '), mono: true },
    {
      id: 'remotePrefixes',
      label: this.t.colRemotePrefixes,
      value: (row) => row.remote?.prefixes.join(', ') ?? '-',
      mono: true,
      priority: 2,
    },
    {
      id: 'proposal',
      label: this.t.colProposal,
      value: (row) => this.proposalText(row),
      mono: true,
      priority: 2,
    },
    { id: 'expires', label: this.t.colExpires, value: (row) => row.expiresAt ?? '', priority: 3 },
  ];

  /** Open proposals of the other side (this side confirms or rejects them). */
  readonly remoteProposals = computed(() => this.peerings().filter((row) => !!row.remote?.pendingPrefixes));

  readonly createOpen = signal(false);
  readonly acceptOpen = signal(false);
  readonly prefixesOpen = signal(false);
  readonly prefixesRow = signal<InterconnectPeering | null>(null);
  gatewayId = '';
  prefixesText = '';
  tokenValue = '';

  /** Token of the invitation just created: shown once, dropped on close. */
  readonly invitation = signal<InterconnectPeeringInvitation | null>(null);
  readonly tokenOpen = signal(false);

  readonly confirmOpen = signal(false);
  private revokeTarget: InterconnectPeering | null = null;

  /** Confirmation of the other side's proposal (this network then routes the proposed prefixes). */
  readonly proposalConfirmOpen = signal(false);
  readonly proposalTarget = signal<InterconnectPeering | null>(null);
  readonly proposalConfirmText = computed(() => {
    const prefixes = this.proposalTarget()?.remote?.pendingPrefixes?.join(', ') ?? '';

    return $localize`:@@interconnect-confirmPrefixesText:This network then reaches these prefixes of the other side through the peering: ${prefixes}:prefixes:.`;
  });

  constructor() {
    this.facade.lastResult$.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((last) => {
      if (last?.mutation.type === 'updatePeering' && (last.result as InterconnectPeering | null)?.pendingPrefixes) {
        this.notify.info(this.t.proposalSaved);

        return;
      }

      if (last?.mutation.type !== 'createPeering') return;

      this.facade.dismissFeedback();
      this.invitation.set(last.result as InterconnectPeeringInvitation);
      this.tokenOpen.set(true);
    });
    this.destroyRef.onDestroy(() => this.invitation.set(null));
  }

  readonly rowMenu = (row: InterconnectPeering): FpcMenuItem[] =>
    this.writable() && (row.status === 'pending' || row.status === 'active')
      ? [
          ...(row.status === 'active' && row.remote?.pendingPrefixes
            ? [
                { id: 'confirmPrefixes', label: this.t.confirmPrefixes, icon: 'check2-circle' },
                { id: 'rejectPrefixes', label: this.t.rejectPrefixes, icon: 'x-circle' },
              ]
            : []),
          {
            id: 'prefixes',
            label: this.t.editPrefixes,
            icon: 'pencil',
            dividerBefore: row.status === 'active' && !!row.remote?.pendingPrefixes,
          },
          { id: 'revoke', label: this.t.revoke, icon: 'slash-circle', danger: true, dividerBefore: true },
        ]
      : [];

  proposalText(row: InterconnectPeering): string {
    const remote = row.remote?.pendingPrefixes;

    if (remote) {
      const prefixes = remote.join(', ');

      return $localize`:@@interconnect-proposalRemote:Proposed by the other side: ${prefixes}:prefixes:`;
    }

    if (row.pendingPrefixes) {
      const prefixes = row.pendingPrefixes.join(', ');

      return $localize`:@@interconnect-proposalOwn:Waiting for the other side: ${prefixes}:prefixes:`;
    }

    return '';
  }

  prefixes(): string[] {
    return parsePrefixes(this.prefixesText);
  }

  prefixesValid(): boolean {
    const prefixes = this.prefixes();

    return (
      prefixes.length > 0 &&
      prefixes.length <= INTERCONNECT_MAX_PEERING_PREFIXES &&
      prefixes.every((prefix) => looksLikeCidr(prefix) && isPrivatePeeringPrefix(prefix))
    );
  }

  /** Field error: not CIDR, or CIDR outside private address space / too large. */
  prefixesError(): string | null {
    if (!this.prefixesText.trim() || this.prefixesValid()) return null;

    return this.prefixes().every((prefix) => looksLikeCidr(prefix)) ? this.t.privatePrefixes : this.t.invalidPrefixes;
  }

  tokenValid(): boolean {
    return TOKEN_PATTERN.test(this.tokenValue.trim());
  }

  openCreate(): void {
    this.gatewayId = this.gateways()[0]?.id ?? '';
    this.prefixesText = this.defaultPrefixes();
    this.createOpen.set(true);
  }

  submitCreate(): void {
    if (!this.gatewayId || !this.prefixesValid()) return;

    this.facade.mutate({
      type: 'createPeering',
      networkId: this.detail().id,
      gatewayMemberId: this.gatewayId,
      prefixes: this.prefixes(),
    });
    this.createOpen.set(false);
  }

  openAccept(): void {
    this.gatewayId = this.gateways()[0]?.id ?? '';
    this.prefixesText = this.defaultPrefixes();
    this.tokenValue = '';
    this.acceptOpen.set(true);
  }

  submitAccept(): void {
    if (!this.gatewayId || !this.prefixesValid() || !this.tokenValid()) return;

    this.facade.mutate({
      type: 'acceptPeering',
      networkId: this.detail().id,
      token: this.tokenValue.trim(),
      gatewayMemberId: this.gatewayId,
      prefixes: this.prefixes(),
    });
    this.tokenValue = '';
    this.acceptOpen.set(false);
  }

  onRowAction(row: InterconnectPeering, action: string): void {
    if (action === 'prefixes') {
      this.prefixesRow.set(row);
      this.prefixesText = row.prefixes.join('\n');
      this.prefixesOpen.set(true);
    } else if (action === 'revoke') {
      this.revokeTarget = row;
      this.confirmOpen.set(true);
    } else if (action === 'confirmPrefixes') {
      this.proposalTarget.set(row);
      this.proposalConfirmOpen.set(true);
    } else if (action === 'rejectPrefixes') {
      this.facade.mutate({ type: 'rejectPeeringPrefixes', networkId: this.detail().id, peeringId: row.id });
    }
  }

  confirmProposal(): void {
    const target = this.proposalTarget();

    this.proposalConfirmOpen.set(false);
    this.proposalTarget.set(null);

    if (target) {
      this.facade.mutate({ type: 'confirmPeeringPrefixes', networkId: this.detail().id, peeringId: target.id });
    }
  }

  cancelProposal(): void {
    this.proposalConfirmOpen.set(false);
    this.proposalTarget.set(null);
  }

  submitPrefixes(): void {
    const row = this.prefixesRow();

    if (!row || !this.prefixesValid()) return;

    this.facade.mutate({
      type: 'updatePeering',
      networkId: this.detail().id,
      peeringId: row.id,
      prefixes: this.prefixes(),
    });
    this.prefixesOpen.set(false);
  }

  confirmRevoke(): void {
    const target = this.revokeTarget;

    this.confirmOpen.set(false);
    this.revokeTarget = null;

    if (target) this.facade.mutate({ type: 'revokePeering', networkId: this.detail().id, peeringId: target.id });
  }

  cancelRevoke(): void {
    this.confirmOpen.set(false);
    this.revokeTarget = null;
  }

  copyToken(): void {
    const token = this.invitation()?.token;

    if (token) {
      fpcCopyText(token);
      this.notify.success(this.t.copied);
    }
  }

  closeToken(): void {
    this.tokenOpen.set(false);
    this.invitation.set(null);
  }

  private defaultPrefixes(): string {
    return this.detail().ipv4Cidr;
  }
}
