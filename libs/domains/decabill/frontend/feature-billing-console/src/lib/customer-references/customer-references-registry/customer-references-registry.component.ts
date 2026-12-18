import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  effect,
  inject,
  input,
  signal,
  untracked,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import {
  CUSTOMER_REFERENCE_KINDS,
  CUSTOMER_REFERENCE_MAX_LENGTH,
  type CustomerReferenceItem,
  type CustomerReferenceKind,
  CustomerReferencesService,
  type CustomerReferenceScope,
  fromNotificationRouteForm,
  type NotificationRouteForm,
  REFERENCE_DOCUMENT_ACCEPT,
  type ReferenceDocument,
  toNotificationRouteForm,
} from '@forepath/decabill/frontend/data-access-billing-console';
import {
  FpcAlertComponent,
  FpcBadgeComponent,
  FpcButtonComponent,
  FpcConfirmDialogComponent,
  FpcEmptyStateComponent,
  FpcFormControlComponent,
  FpcFormFieldComponent,
} from '@forepath/shared/frontend/ui-components';
import type { Observable } from 'rxjs';

import { formatBillingDate } from '../../billing-format';
import { saveDunningBlob } from '../../dunning/dunning.util';
import { NotificationRouteFieldsComponent } from '../../notification-routing/notification-route-fields/notification-route-fields.component';
import { DB_DL_DELETE, DB_DL_DOWNLOAD } from '../../shared/data-list';
import { formatFileSize } from '../../vehicles/vehicles-ui';
import { customerReferenceKindLabel, referencesErrorMessage } from '../customer-references.util';

/** Entries shown at once (newest first); the search narrows larger registries. */
const PAGE_SIZE = 50;

/**
 * The reference registry of a customer: purchase orders, contracts, projects and buyer references used on their
 * orders, with the documents backing them (signed purchase order, order e-document). Entries and documents of final
 * orders / invoices are archived (no delete).
 */
@Component({
  selector: 'framework-customer-references-registry',
  standalone: true,
  imports: [
    FormsModule,
    FpcAlertComponent,
    FpcBadgeComponent,
    FpcButtonComponent,
    FpcConfirmDialogComponent,
    FpcEmptyStateComponent,
    FpcFormControlComponent,
    FpcFormFieldComponent,
    NotificationRouteFieldsComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './customer-references-registry.component.html',
})
export class CustomerReferencesRegistryComponent {
  readonly scope = input.required<CustomerReferenceScope>();
  readonly readOnly = input(false);
  /** Control id prefix (unique per page). */
  readonly prefix = input('registry');

  private readonly service = inject(CustomerReferencesService);
  private readonly destroyRef = inject(DestroyRef);

  readonly kinds = CUSTOMER_REFERENCE_KINDS;
  readonly maxLength = CUSTOMER_REFERENCE_MAX_LENGTH;
  readonly accept = REFERENCE_DOCUMENT_ACCEPT;
  readonly downloadLabel = DB_DL_DOWNLOAD;
  readonly deleteLabel = DB_DL_DELETE;

  readonly items = signal<CustomerReferenceItem[]>([]);
  readonly total = signal(0);
  readonly loading = signal(false);
  readonly busy = signal(false);
  readonly error = signal<string | null>(null);
  readonly search = signal('');

  readonly newKind = signal<CustomerReferenceKind>('order');
  readonly newValue = signal('');
  readonly newIssuedOn = signal('');
  readonly newValidUntil = signal('');
  readonly newLabel = signal('');
  readonly newFile = signal<File | null>(null);
  readonly canAdd = computed(() => !!this.newValue().trim() && this.newValue().trim().length <= this.maxLength);

  /** Pending upload per reference id. */
  readonly uploadFiles = signal<Record<string, File | null>>({});
  readonly pendingDeleteReference = signal<CustomerReferenceItem | null>(null);
  readonly pendingDeleteDocument = signal<ReferenceDocument | null>(null);
  /** Reference whose invoice email route is being edited, and the draft. */
  readonly editingRouteId = signal<string | null>(null);
  readonly routeDraft = signal<NotificationRouteForm>({ email: '', cc: [] });

  readonly deleteReferenceTitle = $localize`:@@featureCustomerReferences-deleteTitle:Delete reference?`;
  readonly deleteReferenceMessage = computed(() => {
    const target = this.pendingDeleteReference();

    return target
      ? $localize`:@@featureCustomerReferences-deleteMessage:Delete ${target.value}:value: and its documents? Orders and invoices keep their copy of the reference.`
      : '';
  });
  readonly deleteDocumentTitle = $localize`:@@featureCustomerReferences-deleteDocumentTitle:Delete document?`;
  readonly deleteDocumentMessage = computed(() => this.pendingDeleteDocument()?.fileName ?? '');

  constructor() {
    effect(() => {
      const scope = this.scope();

      untracked(() => this.load(scope));
    });
  }

  kindLabel(kind: CustomerReferenceKind): string {
    return customerReferenceKindLabel(kind);
  }

  date(value: string | null): string {
    return value ? formatBillingDate(value) : '';
  }

  size(bytes: number): string {
    return formatFileSize(bytes);
  }

  reload(): void {
    this.load(this.scope());
  }

  onNewFileSelected(files: FileList | null): void {
    this.newFile.set(files?.[0] ?? null);
  }

  onUploadFileSelected(referenceId: string, files: FileList | null): void {
    this.uploadFiles.update((current) => ({ ...current, [referenceId]: files?.[0] ?? null }));
  }

  add(): void {
    if (!this.canAdd() || this.busy()) return;

    const scope = this.scope();
    const file = this.newFile();

    this.run(
      this.service.create(scope, {
        kind: this.newKind(),
        value: this.newValue().trim(),
        issuedOn: this.newIssuedOn() || null,
        validUntil: this.newValidUntil() || null,
        label: this.newLabel().trim() || null,
      }),
      (created) => {
        this.newValue.set('');
        this.newIssuedOn.set('');
        this.newValidUntil.set('');
        this.newLabel.set('');
        this.newFile.set(null);

        if (file) {
          this.run(this.service.uploadDocument(scope, created.id, file), () => this.reload());
        } else {
          this.reload();
        }
      },
    );
  }

  /** Invoices, credit notes, payment emails and dunning notices of documents with this reference go to its route. */
  routeSummary(item: CustomerReferenceItem): string | null {
    const route = item.notificationRoute;

    if (!route?.email) return null;

    return route.cc.length > 0
      ? $localize`:@@featureCustomerReferences-routeSummaryCc:Invoice emails to ${route.email}:email: (+${route.cc.length}:count: CC)`
      : $localize`:@@featureCustomerReferences-routeSummary:Invoice emails to ${route.email}:email:`;
  }

  editRoute(item: CustomerReferenceItem): void {
    this.routeDraft.set(toNotificationRouteForm(item.notificationRoute));
    this.editingRouteId.set(item.id);
  }

  cancelRoute(): void {
    this.editingRouteId.set(null);
  }

  saveRoute(item: CustomerReferenceItem): void {
    if (this.busy()) return;

    this.run(
      this.service.update(this.scope(), item.id, { notificationRoute: fromNotificationRouteForm(this.routeDraft()) }),
      () => {
        this.editingRouteId.set(null);
        this.reload();
      },
    );
  }

  upload(reference: CustomerReferenceItem): void {
    const file = this.uploadFiles()[reference.id];

    if (!file || this.busy()) return;

    this.run(this.service.uploadDocument(this.scope(), reference.id, file), () => {
      this.uploadFiles.update((current) => ({ ...current, [reference.id]: null }));
      this.reload();
    });
  }

  download(document: ReferenceDocument): void {
    this.run(this.service.downloadDocument(this.scope(), document.id), (blob) =>
      saveDunningBlob(blob, document.fileName),
    );
  }

  confirmDeleteReference(): void {
    const target = this.pendingDeleteReference();

    this.pendingDeleteReference.set(null);

    if (target) this.run(this.service.delete(this.scope(), target.id), () => this.reload());
  }

  confirmDeleteDocument(): void {
    const target = this.pendingDeleteDocument();

    this.pendingDeleteDocument.set(null);

    if (target) this.run(this.service.deleteDocument(this.scope(), target.id), () => this.reload());
  }

  private load(scope: CustomerReferenceScope): void {
    this.loading.set(true);
    this.service
      .list(scope, { search: this.search().trim() || undefined, limit: PAGE_SIZE })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (page) => {
          this.items.set(page.items);
          this.total.set(page.total);
          this.loading.set(false);
        },
        error: (error: unknown) => {
          this.error.set(referencesErrorMessage(error));
          this.loading.set(false);
        },
      });
  }

  private run<T>(request: Observable<T>, done: (result: T) => void): void {
    this.busy.set(true);
    this.error.set(null);
    request.pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (result) => {
        this.busy.set(false);
        done(result);
      },
      error: (error: unknown) => {
        this.busy.set(false);
        this.error.set(referencesErrorMessage(error));
      },
    });
  }
}
