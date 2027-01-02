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
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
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
import { CLIPBOARD, NOTIFY } from '@forepath/shared/frontend/util-contributor-ui';

import { DNS_RECORD_TTLS } from '../../constants/dns-manager.constants';
import { DNS_DELETE_LABEL, DNS_EDIT_LABEL } from '../../labels/dns-manager.labels';
import { DnsManagerFacade } from '../../state/dns-manager/dns-manager.facade';
import type { DnsRecord } from '../../types/dns-manager.types';
import type { DnsRecordForm, DnsRecordTarget } from '../../types/dns-records.types';
import type { DnsChange } from '../../types/dns-requests.types';
import { dnsRecordTypesFor, emptyDnsRecordForm, toDnsRecordInput } from '../../utils/dns-records.utils';

/**
 * Records of one domain with add / edit / delete: used by the DNS tab of a service (records of a grant) and by the
 * domain page (records of an own domain or a subdomain). A new `target` loads its records.
 */
@Component({
  selector: 'decabill-dns-records-table',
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
  private readonly facade = inject(DnsManagerFacade);
  private readonly notify = inject(NOTIFY);
  private readonly clipboard = inject(CLIPBOARD);

  readonly target = input.required<DnsRecordTarget>();
  readonly writable = input(false);
  /** Subdomains cannot be delegated (no NS records). */
  readonly subdomain = input(false);
  readonly providerTypes = input<readonly string[]>([]);
  readonly proxied = input(false);

  readonly recordsLabel = $localize`:@@dns-manager-records:DNS records`;
  readonly addRecordLabel = $localize`:@@dns-manager-addRecord:Add record`;
  readonly editRecordLabel = $localize`:@@dns-manager-editRecord:Edit record`;
  readonly deleteRecordTitle = $localize`:@@dns-manager-deleteRecord:Delete record`;
  readonly autoTtlLabel = $localize`:@@dns-manager-ttlAuto:Auto`;
  readonly copyNameLabel = $localize`:@@dns-manager-copyRecordName:Copy name`;
  readonly copyContentLabel = $localize`:@@dns-manager-copyRecordContent:Copy content`;
  readonly ttlOptions = DNS_RECORD_TTLS;

  private readonly loaded = toSignal(this.facade.value$('records'), { initialValue: null });
  readonly records = computed<DnsRecord[]>(() => this.loaded() ?? []);
  readonly loading = toSignal(this.facade.loading$('records'), { initialValue: false });
  readonly error = toSignal(this.facade.error$('records'), { initialValue: null });
  readonly mutating = toSignal(this.facade.busy$('records'), { initialValue: false });
  /** Failure of the last change, shown inline in the open dialog. */
  readonly mutationError = signal<string | null>(null);
  searchQuery = '';

  readonly recordTypes = computed(() => dnsRecordTypesFor(this.subdomain(), this.providerTypes()));

  readonly columns: FpcTableColumn<DnsRecord>[] = [
    { id: 'name', label: $localize`:@@dns-manager-colName:Name`, value: (r) => r.relativeName, required: true },
    { id: 'type', label: $localize`:@@dns-manager-colType:Type`, value: (r) => r.type, mono: true },
    {
      id: 'content',
      label: $localize`:@@dns-manager-colContent:Content`,
      value: (r) => this.contentText(r),
      mono: true,
    },
    {
      id: 'ttl',
      label: $localize`:@@dns-manager-colTtl:TTL`,
      value: (r) => (r.ttl === 1 ? this.autoTtlLabel : String(r.ttl)),
      priority: 1,
    },
  ];

  readonly recordOpen = signal(false);
  readonly editingRecord = signal<DnsRecord | null>(null);
  recordForm: DnsRecordForm = emptyDnsRecordForm();
  readonly deleteRecordOpen = signal(false);
  readonly deletingRecord = signal<DnsRecord | null>(null);

  constructor() {
    inject(DestroyRef).onDestroy(() => this.facade.closeView('records'));
    effect(() => {
      const target = this.target();

      untracked(() => this.facade.load({ kind: 'records', target }, { reset: true }));
    });

    for (const kind of ['createRecord', 'updateRecord'] as const) {
      this.facade
        .changed$(kind)
        .pipe(takeUntilDestroyed())
        .subscribe(() => {
          this.recordOpen.set(false);
          this.notify.success($localize`:@@dns-manager-recordSaved:Record saved.`);
          this.load();
        });
    }

    this.facade
      .changed$('deleteRecord')
      .pipe(takeUntilDestroyed())
      .subscribe(() => {
        this.deleteRecordOpen.set(false);
        this.notify.success($localize`:@@dns-manager-recordDeleted:Record deleted.`);
        this.load();
      });
    this.facade
      .refused$('records')
      .pipe(takeUntilDestroyed())
      .subscribe(({ message }) => this.mutationError.set(message));
  }

  /** Copy actions for every record (also read-only); edit / delete where the domain is writable. */
  readonly rowMenu = (record: DnsRecord): FpcMenuItem[] => [
    { id: 'copy-name', label: this.copyNameLabel, icon: 'clipboard' },
    { id: 'copy-content', label: this.copyContentLabel, icon: 'clipboard' },
    ...(this.writable() && !record.protected && !record.owner
      ? [
          { id: 'edit', label: DNS_EDIT_LABEL, icon: 'pencil', dividerBefore: true },
          { id: 'delete', label: DNS_DELETE_LABEL, icon: 'trash', danger: true, dividerBefore: true },
        ]
      : []),
  ];

  load(): void {
    this.facade.load({ kind: 'records', target: this.target() });
  }

  contentText(record: DnsRecord): string {
    return record.priority !== null && (record.type === 'MX' || record.type === 'SRV')
      ? `${record.priority} ${record.content}`
      : record.content;
  }

  ownedTitle(owner: { label: string }): string {
    return $localize`:@@dns-manager-ownedTitle:Managed by ${owner.label}:module:`;
  }

  openAddRecord(): void {
    this.editingRecord.set(null);
    this.recordForm = { ...emptyDnsRecordForm(), type: this.recordTypes()[0] ?? 'A' };
    this.mutationError.set(null);
    this.recordOpen.set(true);
  }

  onRecordAction(record: DnsRecord, action: string): void {
    if (action === 'copy-name' || action === 'copy-content') {
      void this.clipboard.copy(action === 'copy-name' ? record.name : record.content);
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
      this.recordOpen.set(true);
    } else if (action === 'delete') {
      this.deletingRecord.set(record);
      this.mutationError.set(null);
      this.deleteRecordOpen.set(true);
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

    this.change(
      editing
        ? { kind: 'updateRecord', target: this.target(), recordId: editing.id, input }
        : { kind: 'createRecord', target: this.target(), input },
    );
  }

  confirmDeleteRecord(): void {
    const record = this.deletingRecord();

    if (record) this.change({ kind: 'deleteRecord', target: this.target(), recordId: record.id });
  }

  private change(change: DnsChange): void {
    if (this.mutating()) return;

    this.mutationError.set(null);
    this.facade.change(change);
  }
}
