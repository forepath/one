import { ChangeDetectionStrategy, Component, DestroyRef, OnDestroy, computed, inject } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import {
  DocumentsFacade,
  DocumentsService,
  type CustomerDocumentDetail,
  type CustomerDocumentParty,
  type DocumentSigningTarget,
} from '@forepath/decabill/frontend/data-access-billing-console';
import { formatBillingDate, formatBillingDateTime } from '@forepath/decabill/frontend/ui-billing-format';
import { NotifyService } from '@forepath/shared/frontend/data-access-notification-center';
import {
  FpcAlertComponent,
  FpcBadgeComponent,
  FpcButtonComponent,
  FpcDataTableComponent,
  FpcEmptyStateComponent,
  FpcKeyValueListComponent,
  FpcPageHeaderComponent,
  FpcPanelComponent,
  FpcPanelGridComponent,
  FpcTableCellDirective,
  type FpcKeyValueItem,
  type FpcTableColumn,
} from '@forepath/shared/frontend/ui-components';
import { saveFile } from '@forepath/shared/frontend/util-download';
import { distinctUntilChanged, filter, map } from 'rxjs';

import { DocumentSigningComponent } from '../../document-signing/document-signing.component';
import {
  documentPartyStatusLabel,
  documentPartyStatusTone,
  documentStatusLabel,
  documentStatusTone,
} from '../../document-signing/signing-ui';

/**
 * One document of the signed-in customer: signers get the signing page (their turn, already signed or waiting);
 * copy recipients and shared documents show the parties and the PDFs (content as sent, signed final when completed).
 */
@Component({
  selector: 'framework-customer-document-detail-page',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    RouterLink,
    DocumentSigningComponent,
    FpcAlertComponent,
    FpcBadgeComponent,
    FpcButtonComponent,
    FpcDataTableComponent,
    FpcEmptyStateComponent,
    FpcKeyValueListComponent,
    FpcPageHeaderComponent,
    FpcPanelComponent,
    FpcPanelGridComponent,
    FpcTableCellDirective,
  ],
  templateUrl: './customer-document-detail-page.component.html',
  styleUrl: './customer-document-detail-page.component.scss',
  host: { class: 'd-flex flex-column flex-grow-1 min-h-0' },
})
export class CustomerDocumentDetailPageComponent implements OnDestroy {
  private readonly facade = inject(DocumentsFacade);
  private readonly service = inject(DocumentsService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);
  private readonly notify = inject(NotifyService);

  readonly documentId = toSignal<string | null, null>(
    this.route.paramMap.pipe(
      map((params) => params.get('id')),
      filter((id): id is string => !!id),
      distinctUntilChanged(),
    ),
    { initialValue: null },
  );
  readonly detail = toSignal(this.facade.detail$, { initialValue: null as CustomerDocumentDetail | null });
  readonly loading = toSignal(this.facade.detailLoading$, { initialValue: false });
  readonly error = toSignal(this.facade.detailError$, { initialValue: null as string | null });

  /** Signers sign here (the signing component shows their state); others only read. */
  private readonly isSigner = computed(() => {
    const detail = this.detail();

    return !!detail && detail.id === this.documentId() && detail.myParty?.action === 'sign';
  });
  /** Stable per document: reloading the detail after signing must not restart the signing component. */
  readonly signingTarget = computed<DocumentSigningTarget | null>(() => {
    const id = this.documentId();

    return id && this.isSigner() ? { kind: 'customer', documentId: id } : null;
  });

  /** The loaded document for the page header (read-only view and signing view alike). */
  readonly headerDetail = computed(() => {
    const detail = this.detail();

    return detail && detail.id === this.documentId() ? detail : null;
  });

  /** The loaded document when it is shown read-only (copy recipients, shared documents). */
  readonly readonlyDetail = computed(() => {
    const detail = this.detail();

    return detail && detail.id === this.documentId() && !this.signingTarget() ? detail : null;
  });
  readonly detailItems = computed<FpcKeyValueItem[]>(() => {
    const detail = this.readonlyDetail();

    if (!detail) return [];

    return [
      { key: 'number', label: $localize`:@@featureDocuments-colNumber:Number`, value: detail.number, mono: true },
      {
        key: 'status',
        label: $localize`:@@featureDocuments-colStatus:Status`,
        value: documentStatusLabel(detail.status),
      },
      { key: 'sent', label: $localize`:@@featureDocuments-colSent:Sent`, value: formatBillingDate(detail.sentAt) },
      {
        key: 'completed',
        label: $localize`:@@featureDocuments-colCompleted:Completed`,
        value: detail.completedAt ? formatBillingDate(detail.completedAt) : null,
      },
      { key: 'message', label: $localize`:@@featureDocuments-message:Message`, value: detail.message },
    ];
  });
  readonly partyColumns: FpcTableColumn<CustomerDocumentParty>[] = [
    {
      id: 'party',
      label: $localize`:@@featureDocuments-colParty:Party`,
      value: (party) => party.name,
      required: true,
      priority: 1,
    },
    {
      id: 'role',
      label: $localize`:@@featureDocuments-colRole:Role`,
      value: (party) => party.roleLabel ?? '-',
      priority: 2,
    },
    {
      id: 'status',
      label: $localize`:@@featureDocuments-colStatus:Status`,
      value: (party) => documentPartyStatusLabel(party.status),
      priority: 1,
    },
    {
      id: 'signed',
      label: $localize`:@@featureDocuments-colSigned:Signed`,
      value: (party) => (party.signedAt ? formatBillingDateTime(party.signedAt) : '-'),
      priority: 2,
    },
  ];

  readonly detailsTitle = $localize`:@@featureDocuments-detailsPanel:Details`;
  readonly partiesTitle = $localize`:@@featureDocuments-parties:Parties`;
  readonly downloadContentLabel = $localize`:@@featureDocuments-downloadContent:Download PDF`;
  readonly downloadFinalLabel = $localize`:@@featureDocuments-downloadFinal:Download signed document`;
  readonly pageTitle = $localize`:@@featureDocuments-detailTitle:Document`;
  readonly backLabel = $localize`:@@featureDocuments-back:Back to documents`;
  readonly statusLabel = documentStatusLabel;
  readonly statusTone = documentStatusTone;
  readonly partyStatusLabel = documentPartyStatusLabel;
  readonly partyStatusTone = documentPartyStatusTone;

  constructor() {
    this.route.paramMap
      .pipe(
        map((params) => params.get('id')),
        filter((id): id is string => !!id),
        distinctUntilChanged(),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((id) => this.facade.loadDetail(id));
  }

  ngOnDestroy(): void {
    this.facade.clearDetail();
  }

  back(): void {
    void this.router.navigate(['/documents']);
  }

  download(kind: 'content' | 'final'): void {
    const detail = this.detail();

    if (!detail) return;

    const request$ = kind === 'final' ? this.service.downloadFinal(detail.id) : this.service.downloadContent(detail.id);

    request$.pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (blob) => saveFile(blob, kind === 'final' ? `${detail.number}-signed.pdf` : `${detail.number}.pdf`),
      error: () =>
        this.notify.error(
          $localize`:@@featureDocuments-downloadFailedGeneric:The document could not be downloaded. Please try again.`,
        ),
    });
  }
}
