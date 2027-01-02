import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  input,
  model,
  output,
  signal,
  untracked,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import {
  type AdminDocumentParty,
  DOCUMENT_VOID_REASON_MAX_LENGTH,
  type DocumentPartyKind,
  type ReplaceAdminDocumentPartyDto,
} from '@decabill/documents-api';
import { AccountSelectDirective } from '@forepath/decabill/frontend/util-contributor-host';
import {
  FpcButtonComponent,
  FpcFormControlComponent,
  FpcFormFieldComponent,
  FpcItemCardComponent,
  FpcModalComponent,
  FpcModalFooterDirective,
} from '@forepath/shared/frontend/ui-components';

import { CUSTOMER_ROLES, STAFF_ROLES } from '../../constants/documents.constants';
import { adminDocumentPartyKindLabel } from '../../labels/admin-documents.labels';
import type { ReplacePartyForm } from '../../types/document-drafts.types';

/** Somebody else signs instead of a party. */
@Component({
  selector: 'framework-document-replace-party-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    AccountSelectDirective,
    FormsModule,
    FpcButtonComponent,
    FpcFormControlComponent,
    FpcFormFieldComponent,
    FpcItemCardComponent,
    FpcModalComponent,
    FpcModalFooterDirective,
  ],
  templateUrl: './document-replace-party-dialog.component.html',
})
export class DocumentReplacePartyDialogComponent {
  readonly open = model.required<boolean>();
  /** Who is replaced. */
  readonly party = input.required<AdminDocumentParty | null>();
  readonly disabled = input(false);
  readonly replaced = output<ReplaceAdminDocumentPartyDto>();

  readonly form = signal<ReplacePartyForm>({ kind: 'external', userId: '', name: '', email: '', reason: '' });
  readonly isValid = computed(() => {
    const form = this.form();

    return form.kind === 'external'
      ? !!form.name.trim() && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())
      : !!form.userId;
  });

  readonly kinds = (['customer', 'employee', 'external'] as const).map((kind) => ({
    id: kind,
    label: adminDocumentPartyKindLabel(kind),
  }));
  readonly reasonMax = DOCUMENT_VOID_REASON_MAX_LENGTH;
  readonly title = $localize`:@@documents-admin-replace:Replace party`;
  readonly reasonLabel = $localize`:@@documents-admin-voidReason:Reason`;

  constructor() {
    effect(() => {
      if (!this.open()) return;

      untracked(() =>
        this.form.set({ kind: this.party()?.kind ?? 'external', userId: '', name: '', email: '', reason: '' }),
      );
    });
  }

  patch(patch: Partial<ReplacePartyForm>): void {
    this.form.update((form) => ({ ...form, ...patch }));
  }

  rolesFor(kind: DocumentPartyKind): readonly string[] {
    return kind === 'employee' ? STAFF_ROLES : CUSTOMER_ROLES;
  }

  submit(): void {
    if (!this.isValid()) return;

    const form = this.form();

    this.open.set(false);
    this.replaced.emit({
      kind: form.kind,
      ...(form.kind === 'external' ? { name: form.name.trim(), email: form.email.trim() } : { userId: form.userId }),
      ...(form.reason.trim() ? { reason: form.reason.trim() } : {}),
    });
  }
}
