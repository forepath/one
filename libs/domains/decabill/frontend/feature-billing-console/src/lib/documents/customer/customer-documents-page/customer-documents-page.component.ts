import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  OnInit,
  computed,
  inject,
  signal,
  untracked,
} from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router } from '@angular/router';
import {
  DocumentsFacade,
  DocumentsService,
  type CustomerDocumentListItem,
} from '@forepath/decabill/frontend/data-access-billing-console';
import { formatBillingDate } from '@forepath/decabill/frontend/ui-billing-format';
import { DB_DL_OPEN } from '@forepath/decabill/frontend/ui-texts';
import { NotifyService } from '@forepath/shared/frontend/data-access-notification-center';
import {
  FpcDataTableComponent,
  FpcEmptyStateComponent,
  FpcPageHeaderComponent,
  FpcTabComponent,
  FpcTabGroupComponent,
  type FpcMenuItem,
  type FpcTableColumn,
  type FpcTableState,
} from '@forepath/shared/frontend/ui-components';
import { saveFile } from '@forepath/shared/frontend/util-download';

import { dbServerPaging } from '../../../shared/server-paging';
import { documentStatusLabel, documentStatusTone } from '../../document-signing/signing-ui';

export type CustomerDocumentsTab = 'to-sign' | 'all';

/** State column: the customer's own task first (signature needed), else the document status. */
export function customerDocumentState(item: CustomerDocumentListItem): FpcTableState {
  if (item.myParty?.canSign) {
    return {
      label: $localize`:@@featureDocuments-stateSignatureNeeded:Your signature is needed`,
      tone: 'warning',
      icon: 'pen',
    };
  }

  return { label: documentStatusLabel(item.status), tone: documentStatusTone(item.status) };
}

/**
 * Documents of the signed-in customer: open signature requests ("To sign") and all documents they sign, receive a copy
 * of or that were shared with them. A row opens the document (signing page when it is their turn).
 */
@Component({
  selector: 'framework-customer-documents-page',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FpcDataTableComponent,
    FpcEmptyStateComponent,
    FpcPageHeaderComponent,
    FpcTabComponent,
    FpcTabGroupComponent,
  ],
  templateUrl: './customer-documents-page.component.html',
  host: { class: 'd-flex flex-column flex-grow-1 min-h-0' },
})
export class CustomerDocumentsPageComponent implements OnInit {
  private readonly facade = inject(DocumentsFacade);
  private readonly service = inject(DocumentsService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly destroyRef = inject(DestroyRef);
  private readonly notify = inject(NotifyService);

  readonly pageTitle = $localize`:@@featureDocuments-pageTitle:Documents`;
  readonly toSignLabel = $localize`:@@featureDocuments-tabToSign:To sign`;
  readonly allLabel = $localize`:@@featureDocuments-tabAll:All documents`;
  readonly searchPlaceholder = $localize`:@@featureDocuments-search:Search number or title`;
  readonly downloadLabel = $localize`:@@featureDocuments-downloadSigned:Download signed document`;

  readonly activeTab = signal<CustomerDocumentsTab>('to-sign');

  readonly toSign = toSignal(this.facade.toSign$, { initialValue: [] as CustomerDocumentListItem[] });
  readonly toSignLoading = toSignal(this.facade.toSignLoading$, { initialValue: false });
  readonly toSignError = toSignal(this.facade.toSignError$, { initialValue: null as string | null });
  /** Search of the "To sign" tab (a short list, filtered here by number and title). */
  readonly toSignQuery = signal('');
  readonly toSignRows = computed(() => {
    const term = this.toSignQuery().trim().toLowerCase();

    return term
      ? this.toSign().filter((item) => `${item.number} ${item.title}`.toLowerCase().includes(term))
      : this.toSign();
  });
  readonly items = toSignal(this.facade.items$, { initialValue: [] as CustomerDocumentListItem[] });
  readonly total = toSignal(this.facade.total$, { initialValue: 0 });
  readonly loading = toSignal(this.facade.loading$, { initialValue: false });
  readonly error = toSignal(this.facade.error$, { initialValue: null as string | null });

  /** All documents → `GET /documents?limit&offset&search` (only while the tab is shown). */
  readonly paging = dbServerPaging(
    (query) => {
      if (untracked(this.activeTab) === 'all') {
        this.facade.load({
          search: query.search,
          limit: query.pageSize,
          offset: (query.page - 1) * query.pageSize,
        });
      }
    },
    { url: 'doc-' },
  );

  readonly columns: FpcTableColumn<CustomerDocumentListItem>[] = [
    {
      id: 'state',
      label: $localize`:@@featureDocuments-colState:State`,
      type: 'state',
      state: customerDocumentState,
    },
    {
      id: 'number',
      label: $localize`:@@featureDocuments-colNumber:Number`,
      value: (item) => item.number,
      mono: true,
      priority: 2,
    },
    {
      id: 'title',
      label: $localize`:@@featureDocuments-colTitle:Title`,
      value: (item) => item.title,
      required: true,
      priority: 1,
    },
    {
      id: 'sentAt',
      label: $localize`:@@featureDocuments-colSent:Sent`,
      value: (item) => (item.sentAt ? formatBillingDate(item.sentAt) : ''),
      priority: 3,
    },
    {
      id: 'expiresAt',
      label: $localize`:@@featureDocuments-colExpires:Sign by`,
      value: (item) => (item.status === 'in_progress' && item.expiresAt ? formatBillingDate(item.expiresAt) : ''),
      priority: 2,
    },
    {
      id: 'completedAt',
      label: $localize`:@@featureDocuments-colCompleted:Completed`,
      value: (item) => (item.completedAt ? formatBillingDate(item.completedAt) : ''),
      priority: 3,
    },
  ];

  readonly rowMenu = (item: CustomerDocumentListItem): readonly FpcMenuItem[] => [
    { id: 'open', label: DB_DL_OPEN, icon: 'box-arrow-up-right' },
    ...(item.hasFinal ? [{ id: 'final', label: this.downloadLabel, icon: 'download' }] : []),
  ];

  ngOnInit(): void {
    const tab = this.route.snapshot.queryParamMap.get('tab');

    if (tab === 'all') this.activeTab.set('all');

    this.facade.loadToSign();
  }

  onTabChange(id: string | null): void {
    const tab: CustomerDocumentsTab = id === 'all' ? 'all' : 'to-sign';

    this.activeTab.set(tab);
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { tab: tab === 'all' ? 'all' : null },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });

    if (tab === 'all') this.paging.reload();
    else this.facade.loadToSign();
  }

  open(item: CustomerDocumentListItem): void {
    void this.router.navigate(['/documents', item.id]);
  }

  onRowAction(item: CustomerDocumentListItem, action: string): void {
    if (action === 'open') {
      this.open(item);
    } else if (action === 'final') {
      this.downloadFinal(item);
    }
  }

  downloadFinal(item: CustomerDocumentListItem): void {
    this.service
      .downloadFinal(item.id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (blob) => saveFile(blob, `${item.number}-signed.pdf`),
        error: () =>
          this.notify.error(
            $localize`:@@featureDocuments-downloadFailed:The signed document could not be downloaded. Please try again.`,
          ),
      });
  }
}
