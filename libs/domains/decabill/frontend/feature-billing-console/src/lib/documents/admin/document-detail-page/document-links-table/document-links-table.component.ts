import { ChangeDetectionStrategy, Component, computed, input, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import {
  ADMIN_DOCUMENT_LINK_TYPES,
  type AdminDocumentLink,
  type AdminDocumentLinkInput,
  type AdminDocumentLinkType,
} from '@forepath/decabill/frontend/data-access-billing-console';
import { formatBillingDateTime } from '@forepath/decabill/frontend/ui-billing-format';
import {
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

import { adminDocumentLinkTypeLabel } from '../../document-labels';

import {
  LINK_TARGET_PARENT_TYPES,
  linkTargetParentId,
  type LinkTargetOption,
} from './link-target-select/link-target-search.service';
import { LinkTargetSelectComponent } from './link-target-select/link-target-select.component';

/** Business objects a document is linked to, as a data table; the toolbar "+" opens the "Add link" dialog. */
@Component({
  selector: 'framework-document-links-table',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FormsModule,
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
    LinkTargetSelectComponent,
  ],
  host: { class: 'd-flex flex-column flex-grow-1 min-h-0' },
  templateUrl: './document-links-table.component.html',
})
export class DocumentLinksTableComponent {
  readonly links = input<readonly AdminDocumentLink[]>([]);
  readonly disabled = input(false);
  readonly loading = input(false);
  readonly add = output<AdminDocumentLinkInput>();
  readonly remove = output<AdminDocumentLink>();
  readonly refresh = output<void>();

  readonly query = signal('');
  readonly formOpen = signal(false);
  readonly linkType = signal<AdminDocumentLinkType>('customer_profile');
  readonly targetId = signal('');
  readonly removeOpen = signal(false);
  readonly removeTarget = signal<AdminDocumentLink | null>(null);
  readonly types = ADMIN_DOCUMENT_LINK_TYPES.map((type) => ({ id: type, label: adminDocumentLinkTypeLabel(type) }));
  /** Picked parent of child types (project of a ticket, supplier of a contract, customer of a reference). */
  readonly parentOption = signal<LinkTargetOption | null>(null);
  readonly parentType = computed(() => LINK_TARGET_PARENT_TYPES[this.linkType()] ?? null);
  readonly parentId = computed(() => linkTargetParentId(this.linkType(), this.parentOption()));
  readonly targetValid = computed(() => this.targetId().trim().length > 0);

  readonly tableTitle = $localize`:@@featureDocumentsAdmin-links:Links`;
  readonly searchPlaceholder = $localize`:@@featureDocumentsAdmin-searchLinks:Search links`;
  readonly addLabel = $localize`:@@featureDocumentsAdmin-addLink:Add link`;
  readonly searchLabel = $localize`:@@featureDocumentsAdmin-linkTargetPlaceholder:Search by number or name`;
  readonly pickParentFirstLabel = $localize`:@@featureDocumentsAdmin-linkTargetParentFirst:Choose the parent first`;
  readonly removeLabel = $localize`:@@featureDocumentsAdmin-remove:Remove`;
  readonly removeTitle = $localize`:@@featureDocumentsAdmin-removeLinkTitle:Remove link?`;
  readonly removeMessage = $localize`:@@featureDocumentsAdmin-removeLinkMessage:The document is no longer shown with the linked object.`;

  readonly columns: FpcTableColumn<AdminDocumentLink>[] = [
    {
      id: 'type',
      label: $localize`:@@featureDocumentsAdmin-linkType:Type`,
      value: (link) => adminDocumentLinkTypeLabel(link.linkType),
      priority: 1,
    },
    {
      id: 'target',
      label: $localize`:@@featureDocumentsAdmin-colLinkedObject:Linked object`,
      value: (link) => link.label ?? link.targetId,
      required: true,
      priority: 1,
    },
    {
      id: 'created',
      label: $localize`:@@featureDocumentsAdmin-colCreated:Created`,
      value: (link) => link.createdAt,
      priority: 2,
    },
  ];

  /** Links matching the search (type, label, id). */
  readonly filteredLinks = computed(() => {
    const term = this.query().trim().toLowerCase();

    if (!term) return this.links();

    return this.links().filter((link) =>
      [adminDocumentLinkTypeLabel(link.linkType), link.label ?? '', link.targetId].some((value) =>
        value.toLowerCase().includes(term),
      ),
    );
  });

  readonly rowMenu = (): FpcMenuItem[] =>
    this.disabled() ? [] : [{ id: 'remove', label: this.removeLabel, icon: 'trash', danger: true }];

  typeLabel(type: AdminDocumentLinkType): string {
    return adminDocumentLinkTypeLabel(type);
  }

  time(value: string): string {
    return formatBillingDateTime(value);
  }

  openForm(): void {
    this.linkType.set('customer_profile');
    this.targetId.set('');
    this.parentOption.set(null);
    this.formOpen.set(true);
  }

  setType(type: AdminDocumentLinkType): void {
    this.linkType.set(type);
    this.targetId.set('');
    this.parentOption.set(null);
  }

  submit(): void {
    if (!this.targetValid()) return;

    this.add.emit({ linkType: this.linkType(), targetId: this.targetId().trim() });
    this.formOpen.set(false);
  }

  onRowAction(link: AdminDocumentLink, action: string): void {
    if (action === 'remove') {
      this.removeTarget.set(link);
      this.removeOpen.set(true);
    }
  }

  confirmRemove(): void {
    const link = this.removeTarget();

    if (link) this.remove.emit(link);

    this.removeOpen.set(false);
    this.removeTarget.set(null);
  }
}
