import { ChangeDetectionStrategy, Component, computed, input, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import {
  DOCUMENT_MAX_PARTIES,
  type AdminDocumentParty,
  type AdminDocumentPartyAction,
  type AdminDocumentPartyKind,
  type AdminDocumentStatus,
} from '@forepath/decabill/frontend/data-access-billing-console';
import { formatBillingDateTime } from '@forepath/decabill/frontend/ui-billing-format';
import { DB_DL_EDIT } from '@forepath/decabill/frontend/ui-texts';
import type { UserResponseDto } from '@forepath/identity/frontend';
import {
  FpcBadgeComponent,
  FpcButtonComponent,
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

import { BillingAdminUserSelectComponent } from '../../../../billing-admin-user-select/billing-admin-user-select.component';
import type { DocumentEditorRoleOption } from '../../../editor/document-text-editor/document-text-editor.component';
import {
  adminDocumentMethodLabel,
  adminDocumentPartyActionLabel,
  adminDocumentPartyKindLabel,
  adminDocumentPartyStatusColor,
  adminDocumentPartyStatusLabel,
} from '../../document-labels';
import { newPartyDraft, partyDraftInvalid, type DocumentPartyDraft } from '../document-detail.model';

const STAFF_ROLES: readonly string[] = ['admin', 'manager'];
const CUSTOMER_ROLES: readonly string[] = ['user'];

/** One table row: a draft party (editable) or a party of a sent document (with its signing progress). */
export interface DocumentPartyRow {
  id: string;
  /** Position in the draft list (draft rows only, else -1). */
  index: number;
  kind: AdminDocumentPartyKind;
  action: AdminDocumentPartyAction;
  roleLabel: string;
  name: string;
  email: string;
  company: string;
  signingOrder: number;
  /** The sent party (null for draft rows). */
  party: AdminDocumentParty | null;
}

/**
 * Parties of a document as a data table. Drafts: the toolbar "+" and the row menu open the party dialog, changes go
 * into the draft (`partiesChange`) and are stored with the page's Save. Sent documents: signing progress per party,
 * with resend, replace and paper upload where the signing state allows them.
 */
@Component({
  selector: 'framework-document-parties-table',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FormsModule,
    FpcBadgeComponent,
    FpcButtonComponent,
    FpcDataTableComponent,
    FpcEmptyStateComponent,
    FpcFormControlComponent,
    FpcFormFieldComponent,
    FpcItemCardComponent,
    FpcModalComponent,
    FpcModalFooterDirective,
    FpcTableCellDirective,
    BillingAdminUserSelectComponent,
  ],
  host: { class: 'd-flex flex-column flex-grow-1 min-h-0' },
  templateUrl: './document-parties-table.component.html',
})
export class DocumentPartiesTableComponent {
  /** Draft mode: rows come from `drafts` and can be added, edited and removed. */
  readonly editable = input(false);
  readonly drafts = input<readonly DocumentPartyDraft[]>([]);
  readonly parties = input<readonly AdminDocumentParty[]>([]);
  readonly documentStatus = input<AdminDocumentStatus>('draft');
  readonly roles = input<readonly DocumentEditorRoleOption[]>([]);
  readonly busy = input(false);
  readonly loading = input(false);
  readonly partiesChange = output<DocumentPartyDraft[]>();
  readonly resend = output<AdminDocumentParty>();
  readonly replace = output<AdminDocumentParty>();
  readonly paper = output<AdminDocumentParty>();
  readonly refresh = output<void>();

  readonly maxParties = DOCUMENT_MAX_PARTIES;
  readonly query = signal('');
  readonly kinds = (['customer', 'employee', 'external'] as const).map((kind) => ({
    id: kind,
    label: adminDocumentPartyKindLabel(kind),
  }));
  readonly actions = (['sign', 'cc'] as const).map((action) => ({
    id: action,
    label: adminDocumentPartyActionLabel(action),
  }));

  readonly tableTitle = $localize`:@@featureDocumentsAdmin-parties:Parties`;
  readonly searchPlaceholder = $localize`:@@featureDocumentsAdmin-searchParties:Search parties`;
  readonly addLabel = $localize`:@@featureDocumentsAdmin-addParty:Add party`;
  readonly editTitle = $localize`:@@featureDocumentsAdmin-editParty:Edit party`;
  readonly applyLabel = $localize`:@@featureDocumentsAdmin-applyParty:Apply`;
  readonly removeLabel = $localize`:@@featureDocumentsAdmin-remove:Remove`;
  readonly resendLabel = $localize`:@@featureDocumentsAdmin-resend:Send invitation again`;
  readonly replaceLabel = $localize`:@@featureDocumentsAdmin-replace:Replace party`;
  readonly paperLabel = $localize`:@@featureDocumentsAdmin-uploadPaper:Upload paper signature`;

  /** Table rows: the draft list as is, sent parties by signing order. */
  readonly rows = computed<DocumentPartyRow[]>(() => {
    if (this.editable()) {
      const roles = new Map(this.roles().map((role) => [role.key, role.label]));

      return this.drafts().map((draft, index) => ({
        id: `draft-${index}`,
        index,
        kind: draft.kind,
        action: draft.action,
        roleLabel: draft.action === 'sign' && draft.roleKey ? (roles.get(draft.roleKey) ?? draft.roleKey) : '',
        name: draft.name,
        email: draft.email,
        company: draft.company,
        signingOrder: draft.signingOrder,
        party: null,
      }));
    }

    return [...this.parties()]
      .sort((a, b) => a.signingOrder - b.signingOrder || a.name.localeCompare(b.name))
      .map((party) => ({
        id: party.id,
        index: -1,
        kind: party.kind,
        action: party.action,
        roleLabel: party.action === 'sign' ? (party.roleLabel ?? party.roleKey ?? '') : '',
        name: party.name,
        email: party.email,
        company: party.company ?? '',
        signingOrder: party.signingOrder,
        party,
      }));
  });

  /** Rows matching the search (name, email, company, role, kind, task, status). */
  readonly filteredRows = computed(() => {
    const term = this.query().trim().toLowerCase();

    if (!term) return this.rows();

    return this.rows().filter((row) =>
      [
        row.name,
        row.email,
        row.company,
        row.roleLabel,
        adminDocumentPartyKindLabel(row.kind),
        adminDocumentPartyActionLabel(row.action),
        row.party ? adminDocumentPartyStatusLabel(row.party.status) : '',
      ].some((value) => value.toLowerCase().includes(term)),
    );
  });

  private readonly baseColumns: FpcTableColumn<DocumentPartyRow>[] = [
    {
      id: 'order',
      label: $localize`:@@featureDocumentsAdmin-partyOrder:Signing order`,
      value: (row) => (row.action === 'sign' ? row.signingOrder : '-'),
      width: '8rem',
      priority: 2,
    },
    {
      id: 'role',
      label: $localize`:@@featureDocumentsEditor-fieldRole:Role`,
      value: (row) => row.roleLabel || '-',
      priority: 1,
    },
    {
      id: 'party',
      label: $localize`:@@featureDocumentsAdmin-colParty:Party`,
      value: (row) => row.name || row.email,
      required: true,
      priority: 1,
    },
    {
      id: 'kind',
      label: $localize`:@@featureDocumentsAdmin-partyKind:Kind`,
      value: (row) => adminDocumentPartyKindLabel(row.kind),
      priority: 2,
    },
    {
      id: 'email',
      label: $localize`:@@featureDocumentsEditor-partyEmail:Email`,
      value: (row) => row.email || '-',
      priority: 2,
    },
    {
      id: 'action',
      label: $localize`:@@featureDocumentsAdmin-partyAction:Task`,
      value: (row) => adminDocumentPartyActionLabel(row.action),
      priority: 2,
    },
  ];

  private readonly progressColumns: FpcTableColumn<DocumentPartyRow>[] = [
    {
      id: 'status',
      label: $localize`:@@featureDocumentsAdmin-colStatus:Status`,
      value: (row) => (row.party ? adminDocumentPartyStatusLabel(row.party.status) : ''),
      priority: 1,
    },
    {
      id: 'method',
      label: $localize`:@@featureDocumentsAdmin-colMethod:Method`,
      value: (row) => (row.party?.method ? adminDocumentMethodLabel(row.party.method) : '-'),
      priority: 3,
    },
  ];

  readonly columns = computed(() =>
    this.editable() ? this.baseColumns : [...this.baseColumns, ...this.progressColumns],
  );

  readonly rowMenu = (row: DocumentPartyRow): FpcMenuItem[] => {
    if (this.editable()) {
      return [
        { id: 'edit', label: DB_DL_EDIT, icon: 'pencil' },
        { id: 'remove', label: this.removeLabel, icon: 'trash', danger: true, dividerBefore: true },
      ];
    }

    const party = row.party;

    if (!party) return [];

    const items: FpcMenuItem[] = [];

    if (this.canResend(party)) items.push({ id: 'resend', label: this.resendLabel, icon: 'envelope-arrow-up' });

    if (this.canUploadPaper(party)) items.push({ id: 'paper', label: this.paperLabel, icon: 'file-earmark-arrow-up' });

    if (this.canReplace(party)) items.push({ id: 'replace', label: this.replaceLabel, icon: 'person-gear' });

    return items;
  };

  // Party dialog (drafts).
  readonly formOpen = signal(false);
  /** Draft index being edited; null adds a party. */
  readonly editIndex = signal<number | null>(null);
  readonly form = signal<DocumentPartyDraft>(newPartyDraft([], []));
  readonly formValid = computed(() => {
    const form = this.form();

    return !partyDraftInvalid(form) && (form.action === 'cc' || !!form.roleKey);
  });

  kindLabel(kind: AdminDocumentPartyKind): string {
    return adminDocumentPartyKindLabel(kind);
  }

  statusLabel(party: AdminDocumentParty): string {
    return adminDocumentPartyStatusLabel(party.status);
  }

  statusColor(party: AdminDocumentParty) {
    return adminDocumentPartyStatusColor(party.status);
  }

  /** The signing steps the party has reached, oldest first ("Invited 18.12.2026, 10:00"). */
  timeline(party: AdminDocumentParty): string[] {
    const steps: string[] = [];

    if (party.invitedAt)
      steps.push(`${adminDocumentPartyStatusLabel('invited')} ${formatBillingDateTime(party.invitedAt)}`);

    if (party.viewedAt)
      steps.push(`${adminDocumentPartyStatusLabel('viewed')} ${formatBillingDateTime(party.viewedAt)}`);

    if (party.signedAt)
      steps.push(`${adminDocumentPartyStatusLabel('signed')} ${formatBillingDateTime(party.signedAt)}`);

    if (party.declinedAt) {
      const reason = party.declineReason ? `: ${party.declineReason}` : '';

      steps.push(`${adminDocumentPartyStatusLabel('declined')} ${formatBillingDateTime(party.declinedAt)}${reason}`);
    }

    return steps;
  }

  private open(party: AdminDocumentParty): boolean {
    return (
      this.documentStatus() === 'in_progress' &&
      party.action === 'sign' &&
      !['signed', 'declined', 'replaced'].includes(party.status)
    );
  }

  canResend(party: AdminDocumentParty): boolean {
    return this.open(party) && (party.status === 'invited' || party.status === 'viewed');
  }

  canReplace(party: AdminDocumentParty): boolean {
    return this.open(party);
  }

  canUploadPaper(party: AdminDocumentParty): boolean {
    return this.open(party) && party.status !== 'pending';
  }

  onRowAction(row: DocumentPartyRow, action: string): void {
    if (action === 'edit') this.openForm(row.index);
    else if (action === 'remove') this.removeAt(row.index);
    else if (row.party && action === 'resend') this.resend.emit(row.party);
    else if (row.party && action === 'paper') this.paper.emit(row.party);
    else if (row.party && action === 'replace') this.replace.emit(row.party);
  }

  onRowActivate(row: DocumentPartyRow): void {
    if (this.editable() && !this.busy()) this.openForm(row.index);
  }

  /** Opens the party dialog for a new party (null) or the draft at `index`. */
  openForm(index: number | null): void {
    const existing = index === null ? null : this.drafts()[index];

    this.editIndex.set(existing ? index : null);
    this.form.set(
      existing
        ? { ...existing }
        : newPartyDraft(
            this.drafts(),
            this.roles().map((role) => role.key),
          ),
    );
    this.formOpen.set(true);
  }

  patchForm(patch: Partial<DocumentPartyDraft>): void {
    this.form.update((form) => ({ ...form, ...patch }));
  }

  setKind(kind: AdminDocumentPartyKind): void {
    this.patchForm({ kind, userId: '', name: '', email: '', company: '', address: '' });
  }

  setAction(action: AdminDocumentPartyAction): void {
    this.patchForm({
      action,
      roleKey: action === 'cc' ? null : (this.form().roleKey ?? this.roles()[0]?.key ?? null),
    });
  }

  setOrder(value: string | number): void {
    this.patchForm({ signingOrder: Math.min(DOCUMENT_MAX_PARTIES, Math.max(1, Math.round(Number(value)) || 1)) });
  }

  /** Account picked: keep its email for the table (the server resolves name and address). */
  setUser(user: UserResponseDto | null): void {
    this.patchForm({ userId: user?.id ?? '', name: '', email: user?.email ?? '' });
  }

  setUserId(userId: string): void {
    if (userId !== this.form().userId) this.patchForm({ userId, name: '', email: '' });
  }

  usersOf(party: DocumentPartyDraft): UserResponseDto[] {
    return party.userId && party.email
      ? [{ id: party.userId, email: party.email, role: 'user', createdAt: '', updatedAt: '' } as UserResponseDto]
      : [];
  }

  rolesFor(kind: AdminDocumentPartyKind): readonly string[] {
    return kind === 'employee' ? STAFF_ROLES : CUSTOMER_ROLES;
  }

  submitForm(): void {
    if (!this.formValid()) return;

    const form = this.form();
    const party: DocumentPartyDraft = { ...form, roleKey: form.action === 'sign' ? form.roleKey : null };
    const index = this.editIndex();

    this.partiesChange.emit(
      index === null ? [...this.drafts(), party] : this.drafts().map((entry, i) => (i === index ? party : entry)),
    );
    this.formOpen.set(false);
  }

  removeAt(index: number): void {
    this.partiesChange.emit(this.drafts().filter((_, i) => i !== index));
  }
}
