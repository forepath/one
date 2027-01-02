import { CommonModule } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, DestroyRef, inject, input, signal } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import {
  FpcAlertComponent,
  FpcBadgeComponent,
  FpcButtonComponent,
  FpcConfirmDialogComponent,
  fpcCopyText,
  FpcDataTableComponent,
  FpcDatePipe,
  FpcEmptyStateComponent,
  FpcFormControlComponent,
  FpcFormFieldComponent,
  FpcFormSwitchComponent,
  FpcItemCardComponent,
  type FpcMenuItem,
  FpcModalComponent,
  FpcModalFooterDirective,
  FpcTableCellDirective,
  type FpcTableColumn,
} from '@forepath/shared/frontend/ui-components';
import { NOTIFY } from '@forepath/shared/frontend/util-contributor-ui';

import { linkStatusBadge, unencryptedBadge } from '../../labels/interconnect-badges.labels';
import { transportLabels, underlayLabels } from '../../labels/interconnect.labels';
import { InterconnectFacade } from '../../state/interconnect/interconnect.facade';
import { InterconnectLookupsFacade } from '../../state/interconnect-lookups/interconnect-lookups.facade';
import type { InterconnectLinkRow } from '../../types/interconnect-views.types';
import type {
  InterconnectEndpointCandidate,
  InterconnectLinkEndpointCandidates,
  InterconnectNetworkDetail,
  InterconnectTransport,
  InterconnectUnderlay,
} from '../../types/interconnect.types';
import { formatBytes } from '../../utils/interconnect-format.utils';
import {
  buildLinkRows,
  endpointCandidateLabel,
  linkEndPinnable,
  linkHasEndpointPin,
} from '../../utils/interconnect-rows.utils';
import { generatePresharedKey } from '../../utils/wireguard-keys.utils';

/** No address to choose from: the endpoint stays automatic. */
const NO_ENDPOINTS: InterconnectLinkEndpointCandidates = { a: [], b: [] };

/** Links of a network (one interface per member pair): transport, underlay, health and traffic. */
@Component({
  // Flex child of the tab body: the table fills the tab, so its empty state centres vertically.
  host: { class: 'd-flex flex-column flex-grow-1 min-h-0' },
  selector: 'decabill-interconnect-links-tab',
  imports: [
    CommonModule,
    FormsModule,
    FpcAlertComponent,
    FpcBadgeComponent,
    FpcButtonComponent,
    FpcConfirmDialogComponent,
    FpcDataTableComponent,
    FpcDatePipe,
    FpcEmptyStateComponent,
    FpcFormControlComponent,
    FpcFormFieldComponent,
    FpcFormSwitchComponent,
    FpcItemCardComponent,
    FpcModalComponent,
    FpcModalFooterDirective,
    FpcTableCellDirective,
  ],
  templateUrl: './interconnect-links-tab.component.html',
  changeDetection: ChangeDetectionStrategy.Eager,
})
export class InterconnectLinksTabComponent {
  private readonly facade = inject(InterconnectFacade);
  private readonly lookups = inject(InterconnectLookupsFacade);
  private readonly notify = inject(NOTIFY);
  private readonly destroyRef = inject(DestroyRef);

  readonly detail = input.required<InterconnectNetworkDetail>();
  readonly writable = input(false);
  readonly adminMode = input(false);

  readonly pending = toSignal(this.facade.pending$, { initialValue: null });
  readonly transportLabels: Record<string, string> = transportLabels();
  readonly underlayLabels: Record<string, string> = underlayLabels();
  readonly unencrypted = unencryptedBadge();

  readonly t = {
    title: $localize`:@@interconnect-tabLinks:Links`,
    empty: $localize`:@@interconnect-noNetworkLinks:No links yet. Links are set up between the members on their own.`,
    colState: $localize`:@@interconnect-colState:State`,
    colEnds: $localize`:@@interconnect-colEnds:Between`,
    colTransport: $localize`:@@interconnect-colTransport:Transport`,
    colUnderlay: $localize`:@@interconnect-colUnderlay:Underlay`,
    colInterface: $localize`:@@interconnect-colInterface:Interface`,
    colPsk: $localize`:@@interconnect-colPsk:Pre-shared key`,
    colHandshake: $localize`:@@interconnect-colHandshake:Last handshake`,
    colTraffic: $localize`:@@interconnect-colTraffic:Received / sent`,
    colEndpoints: $localize`:@@interconnect-colEndpoints:Endpoints`,
    yes: $localize`:@@interconnect-yes:Yes`,
    no: $localize`:@@interconnect-no:No`,
    never: $localize`:@@interconnect-never:Never`,
    edit: $localize`:@@interconnect-editLink:Edit link`,
    rotate: $localize`:@@interconnect-rotatePsk:Rotate pre-shared key`,
    rotateText: $localize`:@@interconnect-rotatePskText:A new pre-shared key is generated and applied to both servers. The link is briefly interrupted.`,
    link: $localize`:@@interconnect-linkCard:Link`,
    transport: $localize`:@@interconnect-colTransport:Transport`,
    underlay: $localize`:@@interconnect-colUnderlay:Underlay`,
    automatic: $localize`:@@interconnect-automatic:Automatic`,
    networkDefault: $localize`:@@interconnect-networkDefault:Network default`,
    underlayHint: $localize`:@@interconnect-underlayHint:Automatic uses a private network both servers share, else the public addresses.`,
    psk: $localize`:@@interconnect-pskSwitch:Use a pre-shared key (extra protection)`,
    pskExternalHint: $localize`:@@interconnect-pskExternalHint:Links to external devices get their pre-shared key with "Rotate pre-shared key".`,
    unencryptedWarning: $localize`:@@interconnect-unencryptedWarning:This transport does not encrypt: traffic between the servers can be read on the underlying network.`,
    save: $localize`:@@interconnect-save:Save`,
    newPskTitle: $localize`:@@interconnect-newPskTitle:New pre-shared key`,
    newPskText: $localize`:@@interconnect-newPskText:Enter this key on the external device (line PresharedKey of the link). It is not stored by Decabill and cannot be shown again.`,
    rotated: $localize`:@@interconnect-pskRotated:The pre-shared key is rotated on both servers.`,
    copy: $localize`:@@interconnect-copy:Copy`,
    copied: $localize`:@@interconnect-copied:Copied to the clipboard.`,
    done: $localize`:@@interconnect-done:Done`,
    peeringReadOnly: $localize`:@@interconnect-peeringLinkReadOnly:Peering link, managed by the network that created the invitation`,
    endpoint: $localize`:@@interconnect-linkEndpoint:Endpoint`,
    endpointHint: $localize`:@@interconnect-linkEndpointHint:Automatic follows the underlay. A selected address overrides it; the other end picks a matching address.`,
    endpointPinned: $localize`:@@interconnect-linkEndpointPinned:Endpoint selected manually`,
    endpointStale: $localize`:@@interconnect-linkEndpointStale:no longer detected`,
    endpointsLoading: $localize`:@@interconnect-linkEndpointsLoading:Loading the addresses of the servers...`,
    privateWord: $localize`:@@interconnect-endpointPrivate:private`,
    publicWord: $localize`:@@interconnect-endpointPublic:public`,
  };

  readonly rows = computed(() => buildLinkRows(this.detail().links, this.detail().members));
  readonly linkHasEndpointPin = linkHasEndpointPin;
  readonly busy = computed(() => this.pending() !== null);
  readonly linkStatusBadge = linkStatusBadge;
  readonly formatBytes = formatBytes;

  readonly columns: FpcTableColumn<InterconnectLinkRow>[] = [
    { id: 'state', label: this.t.colState, type: 'state', state: (row) => linkStatusBadge(row.status) },
    { id: 'ends', label: this.t.colEnds, value: (row) => `${row.endA}, ${row.endB}`, required: true },
    { id: 'transport', label: this.t.colTransport, value: (row) => this.transportLabels[row.transport] },
    { id: 'underlay', label: this.t.colUnderlay, value: (row) => this.underlayLabels[row.underlay] },
    { id: 'interface', label: this.t.colInterface, value: (row) => row.interfaceName, mono: true, priority: 2 },
    { id: 'psk', label: this.t.colPsk, value: (row) => (row.pskEnabled ? this.t.yes : this.t.no), priority: 3 },
    { id: 'handshake', label: this.t.colHandshake, value: (row) => row.lastHandshakeAt ?? '' },
    {
      id: 'traffic',
      label: this.t.colTraffic,
      value: (row) => `${formatBytes(row.rxBytes)} / ${formatBytes(row.txBytes)}`,
      priority: 2,
    },
    {
      id: 'endpoints',
      label: this.t.colEndpoints,
      value: (row) =>
        `${row.endpointA ?? '-'}${row.portA ? `:${row.portA}` : ''}, ${row.endpointB ?? '-'}${row.portB ? `:${row.portB}` : ''}`,
      mono: true,
      hidden: true,
    },
  ];

  readonly editOpen = signal(false);
  readonly editRow = signal<InterconnectLinkRow | null>(null);
  editTransport: InterconnectTransport | '' = '';
  editUnderlay: InterconnectUnderlay | '' = '';
  editPsk = false;
  editEndpointA = '';
  editEndpointB = '';
  /** Endpoint candidates of the link in the edit modal (null: loading). */
  readonly endpointCandidates = signal<InterconnectLinkEndpointCandidates | null>(null);

  readonly confirmOpen = signal(false);
  private rotateTarget: InterconnectLinkRow | null = null;
  /** New key of a link to an external device: shown once after the rotation succeeded. */
  readonly newPsk = signal<string | null>(null);
  readonly newPskOpen = signal(false);
  private pendingPsk: { linkId: string; key: string } | null = null;

  readonly transportOptions = Object.entries(this.transportLabels).map(([value, label]) => ({ value, label }));
  readonly underlayOptions = Object.entries(this.underlayLabels).map(([value, label]) => ({ value, label }));

  constructor() {
    this.facade.lastResult$.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((last) => {
      if (last?.mutation.type !== 'rotatePsk') return;

      const pending = this.pendingPsk;

      this.pendingPsk = null;
      this.facade.dismissFeedback();

      if (pending && pending.linkId === last.mutation.linkId) {
        this.newPsk.set(pending.key);
        this.newPskOpen.set(true);
      } else {
        this.notify.success(this.t.rotated);
      }
    });
    this.facade.actionError$.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((error) => {
      if (error) this.pendingPsk = null;
    });
    // Without the addresses the dialog offers the automatic choice only.
    this.lookups.endpoints$
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(({ data, error }) => (data || error) && this.endpointCandidates.set(data ?? NO_ENDPOINTS));
    this.destroyRef.onDestroy(() => {
      this.lookups.clear('endpoints');
      this.pendingPsk = null;
      this.newPsk.set(null);
    });
  }

  readonly rowMenu = (row: InterconnectLinkRow): FpcMenuItem[] =>
    this.writable() && !row.readOnly
      ? [
          { id: 'edit', label: this.t.edit, icon: 'pencil' },
          ...(row.transport === 'wireguard' ? [{ id: 'rotate', label: this.t.rotate, icon: 'key' }] : []),
        ]
      : [];

  externalEdit(): boolean {
    const row = this.editRow();

    return !!row && this.hasExternalEnd(row);
  }

  onRowAction(row: InterconnectLinkRow, action: string): void {
    if (action === 'edit') {
      this.editRow.set(row);
      this.editTransport = row.transportPinned ? row.transport : '';
      this.editUnderlay = row.underlayPinned ? row.underlay : '';
      this.editPsk = row.pskEnabled;
      this.editEndpointA = row.endpointPinA ?? '';
      this.editEndpointB = row.endpointPinB ?? '';
      this.editOpen.set(true);
      this.loadEndpointCandidates(row);
    } else if (action === 'rotate') {
      this.rotateTarget = row;
      this.confirmOpen.set(true);
    }
  }

  /** Server ends of this network (external devices and the other end of a peering link have no selection). */
  endPinnable(row: InterconnectLinkRow, end: 'a' | 'b'): boolean {
    return linkEndPinnable(row, this.detail().members, end);
  }

  /** Options of an end's endpoint select: the candidates plus a stale pin (address no longer detected). */
  endpointOptions(row: InterconnectLinkRow, end: 'a' | 'b'): { value: string; label: string }[] {
    const loaded = this.endpointCandidates();

    if (!loaded) return [];

    const candidates: InterconnectEndpointCandidate[] = loaded[end];
    const options = candidates.map((candidate) => ({
      value: candidate.address,
      label: endpointCandidateLabel(candidate, { private: this.t.privateWord, public: this.t.publicWord }),
    }));
    const pin = end === 'a' ? row.endpointPinA : row.endpointPinB;

    if (pin && !candidates.some((candidate) => candidate.address === pin)) {
      options.push({ value: pin, label: `${pin} (${this.t.endpointStale})` });
    }

    return options;
  }

  editUnencrypted(): boolean {
    const transport = this.editTransport || this.detail().defaultTransport;

    return transport !== 'wireguard';
  }

  submitEdit(): void {
    const row = this.editRow();

    if (!row) return;

    const external = this.hasExternalEnd(row);
    const pinA = this.editEndpointA || null;
    const pinB = this.editEndpointB || null;

    this.facade.mutate({
      type: 'updateLink',
      networkId: row.networkId,
      linkId: row.id,
      transport: this.editTransport || null,
      underlay: this.editUnderlay || null,
      ...(!external && !this.editUnencrypted() && this.editPsk !== row.pskEnabled ? { pskEnabled: this.editPsk } : {}),
      ...(this.endPinnable(row, 'a') && pinA !== (row.endpointPinA ?? null) ? { endpointA: pinA } : {}),
      ...(this.endPinnable(row, 'b') && pinB !== (row.endpointPinB ?? null) ? { endpointB: pinB } : {}),
    });
    this.editOpen.set(false);
  }

  confirmRotate(): void {
    const row = this.rotateTarget;

    this.confirmOpen.set(false);
    this.rotateTarget = null;

    if (!row) return;

    if (this.hasExternalEnd(row)) {
      // The device needs the key too: made here, sent once, shown once.
      const key = generatePresharedKey();

      this.pendingPsk = { linkId: row.id, key };
      this.facade.mutate({ type: 'rotatePsk', networkId: row.networkId, linkId: row.id, presharedKey: key });
    } else {
      this.facade.mutate({ type: 'rotatePsk', networkId: row.networkId, linkId: row.id });
    }
  }

  cancelRotate(): void {
    this.confirmOpen.set(false);
    this.rotateTarget = null;
  }

  copyPsk(): void {
    const key = this.newPsk();

    if (key) {
      fpcCopyText(key);
      this.notify.success(this.t.copied);
    }
  }

  closePsk(): void {
    this.newPskOpen.set(false);
    this.newPsk.set(null);
  }

  private hasExternalEnd(row: InterconnectLinkRow): boolean {
    const members = this.detail().members;

    return [row.memberAId, row.memberBId].some((id) => members.find((member) => member.id === id)?.kind === 'external');
  }

  /** Loads the addresses both ends can be pinned to (cached host state) when the edit modal opens. */
  private loadEndpointCandidates(row: InterconnectLinkRow): void {
    this.endpointCandidates.set(null);

    if (!this.endPinnable(row, 'a') && !this.endPinnable(row, 'b')) {
      this.lookups.clear('endpoints');
      this.endpointCandidates.set(NO_ENDPOINTS);

      return;
    }

    this.lookups.load({
      kind: 'endpoints',
      networkId: row.networkId,
      linkId: row.id,
      adminMode: this.adminMode(),
    });
  }
}
