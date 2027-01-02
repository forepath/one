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
import { type CustomerDocumentListItem, DOCUMENTS_AREA } from '@decabill/documents-api';
import { formatBillingDate } from '@forepath/decabill/frontend/ui-billing-format';
import { DB_DL_OPEN } from '@forepath/decabill/frontend/ui-texts';
import { NotifyService } from '@forepath/shared/frontend/data-access-notification-center';
import {
  FpcDataTableComponent,
  FpcEmptyStateComponent,
  type FpcMenuItem,
  FpcPageHeaderComponent,
  fpcServerPaging,
  FpcTabComponent,
  FpcTabGroupComponent,
  type FpcTableColumn,
} from '@forepath/shared/frontend/ui-components';
import { saveFile } from '@forepath/shared/frontend/util-download';
import { liveReload } from '@forepath/shared/frontend/util-live';

import { CustomerDocumentFilesFacade } from '../../state/customer-document-files/customer-document-files.facade';
import { DocumentsFacade } from '../../state/documents/documents.facade';
import { CustomerDocumentsTab } from '../../types/document-pages.types';
import { customerDocumentState } from '../../utils/customer-documents-page.utils';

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
  private readonly files = inject(CustomerDocumentFilesFacade);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly destroyRef = inject(DestroyRef);
  private readonly notify = inject(NotifyService);
  readonly pageTitle = $localize`:@@documents-own-pageTitle:Documents`;
  readonly toSignLabel = $localize`:@@documents-own-tabToSign:To sign`;
  readonly allLabel = $localize`:@@documents-own-tabAll:All documents`;
  readonly searchPlaceholder = $localize`:@@documents-own-search:Search number or title`;
  readonly downloadLabel = $localize`:@@documents-own-downloadSigned:Download signed document`;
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
  readonly paging = fpcServerPaging(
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
      label: $localize`:@@documents-own-colState:State`,
      type: 'state',
      state: customerDocumentState,
    },
    {
      id: 'number',
      label: $localize`:@@documents-own-colNumber:Number`,
      value: (item) => item.number,
      mono: true,
      priority: 2,
    },
    {
      id: 'title',
      label: $localize`:@@documents-own-colTitle:Title`,
      value: (item) => item.title,
      required: true,
      priority: 1,
    },
    {
      id: 'sentAt',
      label: $localize`:@@documents-own-colSent:Sent`,
      value: (item) => (item.sentAt ? formatBillingDate(item.sentAt) : ''),
      priority: 3,
    },
    {
      id: 'expiresAt',
      label: $localize`:@@documents-own-colExpires:Sign by`,
      value: (item) => (item.status === 'in_progress' && item.expiresAt ? formatBillingDate(item.expiresAt) : ''),
      priority: 2,
    },
    {
      id: 'completedAt',
      label: $localize`:@@documents-own-colCompleted:Completed`,
      value: (item) => (item.completedAt ? formatBillingDate(item.completedAt) : ''),
      priority: 3,
    },
  ];

  constructor() {
    liveReload(DOCUMENTS_AREA, () => {
      this.facade.loadToSign(true);

      if (this.activeTab() === 'all') {
        const pageSize = this.paging.pageSize();

        this.facade.load(
          { search: this.paging.search(), limit: pageSize, offset: (this.paging.page() - 1) * pageSize },
          true,
        );
      }
    });
  }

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
    this.files
      .downloadFinal(item.id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (blob) => saveFile(blob, `${item.number}-signed.pdf`),
        error: () =>
          this.notify.error(
            $localize`:@@documents-own-downloadFailed:The signed document could not be downloaded. Please try again.`,
          ),
      });
  }
}
