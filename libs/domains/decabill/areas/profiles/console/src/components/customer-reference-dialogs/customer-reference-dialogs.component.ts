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
  fromNotificationRouteForm,
  type NotificationRouteForm,
  toNotificationRouteForm,
} from '@decabill/notifications-api';
import {
  CUSTOMER_REFERENCE_KINDS,
  CUSTOMER_REFERENCE_MAX_LENGTH,
  type CustomerReferenceFile,
  type CustomerReferenceItem,
  type CustomerReferenceKind,
  type CustomerReferenceScope,
} from '@decabill/profiles-api';
import { formatFileSize } from '@forepath/decabill/frontend/ui-billing-format';
import { formatBillingDate } from '@forepath/decabill/frontend/ui-billing-format';
import { DB_DL_DELETE, DB_DL_DOWNLOAD } from '@forepath/decabill/frontend/ui-texts';
import { NotificationRouteDirective } from '@forepath/decabill/frontend/util-contributor-host';
import {
  FpcAlertComponent,
  FpcBadgeComponent,
  FpcButtonComponent,
  FpcConfirmDialogComponent,
  FpcEmptyStateComponent,
  FpcFormControlComponent,
  FpcFormFieldComponent,
  FpcItemCardComponent,
  type FpcKeyValueItem,
  FpcKeyValueListComponent,
  FpcModalComponent,
  FpcModalFooterDirective,
} from '@forepath/shared/frontend/ui-components';
import { saveFile } from '@forepath/shared/frontend/util-download';
import { readEntryConflict } from '@forepath/shared/frontend/util-versions';
import { type Observable, of, switchMap } from 'rxjs';

import { REFERENCE_DOCUMENT_ACCEPT } from '../../constants/customer-reference-files.constants';
import { customerReferenceKindLabel, referencesErrorMessage } from '../../labels/customer-reference.labels';
import { CustomerReferencesFacade } from '../../state/customer-references/customer-references.facade';
import type { RouteValues } from '../../types/profile-forms.types';
import { toRouteValues } from '../../utils/reference-route.utils';
import { ProfileConflictDialogComponent } from '../profile-conflict-dialog/profile-conflict-dialog.component';

/**
 * Create and details dialogs of the reference registry. They live at page level (outside the profile modal), which
 * steps aside while one is open: `swapToOverlayModal` before opening, `restoreUnderlyingModal` on
 * `(closed)`. `changed` tells the host to reload the registry.
 */
@Component({
  selector: 'decabill-customer-reference-dialogs',
  standalone: true,
  imports: [
    FormsModule,
    FpcAlertComponent,
    FpcBadgeComponent,
    FpcButtonComponent,
    FpcConfirmDialogComponent,
    FpcFormControlComponent,
    FpcFormFieldComponent,
    FpcItemCardComponent,
    FpcKeyValueListComponent,
    FpcModalComponent,
    FpcModalFooterDirective,
    NotificationRouteDirective,
    ProfileConflictDialogComponent,
    FpcEmptyStateComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './customer-reference-dialogs.component.html',
})
export class CustomerReferenceDialogsComponent {
  readonly scope = input.required<CustomerReferenceScope | null>();
  /** Control id prefix (unique per page). */
  readonly prefix = input('referenceDialog');
  readonly readOnly = input(false);
  readonly createOpen = model(false);
  readonly detailsOpen = model(false);
  /** Reference of the details dialog (reloaded after each change). */
  readonly detailsItem = model<CustomerReferenceItem | null>(null);
  /** A dialog closed (restore the underlying modal). */
  readonly closed = output<void>();
  /** An entry was created or changed (reload the registry). */
  readonly changed = output<void>();
  private readonly references = inject(CustomerReferencesFacade);
  private readonly destroyRef = inject(DestroyRef);
  readonly kinds = CUSTOMER_REFERENCE_KINDS;
  readonly maxLength = CUSTOMER_REFERENCE_MAX_LENGTH;
  readonly accept = REFERENCE_DOCUMENT_ACCEPT;
  readonly downloadLabel = DB_DL_DOWNLOAD;
  readonly deleteLabel = DB_DL_DELETE;
  readonly busy = signal(false);
  readonly error = signal<string | null>(null);
  // Create dialog
  readonly newKind = signal<CustomerReferenceKind>('order');
  readonly newValue = signal('');
  readonly newIssuedOn = signal('');
  readonly newValidUntil = signal('');
  readonly newLabel = signal('');
  readonly newFile = signal<File | null>(null);
  readonly newRoute = signal<NotificationRouteForm>({ email: '', cc: [] });
  readonly canCreate = computed(() => !!this.newValue().trim() && this.newValue().trim().length <= this.maxLength);
  // Details dialog
  readonly uploadFile = signal<File | null>(null);
  readonly routeDraft = signal<NotificationRouteForm>({ email: '', cc: [] });
  /** The reference as it is saved now, if somebody else has changed it in the meantime. */
  readonly conflict = signal<CustomerReferenceItem | null>(null);
  readonly toRouteValues = toRouteValues;
  readonly pendingDeleteDocument = signal<CustomerReferenceFile | null>(null);
  readonly deleteDocumentTitle = $localize`:@@featureCustomerReferences-deleteDocumentTitle:Delete document?`;
  readonly deleteDocumentMessage = computed(() => this.pendingDeleteDocument()?.fileName ?? '');
  readonly createTitle = $localize`:@@featureCustomerReferences-createTitle:Add reference`;
  readonly detailsTitle = computed(() => {
    const item = this.detailsItem();

    return item ? `${customerReferenceKindLabel(item.kind)} ${item.value}` : '';
  });
  readonly detailsFacts = computed<FpcKeyValueItem[]>(() => {
    const item = this.detailsItem();

    if (!item) return [];

    return [
      {
        key: 'kind',
        label: $localize`:@@featureCustomerReferences-kindLabel:Kind`,
        value: customerReferenceKindLabel(item.kind),
      },
      { key: 'value', label: $localize`:@@featureCustomerReferences-valueLabel:Reference`, value: item.value },
      { key: 'label', label: $localize`:@@featureCustomerReferences-labelLabel:Label`, value: item.label },
      {
        key: 'issuedOn',
        label: $localize`:@@featureCustomerReferences-issuedOnLabel:Dated`,
        value: item.issuedOn ? formatBillingDate(item.issuedOn) : null,
      },
      {
        key: 'validUntil',
        label: $localize`:@@featureCustomerReferences-validUntilLabel:Valid until`,
        value: item.validUntil ? formatBillingDate(item.validUntil) : null,
      },
    ];
  });

  constructor() {
    // Fresh form state whenever a dialog opens.
    effect(() => {
      if (this.createOpen()) {
        this.resetCreate();
      }
    });
    effect(() => {
      if (this.detailsOpen()) {
        this.uploadFile.set(null);
        this.error.set(null);
        this.conflict.set(null);
        this.routeDraft.set(toNotificationRouteForm(untracked(this.detailsItem)?.notificationRoute));
      }
    });
  }

  readonly readRoute = (): RouteValues => ({ notificationRoute: this.routeDraft() });

  kindLabel(kind: CustomerReferenceKind): string {
    return customerReferenceKindLabel(kind);
  }

  size(bytes: number): string {
    return formatFileSize(bytes);
  }

  onNewFileSelected(files: FileList | null): void {
    this.newFile.set(files?.[0] ?? null);
  }

  onUploadFileSelected(files: FileList | null): void {
    this.uploadFile.set(files?.[0] ?? null);
  }

  /** Registers the reference (with route), then stores the optional document; closes on success. */
  create(): void {
    const scope = this.scope();

    if (!scope || !this.canCreate() || this.busy()) return;

    const file = this.newFile();
    const route = fromNotificationRouteForm(this.newRoute());

    this.run(
      this.references
        .create(scope, {
          kind: this.newKind(),
          value: this.newValue().trim(),
          issuedOn: this.newIssuedOn() || null,
          validUntil: this.newValidUntil() || null,
          label: this.newLabel().trim() || null,
          ...(route ? { notificationRoute: route } : {}),
        })
        .pipe(switchMap((created) => (file ? this.references.uploadDocument(scope, created.id, file) : of(created)))),
      () => {
        this.changed.emit();
        this.createOpen.set(false);
      },
    );
  }

  saveRoute(): void {
    const scope = this.scope();
    const item = this.detailsItem();

    if (!scope || !item || this.busy()) return;

    this.run(
      this.references.update(
        scope,
        item.id,
        { notificationRoute: fromNotificationRouteForm(this.routeDraft()) },
        item.version,
      ),
      () => this.refreshDetails(),
    );
  }

  /** Goes on with what is saved now, and with my change if the person wants it. */
  continueWith({ notificationRoute }: RouteValues): void {
    this.detailsItem.set(this.conflict());
    this.routeDraft.set(notificationRoute);
    this.conflict.set(null);
  }

  upload(): void {
    const scope = this.scope();
    const item = this.detailsItem();
    const file = this.uploadFile();

    if (!scope || !item || !file || this.busy()) return;

    this.run(this.references.uploadDocument(scope, item.id, file), () => {
      this.uploadFile.set(null);
      this.refreshDetails();
    });
  }

  download(document: CustomerReferenceFile): void {
    const scope = this.scope();

    if (!scope) return;

    this.run(this.references.downloadDocument(scope, document.id), (blob) => saveFile(blob, document.fileName));
  }

  confirmDeleteDocument(): void {
    const scope = this.scope();
    const target = this.pendingDeleteDocument();

    this.pendingDeleteDocument.set(null);

    if (scope && target) this.run(this.references.deleteDocument(scope, target.id), () => this.refreshDetails());
  }

  private refreshDetails(): void {
    const scope = this.scope();
    const item = this.detailsItem();

    this.changed.emit();

    if (!scope || !item) return;

    this.references
      .get(scope, item.id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (fresh) => {
          this.detailsItem.set(fresh);
          this.routeDraft.set(toNotificationRouteForm(fresh.notificationRoute));
        },
        error: (error: unknown) => this.error.set(referencesErrorMessage(error)),
      });
  }

  private resetCreate(): void {
    this.newKind.set('order');
    this.newValue.set('');
    this.newIssuedOn.set('');
    this.newValidUntil.set('');
    this.newLabel.set('');
    this.newFile.set(null);
    this.newRoute.set({ email: '', cc: [] });
    this.error.set(null);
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
        const current = readEntryConflict<CustomerReferenceItem>(error);

        this.busy.set(false);

        if (current) this.conflict.set(current);
        else this.error.set(referencesErrorMessage(error));
      },
    });
  }
}
