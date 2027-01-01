import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  OnInit,
  computed,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import type { CustomerDnsAccount } from '@forepath/decabill/frontend/data-access-billing-console';
import { formatBillingDate } from '@forepath/decabill/frontend/ui-billing-format';
import { DB_DL_OPEN, dbCopyIdItem } from '@forepath/decabill/frontend/ui-texts';
import { NotifyService } from '@forepath/shared/frontend/data-access-notification-center';
import {
  FpcAlertComponent,
  FpcBadgeComponent,
  FpcButtonComponent,
  FpcConfirmDialogComponent,
  fpcCopyText,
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

import { DnsDomainsService } from '../dns-domains.service';
import type { DnsDomain, DnsDomainList } from '../dns-domains.types';
import {
  dnsDomainHostingLabel,
  dnsDomainRemoveLabel,
  dnsDomainRemoveMessage,
  dnsDomainStatusLabel,
  dnsDomainStatusTone,
  dnsDomainTypeLabel,
  dnsSubdomainOfLabel,
  notifyDnsDomainVerified,
} from '../dns-domains.util';
import { dnsErrorLink, dnsErrorMessage } from '../dns-manager.errors';
import {
  DnsOwnDomainFormComponent,
  type DnsOwnDomainValue,
} from '../dns-own-domain-form/dns-own-domain-form.component';

export type DnsDomainTypeFilter = '' | DnsDomain['type'];
export type DnsDomainsAccount = Pick<CustomerDnsAccount, 'id' | 'status' | 'isActive'>;

/**
 * Domains of the signed-in customer with their actions (add, check, copy, remove): all of them (Domains page) or, with
 * `account`, those in one own DNS account (its detail page), where new ones are added to that account.
 */
@Component({
  selector: 'framework-dns-domains-list',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FormsModule,
    RouterLink,
    DnsOwnDomainFormComponent,
    FpcAlertComponent,
    FpcBadgeComponent,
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
  ],
  templateUrl: './dns-domains-list.component.html',
  host: { class: 'd-flex flex-column flex-grow-1 min-h-0' },
})
export class DnsDomainsListComponent implements OnInit {
  private readonly service = inject(DnsDomainsService);
  private readonly router = inject(Router);
  private readonly notify = inject(NotifyService);
  private readonly destroyRef = inject(DestroyRef);

  /** Limits the list to one own DNS account of the customer. */
  readonly account = input<DnsDomainsAccount | null>(null);
  /** A domain was removed. */
  readonly changed = output<void>();

  readonly listLabel = $localize`:@@featureDnsManager-domainsTitle:Domains`;
  readonly searchPlaceholder = $localize`:@@featureDnsManager-domainsSearch:Search domain or service`;
  readonly addLabel = $localize`:@@featureDnsManager-addDomain:Add domain`;
  readonly verifyLabel = $localize`:@@featureDnsManager-verifyDomain:Check delegation`;
  readonly copyLabel = $localize`:@@featureDnsManager-copyDomain:Copy domain`;
  readonly noServiceLabel = $localize`:@@featureDnsManager-noService:Not assigned`;
  readonly typeLabel = dnsDomainTypeLabel;
  readonly statusLabel = dnsDomainStatusLabel;
  readonly statusTone = dnsDomainStatusTone;
  readonly hostingLabel = dnsDomainHostingLabel;
  readonly subdomainOf = dnsSubdomainOfLabel;

  readonly list = signal<DnsDomainList | null>(null);
  readonly loading = signal(false);
  readonly error = signal<string | null>(null);
  readonly busy = signal(false);
  searchQuery = '';
  readonly filtersOpen = signal(false);
  readonly typeFilter = signal<DnsDomainTypeFilter>('');

  readonly domains = computed(() => {
    const type = this.typeFilter();
    const account = this.account();

    return (this.list()?.domains ?? []).filter(
      (domain) => (!type || domain.type === type) && (!account || domain.dnsAccount?.id === account.id),
    );
  });
  private readonly limits = computed(() => this.list()?.limits);
  readonly operatorFull = computed(() => {
    const limits = this.limits();

    return !!limits?.canAdd && limits.domainCount >= limits.maxDomains;
  });
  readonly operatorAllowed = computed(() => this.limits()?.canAdd === true && !this.operatorFull());
  readonly accountsAllowed = computed(() => {
    const accounts = this.limits()?.accounts;

    return !!accounts?.canAdd && accounts.domainCount < accounts.maxDomains;
  });
  readonly canAdd = computed(() => {
    const account = this.account();

    return account
      ? this.accountsAllowed() && account.isActive && account.status === 'valid'
      : this.operatorAllowed() || this.accountsAllowed();
  });

  /** Type and place are the same for all domains of one account. */
  readonly columns = computed(() =>
    this.account() ? this.allColumns.filter(({ id }) => id !== 'type' && id !== 'hosting') : this.allColumns,
  );
  private readonly allColumns: FpcTableColumn<DnsDomain>[] = [
    {
      id: 'name',
      label: $localize`:@@featureDnsManager-colDomain:Domain`,
      value: (row) => row.name,
      required: true,
    },
    {
      id: 'type',
      label: $localize`:@@featureDnsManager-colKind:Type`,
      value: (row) => dnsDomainTypeLabel(row.type),
    },
    {
      id: 'status',
      label: $localize`:@@featureDnsManager-colStatus:Status`,
      value: (row) => dnsDomainStatusLabel(row.status),
    },
    {
      id: 'services',
      label: $localize`:@@featureDnsManager-colServices:Services`,
      value: (row) => row.services.map((service) => service.name).join(', ') || this.noServiceLabel,
      priority: 1,
    },
    {
      id: 'hosting',
      label: $localize`:@@featureDnsManager-colHosting:Managed at`,
      value: (row) => dnsDomainHostingLabel(row),
      priority: 2,
    },
    {
      id: 'created',
      label: $localize`:@@featureDnsManager-colAdded:Added`,
      value: (row) => formatBillingDate(row.createdAt),
      priority: 3,
    },
  ];

  readonly rowMenu = (row: DnsDomain): FpcMenuItem[] => [
    { id: 'open', label: DB_DL_OPEN, icon: 'box-arrow-up-right' },
    ...(row.type === 'own' ? [{ id: 'verify', label: this.verifyLabel, icon: 'arrow-repeat' }] : []),
    { id: 'copy', label: this.copyLabel, icon: 'clipboard' },
    dbCopyIdItem(),
    ...(row.deletable
      ? [{ id: 'delete', label: dnsDomainRemoveLabel(row), icon: 'trash', danger: true, dividerBefore: true }]
      : []),
  ];

  readonly addOpen = signal(false);
  readonly addValue = signal<DnsOwnDomainValue | null>(null);
  readonly addError = signal<string | null>(null);
  readonly addErrorLink = signal<string[] | null>(null);

  readonly deleteOpen = signal(false);
  readonly deleting = signal<DnsDomain | null>(null);
  readonly deleteTitle = computed(() => {
    const domain = this.deleting();

    return domain ? dnsDomainRemoveLabel(domain) : '';
  });
  readonly deleteMessage = computed(() => {
    const domain = this.deleting();

    return domain ? dnsDomainRemoveMessage(domain) : '';
  });

  ngOnInit(): void {
    this.reload();
  }

  reload(): void {
    this.loading.set(true);
    this.error.set(null);
    this.service
      .list()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (list) => {
          this.list.set(list);
          this.loading.set(false);
        },
        error: (error: unknown) => {
          this.loading.set(false);
          this.error.set(dnsErrorMessage(error));
        },
      });
  }

  open(row: Pick<DnsDomain, 'id'>): void {
    void this.router.navigate(['/addons', 'domains', row.id]);
  }

  onRowAction(row: DnsDomain, action: string): void {
    switch (action) {
      case 'open':
        this.open(row);
        break;
      case 'verify':
        this.verify(row);
        break;
      case 'copy':
        fpcCopyText(row.name);
        break;
      case 'copy-id':
        fpcCopyText(row.id);
        break;
      case 'delete':
        this.deleting.set(row);
        this.deleteOpen.set(true);
        break;
    }
  }

  openAdd(): void {
    this.addValue.set(null);
    this.setAddError(null);
    this.addOpen.set(true);
  }

  submitAdd(): void {
    const value = this.addValue();

    if (value?.kind !== 'new' || this.busy()) return;

    this.busy.set(true);
    this.setAddError(null);
    this.service
      .create(value.name, value.dnsAccountId)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (domain) => {
          this.busy.set(false);
          this.addOpen.set(false);
          this.notify.success(
            domain.status === 'active'
              ? $localize`:@@featureDnsManager-domainConnected:Domain added.`
              : $localize`:@@featureDnsManager-domainAdded:Domain added. Delegate it to the nameservers shown to activate it.`,
          );
          this.open(domain);
        },
        error: (error: unknown) => {
          this.busy.set(false);
          this.setAddError(error);
        },
      });
  }

  confirmDelete(): void {
    const domain = this.deleting();

    if (!domain || this.busy()) return;

    this.busy.set(true);
    this.service
      .delete(domain.id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.busy.set(false);
          this.deleteOpen.set(false);
          this.notify.success($localize`:@@featureDnsManager-domainRemoved:Domain removed.`);
          this.reload();
          this.changed.emit();
        },
        error: (error: unknown) => {
          this.busy.set(false);
          this.notify.error(dnsErrorMessage(error));
        },
      });
  }

  private verify(row: DnsDomain): void {
    if (this.busy()) return;

    this.busy.set(true);
    this.service
      .verify(row.id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (domain) => {
          this.busy.set(false);
          notifyDnsDomainVerified(this.notify, domain);
          this.reload();
        },
        error: (error: unknown) => {
          this.busy.set(false);
          this.notify.error(dnsErrorMessage(error));
        },
      });
  }

  private setAddError(error: unknown): void {
    this.addError.set(error ? dnsErrorMessage(error) : null);
    this.addErrorLink.set(error ? dnsErrorLink(error) : null);
  }
}
