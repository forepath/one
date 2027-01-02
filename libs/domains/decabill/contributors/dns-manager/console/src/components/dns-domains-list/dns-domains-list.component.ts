import { ChangeDetectionStrategy, Component, DestroyRef, OnInit, computed, inject, input, signal } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import type { DnsAccountSectionAccount } from '@forepath/decabill/frontend/util-contributor-host';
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
import { NOTIFY } from '@forepath/shared/frontend/util-contributor-ui';

import { DNS_DOMAINS_PAGE } from '../../constants/dns-manager.constants';
import { copyDnsIdItem, DNS_OPEN_LABEL, dnsDomainAddedLabel } from '../../labels/dns-manager.labels';
import { DnsManagerFacade } from '../../state/dns-manager/dns-manager.facade';
import type { DnsDomain, DnsDomainTypeFilter } from '../../types/dns-domains.types';
import type { DnsOwnDomainValue } from '../../types/dns-own-domains.types';
import type { DnsChangeFailure } from '../../types/dns-requests.types';
import { formatDnsDate } from '../../utils/dns-dates.utils';
import {
  dnsDomainHostingLabel,
  dnsDomainRemoveLabel,
  dnsDomainRemoveMessage,
  dnsDomainStatusLabel,
  dnsDomainStatusTone,
  dnsDomainTypeLabel,
  dnsSubdomainOfLabel,
  notifyDnsDomainVerified,
} from '../../utils/dns-domains.utils';
import { DnsOwnDomainFormComponent } from '../dns-own-domain-form/dns-own-domain-form.component';

/**
 * Domains of the signed-in customer with their actions (add, check, copy, remove): all of them (Domains page) or, with
 * `account`, those in one own DNS account (its detail page), where new ones are added to that account.
 */
@Component({
  selector: 'decabill-dns-domains-list',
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
  private readonly facade = inject(DnsManagerFacade);
  private readonly router = inject(Router);
  private readonly notify = inject(NOTIFY);

  /** Limits the list to one own DNS account of the customer. */
  readonly account = input<DnsAccountSectionAccount | null>(null);
  /** Called after a domain was removed. */
  readonly changed = input<(() => void) | null>(null);

  readonly listLabel = $localize`:@@dns-manager-domainsTitle:Domains`;
  readonly searchPlaceholder = $localize`:@@dns-manager-domainsSearch:Search domain or service`;
  readonly addLabel = $localize`:@@dns-manager-addDomain:Add domain`;
  readonly verifyLabel = $localize`:@@dns-manager-verifyDomain:Check delegation`;
  readonly copyLabel = $localize`:@@dns-manager-copyDomain:Copy domain`;
  readonly noServiceLabel = $localize`:@@dns-manager-noService:Not assigned`;
  readonly typeLabel = dnsDomainTypeLabel;
  readonly statusLabel = dnsDomainStatusLabel;
  readonly statusTone = dnsDomainStatusTone;
  readonly hostingLabel = dnsDomainHostingLabel;
  readonly subdomainOf = dnsSubdomainOfLabel;

  readonly list = toSignal(this.facade.value$('domains'), { initialValue: null });
  readonly loading = toSignal(this.facade.loading$('domains'), { initialValue: false });
  readonly error = toSignal(this.facade.error$('domains'), { initialValue: null });
  readonly busy = toSignal(this.facade.busy$('domains'), { initialValue: false });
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
      label: $localize`:@@dns-manager-colDomain:Domain`,
      value: (row) => row.name,
      required: true,
    },
    {
      id: 'type',
      label: $localize`:@@dns-manager-colKind:Type`,
      value: (row) => dnsDomainTypeLabel(row.type),
    },
    {
      id: 'status',
      label: $localize`:@@dns-manager-colStatus:Status`,
      value: (row) => dnsDomainStatusLabel(row.status),
    },
    {
      id: 'services',
      label: $localize`:@@dns-manager-colServices:Services`,
      value: (row) => row.services.map((service) => service.name).join(', ') || this.noServiceLabel,
      priority: 1,
    },
    {
      id: 'hosting',
      label: $localize`:@@dns-manager-colHosting:Managed at`,
      value: (row) => dnsDomainHostingLabel(row),
      priority: 2,
    },
    {
      id: 'created',
      label: $localize`:@@dns-manager-colAdded:Added`,
      value: (row) => formatDnsDate(row.createdAt),
      priority: 3,
    },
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

  constructor() {
    inject(DestroyRef).onDestroy(() => this.facade.closeView('domains'));
    this.facade
      .changed$('createDomain')
      .pipe(takeUntilDestroyed())
      .subscribe((domain) => {
        this.addOpen.set(false);
        this.notify.success(dnsDomainAddedLabel(domain.status === 'active'));
        this.open(domain);
      });
    this.facade
      .changed$('deleteDomain')
      .pipe(takeUntilDestroyed())
      .subscribe(() => {
        this.deleteOpen.set(false);
        this.notify.success($localize`:@@dns-manager-domainRemoved:Domain removed.`);
        this.reload();
        this.changed()?.();
      });
    this.facade
      .changed$('verifyDomain')
      .pipe(takeUntilDestroyed())
      .subscribe((domain) => {
        notifyDnsDomainVerified(this.notify, domain);
        this.reload();
      });
    this.facade
      .refused$('domains')
      .pipe(takeUntilDestroyed())
      .subscribe((failure) => {
        if (failure.kind === 'createDomain') this.setAddError(failure);
        else this.notify.error(failure.message);
      });
  }

  readonly rowMenu = (row: DnsDomain): FpcMenuItem[] => [
    { id: 'open', label: DNS_OPEN_LABEL, icon: 'box-arrow-up-right' },
    ...(row.type === 'own' ? [{ id: 'verify', label: this.verifyLabel, icon: 'arrow-repeat' }] : []),
    { id: 'copy', label: this.copyLabel, icon: 'clipboard' },
    copyDnsIdItem(),
    ...(row.deletable
      ? [{ id: 'delete', label: dnsDomainRemoveLabel(row), icon: 'trash', danger: true, dividerBefore: true }]
      : []),
  ];

  ngOnInit(): void {
    this.reload();
  }

  reload(): void {
    this.facade.load({ kind: 'domains' });
  }

  open(row: Pick<DnsDomain, 'id'>): void {
    void this.router.navigate([...DNS_DOMAINS_PAGE, row.id]);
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

    this.setAddError(null);
    this.facade.change({ kind: 'createDomain', name: value.name, dnsAccountId: value.dnsAccountId });
  }

  confirmDelete(): void {
    const domain = this.deleting();

    if (domain && !this.busy()) this.facade.change({ kind: 'deleteDomain', domainId: domain.id });
  }

  private verify(row: DnsDomain): void {
    if (!this.busy()) this.facade.change({ kind: 'verifyDomain', domainId: row.id, adminMode: false });
  }

  private setAddError(failure: DnsChangeFailure | null): void {
    this.addError.set(failure?.message ?? null);
    this.addErrorLink.set(failure?.link ?? null);
  }
}
