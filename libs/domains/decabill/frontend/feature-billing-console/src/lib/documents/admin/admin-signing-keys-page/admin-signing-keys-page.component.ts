import { ChangeDetectionStrategy, Component, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import {
  AdminSigningKeysService,
  SIGNING_KEY_KINDS,
  type SigningKeyKind,
  type SigningKeyOwnerType,
  type SigningKeyResponse,
} from '@forepath/decabill/frontend/data-access-billing-console';
import {
  FpcAlertComponent,
  FpcButtonComponent,
  FpcConfirmDialogComponent,
  FpcDataTableComponent,
  FpcEmptyStateComponent,
  FpcFormControlComponent,
  FpcPageHeaderComponent,
  FpcTableCellDirective,
  fpcCopyText,
  type FpcMenuItem,
  type FpcTableColumn,
} from '@forepath/shared/frontend/ui-components';

import { formatBillingDate, formatBillingDateTime } from '../../../billing-format';
import { dbCopyIdItem } from '../../../shared/data-list';
import { dbServerPaging, type DbPageQuery } from '../../../shared/server-paging';
import { documentRequestErrorMessage, saveDocumentBlob } from '../../authoring/document-authoring.util';

export function signingKeyKindLabel(kind: SigningKeyKind): string {
  switch (kind) {
    case 'tenant_ca':
      return $localize`:@@featureDocumentsSigningKeys-kindTenantCa:Tenant root`;
    case 'platform_seal':
      return $localize`:@@featureDocumentsSigningKeys-kindPlatformSeal:Platform seal`;
    case 'signer':
      return $localize`:@@featureDocumentsSigningKeys-kindSigner:Signer`;
  }
}

export function signingKeyOwnerLabel(ownerType: SigningKeyOwnerType): string {
  switch (ownerType) {
    case 'tenant':
      return $localize`:@@featureDocumentsSigningKeys-ownerTenant:Tenant`;
    case 'user':
      return $localize`:@@featureDocumentsSigningKeys-ownerUser:Account`;
    case 'external_signer':
      return $localize`:@@featureDocumentsSigningKeys-ownerExternal:External signer`;
  }
}

/**
 * Administration, Documents, Signing keys (admins only): the tenant's document signing PKI (root, platform seal and
 * signer keys; public data only) with a kind filter, rotation of the platform seal key and the root certificates as
 * PEM download (to trust them in PDF readers).
 */
@Component({
  selector: 'framework-admin-signing-keys-page',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FormsModule,
    FpcAlertComponent,
    FpcButtonComponent,
    FpcConfirmDialogComponent,
    FpcDataTableComponent,
    FpcEmptyStateComponent,
    FpcFormControlComponent,
    FpcPageHeaderComponent,
    FpcTableCellDirective,
  ],
  templateUrl: './admin-signing-keys-page.component.html',
})
export class AdminSigningKeysPageComponent {
  private readonly service = inject(AdminSigningKeysService);
  private readonly destroyRef = inject(DestroyRef);

  readonly kind = signal<SigningKeyKind | ''>('');
  readonly items = signal<SigningKeyResponse[]>([]);
  readonly total = signal(0);
  readonly loading = signal(false);
  readonly error = signal<string | null>(null);
  readonly rotateOpen = signal(false);
  readonly rotating = signal(false);
  readonly downloadingRoots = signal(false);
  readonly notice = signal<{ tone: 'success' | 'danger'; message: string } | null>(null);

  readonly paging = dbServerPaging((query) => this.load(query), { url: 'key-', filters: () => this.kind() });

  readonly kinds = SIGNING_KEY_KINDS.map((kind) => ({ id: kind, label: signingKeyKindLabel(kind) }));

  readonly pageTitle = $localize`:@@featureDocumentsSigningKeys-title:Signing keys`;
  readonly kindFilterLabel = $localize`:@@featureDocumentsSigningKeys-kindFilter:Kind`;
  readonly allKindsLabel = $localize`:@@featureDocumentsSigningKeys-allKinds:All kinds`;
  readonly copyFingerprintLabel = $localize`:@@featureDocumentsSigningKeys-copyFingerprint:Copy fingerprint`;
  readonly searchPlaceholder = $localize`:@@featureDocumentsSigningKeys-search:Search name, fingerprint or serial`;
  readonly downloadRootsLabel = $localize`:@@featureDocumentsSigningKeys-downloadRoots:Download root certificates`;
  readonly rotateLabel = $localize`:@@featureDocumentsSigningKeys-rotate:Rotate platform key`;
  readonly rotateTitle = $localize`:@@featureDocumentsSigningKeys-rotateTitle:Rotate the platform key?`;
  readonly rotateMessage = $localize`:@@featureDocumentsSigningKeys-rotateMessage:The current platform seal key is retired and a new one seals all documents from now on. Documents sealed before keep verifying with the retired key.`;
  readonly rotateConfirmLabel = $localize`:@@featureDocumentsSigningKeys-rotateConfirm:Rotate`;
  readonly rotatedText = $localize`:@@featureDocumentsSigningKeys-rotated:The platform key was rotated.`;
  readonly rotateFailedText = $localize`:@@featureDocumentsSigningKeys-rotateFailed:The platform key could not be rotated.`;
  readonly loadFailedText = $localize`:@@featureDocumentsSigningKeys-loadFailed:The signing keys could not be loaded.`;
  readonly downloadFailedText = $localize`:@@featureDocumentsSigningKeys-downloadFailed:The root certificates could not be downloaded.`;
  readonly activeLabel = $localize`:@@featureDocumentsSigningKeys-active:Active`;
  readonly retiredLabel = $localize`:@@featureDocumentsSigningKeys-retired:Retired`;

  readonly columns: FpcTableColumn<SigningKeyResponse>[] = [
    {
      id: 'status',
      label: $localize`:@@featureDocumentsSigningKeys-colStatus:Status`,
      type: 'state',
      iconOnly: false,
      state: (row) =>
        row.retiredAt
          ? { label: this.retiredLabel, tone: 'neutral', icon: 'archive' }
          : { label: this.activeLabel, tone: 'success', icon: 'check-circle' },
    },
    {
      id: 'kind',
      label: $localize`:@@featureDocumentsSigningKeys-colKind:Kind`,
      value: (row) => signingKeyKindLabel(row.kind),
      priority: 1,
    },
    {
      id: 'subject',
      label: $localize`:@@featureDocumentsSigningKeys-colSubject:Subject`,
      value: (row) => row.subjectName,
      required: true,
      priority: 1,
    },
    {
      id: 'owner',
      label: $localize`:@@featureDocumentsSigningKeys-colOwner:Owner`,
      value: (row) => signingKeyOwnerLabel(row.ownerType),
      priority: 3,
    },
    {
      id: 'fingerprint',
      label: $localize`:@@featureDocumentsSigningKeys-colFingerprint:Fingerprint`,
      priority: 2,
    },
    {
      id: 'algorithm',
      label: $localize`:@@featureDocumentsSigningKeys-colAlgorithm:Algorithm`,
      value: (row) => row.algorithm,
      priority: 3,
    },
    {
      id: 'validUntil',
      label: $localize`:@@featureDocumentsSigningKeys-colValidUntil:Valid until`,
      value: (row) => formatBillingDate(row.notAfter),
      priority: 2,
    },
    {
      id: 'createdAt',
      label: $localize`:@@featureDocumentsSigningKeys-colCreated:Created`,
      value: (row) => formatBillingDateTime(row.createdAt),
      priority: 3,
    },
    {
      id: 'retiredAt',
      label: $localize`:@@featureDocumentsSigningKeys-colRetired:Retired`,
      value: (row) => (row.retiredAt ? formatBillingDateTime(row.retiredAt) : ''),
      priority: 3,
    },
  ];

  readonly rowMenu = (): FpcMenuItem[] => [
    { id: 'copy-fingerprint', label: this.copyFingerprintLabel, icon: 'fingerprint' },
    dbCopyIdItem(),
  ];

  setKind(kind: string): void {
    this.kind.set((SIGNING_KEY_KINDS as readonly string[]).includes(kind) ? (kind as SigningKeyKind) : '');
  }

  onRowAction(row: SigningKeyResponse, action: string): void {
    if (action === 'copy-fingerprint') this.copyFingerprint(row);
  }

  copyFingerprint(row: SigningKeyResponse): void {
    fpcCopyText(row.fingerprint);
  }

  confirmRotate(): void {
    if (this.rotating()) return;

    this.rotating.set(true);
    this.notice.set(null);
    this.service
      .rotatePlatformKey()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.rotating.set(false);
          this.rotateOpen.set(false);
          this.notice.set({ tone: 'success', message: this.rotatedText });
          this.paging.reload();
        },
        error: (error: unknown) => {
          this.rotating.set(false);
          this.rotateOpen.set(false);
          this.notice.set({ tone: 'danger', message: documentRequestErrorMessage(error, this.rotateFailedText) });
        },
      });
  }

  downloadRootCertificates(): void {
    this.downloadingRoots.set(true);
    this.service
      .downloadRootCertificates()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (blob) => {
          this.downloadingRoots.set(false);
          saveDocumentBlob(blob, 'document-signing-root-certificates.pem');
        },
        error: (error: unknown) => {
          this.downloadingRoots.set(false);
          this.notice.set({ tone: 'danger', message: documentRequestErrorMessage(error, this.downloadFailedText) });
        },
      });
  }

  private load(query: DbPageQuery): void {
    this.loading.set(true);
    this.service
      .list({
        kind: this.kind() || null,
        search: query.search,
        limit: query.pageSize,
        offset: (query.page - 1) * query.pageSize,
      })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (page) => {
          this.items.set(page.items);
          this.total.set(page.total);
          this.loading.set(false);
          this.error.set(null);
        },
        error: (error: unknown) => {
          this.loading.set(false);
          this.error.set(documentRequestErrorMessage(error, this.loadFailedText));
        },
      });
  }
}
