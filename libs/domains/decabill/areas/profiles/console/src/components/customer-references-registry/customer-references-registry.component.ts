import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, input, output, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { type CustomerReferenceItem, type CustomerReferenceScope, PROFILES_LIVE_AREAS } from '@decabill/profiles-api';
import { formatBillingDate } from '@forepath/decabill/frontend/ui-billing-format';
import { DB_DL_DELETE } from '@forepath/decabill/frontend/ui-texts';
import { fpcServerPaging } from '@forepath/shared/frontend/ui-components';
import {
  FpcButtonComponent,
  FpcConfirmDialogComponent,
  FpcDataTableComponent,
  FpcEmptyStateComponent,
  type FpcMenuItem,
  type FpcTableColumn,
} from '@forepath/shared/frontend/ui-components';
import { liveReload } from '@forepath/shared/frontend/util-live';
import { readEntryConflict } from '@forepath/shared/frontend/util-versions';

import {
  customerReferenceKindLabel,
  customerReferenceRouteLabel,
  referencesErrorMessage,
} from '../../labels/customer-reference.labels';
import { CustomerReferencesFacade } from '../../state/customer-references/customer-references.facade';
import type { ServerQuery } from '../../types/server-query.types';

/**
 * The reference registry of a customer as a nested data table: purchase orders, contracts, projects and buyer
 * references used on their orders, with document count, invoice email route and usage. Search and server paging come
 * from the table; the plus asks the host to open the create dialog, a row asks for the details dialog (both dialogs
 * live outside the profile modal: see `decabill-customer-reference-dialogs`). Unused entries can be deleted here;
 * entries and documents of final orders / invoices are archived.
 */
@Component({
  selector: 'decabill-customer-references-registry',
  standalone: true,
  imports: [FpcButtonComponent, FpcConfirmDialogComponent, FpcDataTableComponent, FpcEmptyStateComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './customer-references-registry.component.html',
  host: {
    '[class.d-flex]': '!nested()',
    '[class.flex-column]': '!nested()',
    '[class.flex-grow-1]': '!nested()',
    '[class.min-h-0]': '!nested()',
  },
})
export class CustomerReferencesRegistryComponent {
  readonly scope = input.required<CustomerReferenceScope>();
  readonly readOnly = input(false);
  /** Control id prefix (unique per page). */
  readonly prefix = input('registry');
  /** Bump to reload the list (e.g. after a dialog changed an entry). */
  readonly reloadToken = input(0);
  /** Nested table of a dialog section (default); `false` fills a page tab as a full-height table. */
  readonly nested = input(true);
  /** The plus was clicked: open the create dialog. */
  readonly createRequested = output<void>();
  /** A row was activated: open its details dialog (documents, invoice recipient). */
  readonly detailsRequested = output<CustomerReferenceItem>();
  private readonly references = inject(CustomerReferencesFacade);
  private readonly destroyRef = inject(DestroyRef);
  readonly items = signal<CustomerReferenceItem[]>([]);
  readonly total = signal(0);
  readonly loading = signal(false);
  readonly error = signal<string | null>(null);
  readonly busy = signal(false);
  readonly pendingDelete = signal<CustomerReferenceItem | null>(null);
  readonly paging = fpcServerPaging((query) => this.load(query), {
    filters: () => [this.scope(), this.reloadToken()],
  });
  private query: ServerQuery = { page: 1, pageSize: 10 };
  readonly tableLabel = $localize`:@@featureCustomerReferences-tableLabel:References`;
  readonly searchPlaceholder = $localize`:@@featureCustomerReferences-searchPlaceholder:Search references`;
  readonly addLabel = $localize`:@@featureCustomerReferences-addAria:Add reference`;
  readonly deleteLabel = DB_DL_DELETE;
  readonly detailsLabel = $localize`:@@featureCustomerReferences-details:Details`;
  readonly deleteTitle = $localize`:@@featureCustomerReferences-deleteTitle:Delete reference?`;
  readonly deleteMessage = computed(() => {
    const target = this.pendingDelete();

    return target
      ? $localize`:@@featureCustomerReferences-deleteMessage:Delete ${target.value}:value: and its documents? Orders and invoices keep their copy of the reference.`
      : '';
  });
  readonly columns: FpcTableColumn<CustomerReferenceItem>[] = [
    {
      id: 'inUse',
      label: $localize`:@@featureCustomerReferences-colInUse:In use`,
      type: 'state',
      state: (item) =>
        item.inUse
          ? { label: $localize`:@@featureCustomerReferences-inUse:In use`, tone: 'success', icon: 'link-45deg' }
          : {
              label: $localize`:@@featureCustomerReferences-notInUse:Not used yet`,
              tone: 'neutral',
              icon: 'dash-circle',
            },
    },
    {
      id: 'kind',
      label: $localize`:@@featureCustomerReferences-kindLabel:Kind`,
      value: (item) => customerReferenceKindLabel(item.kind),
      priority: 2,
    },
    {
      id: 'value',
      label: $localize`:@@featureCustomerReferences-valueLabel:Reference`,
      value: (item) => item.value,
      required: true,
      priority: 1,
    },
    {
      id: 'label',
      label: $localize`:@@featureCustomerReferences-labelLabel:Label`,
      value: (item) => item.label ?? '',
      priority: 3,
    },
    {
      id: 'issuedOn',
      label: $localize`:@@featureCustomerReferences-issuedOnLabel:Dated`,
      value: (item) => (item.issuedOn ? formatBillingDate(item.issuedOn) : ''),
      priority: 3,
    },
    {
      id: 'validUntil',
      label: $localize`:@@featureCustomerReferences-validUntilLabel:Valid until`,
      value: (item) => (item.validUntil ? formatBillingDate(item.validUntil) : ''),
      priority: 3,
      hidden: true,
    },
    {
      id: 'recipient',
      label: $localize`:@@featureCustomerReferences-colRecipient:Invoice recipient`,
      value: (item) => customerReferenceRouteLabel(item),
      priority: 2,
    },
    {
      id: 'documents',
      label: $localize`:@@featureCustomerReferences-colDocuments:Documents`,
      value: (item) => item.documents.length,
      align: 'end',
      priority: 3,
    },
  ];

  constructor() {
    liveReload(PROFILES_LIVE_AREAS.references, () => this.load(this.query, true));
  }

  readonly referenceId = (item: CustomerReferenceItem): string => item.id;

  readonly rowMenu = (item: CustomerReferenceItem): readonly FpcMenuItem[] => [
    { id: 'details', label: this.detailsLabel, icon: 'card-text' },
    ...(!this.readOnly() && !item.inUse
      ? [{ id: 'delete', label: this.deleteLabel, icon: 'trash', danger: true, dividerBefore: true }]
      : []),
  ];

  onRowAction(item: CustomerReferenceItem, action: string): void {
    if (action === 'details') {
      this.detailsRequested.emit(item);
    } else if (action === 'delete') {
      this.pendingDelete.set(item);
    }
  }

  confirmDelete(): void {
    const target = this.pendingDelete();

    this.pendingDelete.set(null);

    if (!target || this.busy()) return;

    this.busy.set(true);
    this.error.set(null);
    this.references
      .delete(this.scope(), target.id, target.version)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.busy.set(false);
          this.paging.reload();
        },
        error: (error: unknown) => {
          this.busy.set(false);
          this.error.set(referencesErrorMessage(error));

          // The next attempt needs what is saved now
          if (readEntryConflict(error)) this.load(this.query, true);
        },
      });
  }

  /** `isQuiet` keeps the table and its message as they are until the answer is there. */
  private load(query: ServerQuery, isQuiet = false): void {
    this.query = query;

    if (!isQuiet) this.loading.set(true);

    this.references
      .list(this.scope(), { search: query.search, limit: query.pageSize, offset: (query.page - 1) * query.pageSize })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (page) => {
          this.items.set(page.items);
          this.total.set(page.total);
          this.loading.set(false);

          if (!isQuiet) this.error.set(null);
        },
        error: (error: unknown) => {
          this.error.set(referencesErrorMessage(error));
          this.loading.set(false);
        },
      });
  }
}
