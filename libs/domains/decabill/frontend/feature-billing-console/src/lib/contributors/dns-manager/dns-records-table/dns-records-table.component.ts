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
import { NotifyService } from '@forepath/shared/frontend/data-access-notification-center';
import {
  FpcAlertComponent,
  FpcBadgeComponent,
  FpcButtonComponent,
  FpcDataTableComponent,
  FpcEmptyStateComponent,
  FpcFormCheckComponent,
  FpcFormControlComponent,
  FpcFormFieldComponent,
  FpcItemCardComponent,
  FpcModalComponent,
  FpcModalFooterDirective,
  FpcTableCellDirective,
  type FpcMenuItem,
  type FpcTableColumn,
} from '@forepath/shared/frontend/ui-components';
import type { Observable, Subscription } from 'rxjs';

import { hideBillingModal, showBillingModal } from '../../../billing-modal';
import { DB_DL_DELETE, DB_DL_EDIT } from '../../../shared/data-list';
import { dnsErrorMessage } from '../dns-manager.errors';
import type { DnsRecord } from '../dns-manager.types';

import {
  dnsRecordTypesFor,
  emptyDnsRecordForm,
  toDnsRecordInput,
  type DnsRecordForm,
  type DnsRecordSource,
} from './dns-records.util';

/**
 * Records of one domain with add / edit / delete: used by the DNS tab of a service (records of a grant) and by the
 * domain page (records of an own domain or a subdomain). A new `source` loads its records.
 */
@Component({
  selector: 'framework-dns-records-table',
  standalone: true,
  imports: [
    FormsModule,
    FpcAlertComponent,
    FpcBadgeComponent,
    FpcButtonComponent,
    FpcDataTableComponent,
    FpcEmptyStateComponent,
    FpcFormCheckComponent,
    FpcFormControlComponent,
    FpcFormFieldComponent,
    FpcItemCardComponent,
    FpcModalComponent,
    FpcModalFooterDirective,
    FpcTableCellDirective,
  ],
  templateUrl: './dns-records-table.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'd-flex flex-column flex-grow-1 min-h-0' },
})
export class DnsRecordsTableComponent {
  readonly source = input.required<DnsRecordSource>();
  readonly writable = input(false);
  /** Subdomains cannot be delegated (no NS records). */
  readonly subdomain = input(false);
  readonly providerTypes = input<readonly string[]>([]);
  readonly proxied = input(false);

  private readonly destroyRef = inject(DestroyRef);
  private readonly notify = inject(NotifyService);

  readonly recordsLabel = $localize`:@@featureDnsManager-records:DNS records`;
  readonly addRecordLabel = $localize`:@@featureDnsManager-addRecord:Add record`;
  readonly editRecordLabel = $localize`:@@featureDnsManager-editRecord:Edit record`;
  readonly deleteRecordTitle = $localize`:@@featureDnsManager-deleteRecord:Delete record`;
  readonly autoTtlLabel = $localize`:@@featureDnsManager-ttlAuto:Auto`;
  readonly copyNameLabel = $localize`:@@featureDnsManager-copyRecordName:Copy name`;
  readonly copyContentLabel = $localize`:@@featureDnsManager-copyRecordContent:Copy content`;
  readonly ttlOptions = [1, 60, 300, 600, 1800, 3600, 14400, 43200, 86400];

  readonly records = signal<DnsRecord[]>([]);
  readonly loading = signal(false);
  readonly error = signal<string | null>(null);
  readonly mutating = signal(false);
  /** Failure of the last change, shown inline in the open dialog. */
  readonly mutationError = signal<string | null>(null);
  searchQuery = '';
  private request?: Subscription;

  readonly recordTypes = computed(() => dnsRecordTypesFor(this.subdomain(), this.providerTypes()));

  readonly columns: FpcTableColumn<DnsRecord>[] = [
    { id: 'name', label: $localize`:@@featureDnsManager-colName:Name`, value: (r) => r.relativeName, required: true },
    { id: 'type', label: $localize`:@@featureDnsManager-colType:Type`, value: (r) => r.type, mono: true },
    {
      id: 'content',
      label: $localize`:@@featureDnsManager-colContent:Content`,
      value: (r) => this.contentText(r),
      mono: true,
    },
    {
      id: 'ttl',
      label: $localize`:@@featureDnsManager-colTtl:TTL`,
      value: (r) => (r.ttl === 1 ? this.autoTtlLabel : String(r.ttl)),
      priority: 1,
    },
  ];

  /** Copy actions for every record (also read-only); edit / delete where the domain is writable. */
  readonly rowMenu = (record: DnsRecord): FpcMenuItem[] => [
    { id: 'copy-name', label: this.copyNameLabel, icon: 'clipboard' },
    { id: 'copy-content', label: this.copyContentLabel, icon: 'clipboard' },
    ...(this.writable() && !record.protected && !record.owner
      ? [
          { id: 'edit', label: DB_DL_EDIT, icon: 'pencil', dividerBefore: true },
          { id: 'delete', label: DB_DL_DELETE, icon: 'trash', danger: true, dividerBefore: true },
        ]
      : []),
  ];

  readonly recordOpen = signal(false);
  readonly editingRecord = signal<DnsRecord | null>(null);
  recordForm: DnsRecordForm = emptyDnsRecordForm();
  readonly deleteRecordOpen = signal(false);
  readonly deletingRecord = signal<DnsRecord | null>(null);

  constructor() {
    effect(() => {
      this.source();
      untracked(() => {
        this.records.set([]);
        this.load();
      });
    });
  }

  load(): void {
    this.request?.unsubscribe();
    this.loading.set(true);
    this.error.set(null);
    this.request = this.source()
      .list()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (records) => {
          this.records.set(records);
          this.loading.set(false);
        },
        error: (error: unknown) => {
          this.loading.set(false);
          this.error.set(dnsErrorMessage(error));
        },
      });
  }

  contentText(record: DnsRecord): string {
    return record.priority !== null && (record.type === 'MX' || record.type === 'SRV')
      ? `${record.priority} ${record.content}`
      : record.content;
  }

  ownedTitle(owner: { label: string }): string {
    return $localize`:@@featureDnsManager-ownedTitle:Managed by ${owner.label}:module:`;
  }

  openAddRecord(): void {
    this.editingRecord.set(null);
    this.recordForm = { ...emptyDnsRecordForm(), type: this.recordTypes()[0] ?? 'A' };
    this.mutationError.set(null);
    showBillingModal(this.recordOpen);
  }

  onRecordAction(record: DnsRecord, action: string): void {
    if (action === 'copy-name' || action === 'copy-content') {
      void this.copyRecordValue(action === 'copy-name' ? record.name : record.content);
    } else if (action === 'edit') {
      this.editingRecord.set(record);
      this.recordForm = {
        type: record.type,
        name: record.relativeName,
        content: record.content,
        ttl: record.ttl,
        priority: record.priority,
        proxied: record.proxied === true,
      };
      this.mutationError.set(null);
      showBillingModal(this.recordOpen);
    } else if (action === 'delete') {
      this.deletingRecord.set(record);
      this.mutationError.set(null);
      showBillingModal(this.deleteRecordOpen);
    }
  }

  needsPriority(): boolean {
    return this.recordForm.type === 'MX' || this.recordForm.type === 'SRV';
  }

  canProxy(): boolean {
    const type = this.recordForm.type;

    return this.proxied() && (type === 'A' || type === 'AAAA' || type === 'CNAME');
  }

  recordValid(): boolean {
    return (
      !!this.recordForm.type &&
      !!this.recordForm.content.trim() &&
      (!this.needsPriority() || this.recordForm.priority !== null)
    );
  }

  submitRecord(): void {
    if (!this.recordValid()) return;

    const input = toDnsRecordInput(this.recordForm);
    const editing = this.editingRecord();

    this.run(editing ? this.source().update(editing.id, input) : this.source().create(input), () => {
      hideBillingModal(this.recordOpen);
      this.notify.success($localize`:@@featureDnsManager-recordSaved:Record saved.`);
      this.load();
    });
  }

  confirmDeleteRecord(): void {
    const record = this.deletingRecord();

    if (!record) return;

    this.run(this.source().delete(record.id), () => {
      hideBillingModal(this.deleteRecordOpen);
      this.notify.success($localize`:@@featureDnsManager-recordDeleted:Record deleted.`);
      this.load();
    });
  }

  /** Copies a record's full name (FQDN) or content; a toast confirms what was copied. */
  private async copyRecordValue(value: string): Promise<void> {
    if (!value || !navigator.clipboard?.writeText) return;

    try {
      await navigator.clipboard.writeText(value);
      this.notify.success($localize`:@@featureDnsManager-copiedValue:Copied: ${value}:value:`);
    } catch {
      this.notify.error($localize`:@@featureDnsManager-copyFailed:Could not copy to the clipboard.`);
    }
  }

  private run(request: Observable<unknown>, done: () => void): void {
    if (this.mutating()) return;

    this.mutating.set(true);
    this.mutationError.set(null);
    request.pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: () => {
        this.mutating.set(false);
        done();
      },
      error: (error: unknown) => {
        this.mutating.set(false);
        this.mutationError.set(dnsErrorMessage(error));
      },
    });
  }
}
