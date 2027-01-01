import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
  untracked,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { formatBillingDate, formatBillingDateTime } from '@forepath/decabill/frontend/ui-billing-format';
import { NotifyService } from '@forepath/shared/frontend/data-access-notification-center';
import {
  FpcAlertComponent,
  FpcButtonComponent,
  FpcButtonGroupComponent,
  FpcConfirmDialogComponent,
  FpcDataTableComponent,
  FpcBadgeComponent,
  FpcEmptyStateComponent,
  FpcFormControlComponent,
  FpcFormFieldComponent,
  FpcFormSwitchComponent,
  FpcItemCardComponent,
  FpcKeyValueListComponent,
  FpcModalComponent,
  FpcModalFooterDirective,
  FpcPanelComponent,
  FpcPanelGridComponent,
  FpcTableCellDirective,
  type FpcKeyValueItem,
  type FpcTableColumn,
} from '@forepath/shared/frontend/ui-components';
import { forkJoin, of, type Observable, type Subscription } from 'rxjs';

import { contributorPageLink } from '../../contributor-ui.registry';
import { DomainAuthCodeModalComponent } from '../domain-auth-code-modal/domain-auth-code-modal.component';
import { DOMAIN_CONTACTS_PAGE_ID, MAX_DOMAIN_NAMESERVERS, MIN_DOMAIN_NAMESERVERS } from '../domain-manager.constants';
import { domainErrorMessage } from '../domain-manager.errors';
import type { DomainContact, DomainDsRecord, DomainOperation, RegisteredDomain } from '../domain-manager.types';
import { RegisteredDomainsService } from '../registered-domains.service';
import {
  domainContactName,
  domainOperationLabel,
  domainOperationStatusLabel,
  domainOperationTone,
  domainProblemLabel,
  domainStatusLabel,
  domainSwitchLabel,
  isDomainInProgress,
  isNameserver,
  parseNameservers,
} from '../registered-domains.util';

const POLL_MS = 20_000;

type DomainConfirmation = 'renew' | 'zone' | 'dnssecOff';

const emptyDsRecord = () => ({ keyTag: '', algorithm: '13', digestType: '2', digest: '', publicKey: '' });

/**
 * One domain with everything that can be changed for it: nameservers, protection, contacts and the history of its
 * orders. Shown on the domain's page and in the "Domain" tab of its service.
 */
@Component({
  selector: 'framework-domain-detail',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FormsModule,
    RouterLink,
    DomainAuthCodeModalComponent,
    FpcAlertComponent,
    FpcBadgeComponent,
    FpcButtonComponent,
    FpcButtonGroupComponent,
    FpcConfirmDialogComponent,
    FpcDataTableComponent,
    FpcEmptyStateComponent,
    FpcFormControlComponent,
    FpcFormFieldComponent,
    FpcFormSwitchComponent,
    FpcItemCardComponent,
    FpcKeyValueListComponent,
    FpcModalComponent,
    FpcModalFooterDirective,
    FpcPanelComponent,
    FpcPanelGridComponent,
    FpcTableCellDirective,
  ],
  templateUrl: './domain-detail.component.html',
  host: { class: 'd-flex flex-column flex-grow-1 min-h-0 overflow-auto' },
})
export class DomainDetailComponent {
  private readonly service = inject(RegisteredDomainsService);
  private readonly notify = inject(NotifyService);
  private readonly destroyRef = inject(DestroyRef);

  /** One of both: the domain itself, or the subscription it belongs to. */
  readonly domainId = input<string | null>(null);
  readonly subscriptionId = input<string | null>(null);
  readonly adminMode = input(false);
  readonly loaded = output<RegisteredDomain>();

  readonly detailsTitle = $localize`:@@featureDomains-detailsTitle:Details`;
  readonly dnsTitle = $localize`:@@featureDomains-dnsTitle:DNS`;
  readonly protectionTitle = $localize`:@@featureDomains-protectionTitle:Protection`;
  readonly contactsTitle = $localize`:@@featureDomains-tabContacts:Contacts`;
  readonly historyTitle = $localize`:@@featureDomains-historyTitle:History`;
  readonly refreshLabel = $localize`:@@featureDomains-refresh:Read from the registrar again`;
  readonly actionsLabel = $localize`:@@featureDomains-actions:Actions of the domain`;
  readonly renewLabel = $localize`:@@featureDomains-renewNow:Renew now`;
  readonly nameserversLabel = $localize`:@@featureDomains-changeNameservers:Change nameservers`;
  readonly editContactsLabel = $localize`:@@featureDomains-changeContacts:Change contacts`;
  readonly authCodeLabel = $localize`:@@featureDomains-authCodeTitle:Transfer code`;
  readonly retryLabel = $localize`:@@featureDomains-retry:Try again`;
  readonly dnssecTitle = $localize`:@@featureDomains-dnssecTitle:Set up DNSSEC`;

  readonly domain = signal<RegisteredDomain | null>(null);
  readonly contacts = signal<DomainContact[]>([]);
  readonly operations = signal<DomainOperation[]>([]);
  readonly loading = signal(false);
  readonly busy = signal(false);
  readonly error = signal<string | null>(null);
  private request?: Subscription;

  readonly problem = computed(() => {
    const domain = this.domain();
    const label = domainProblemLabel(domain?.errorCode ?? null);

    return label && domain?.errorCode === 'nameservers_required' && domain.zone.nameservers.length > 0
      ? `${label} (${domain.zone.nameservers.join(', ')})`
      : label;
  });
  /** Contacts of the domain's customer (administrators read those of all customers). */
  readonly ownContacts = computed(() => this.contacts().filter((contact) => contact.userId === this.domain()?.userId));

  readonly detailItems = computed<FpcKeyValueItem[]>(() => {
    const domain = this.domain();

    if (!domain) return [];

    return [
      {
        key: 'name',
        label: $localize`:@@featureDomains-colDomain:Domain`,
        value: domain.displayName,
        // Special characters: the technical name, as DNS records and certificates use it.
        hint: domain.name !== domain.displayName ? domain.name : null,
      },
      { key: 'status', label: $localize`:@@featureDomains-colStatus:Status`, value: domainStatusLabel(domain.status) },
      {
        key: 'registrar',
        label: $localize`:@@featureDomains-colRegistrar:Registrar`,
        value: domain.registrar.name,
        hint: domain.ownAccount ? $localize`:@@featureDomains-inOwnAccount:In the customer's own account` : null,
      },
      {
        key: 'expires',
        label: $localize`:@@featureDomains-colExpires:Runs until`,
        value: formatBillingDate(domain.expiresAt, '-'),
      },
      {
        key: 'renews',
        label: $localize`:@@featureDomains-colRenews:Renewal`,
        value: domain.renewsAt
          ? formatBillingDate(domain.renewsAt)
          : domain.expiresAt
            ? $localize`:@@featureDomains-notRenewed:Not renewed`
            : '-',
      },
      // The tab of a service comes without it: the subscription already names the customer.
      ...(this.adminMode() && domain.ownerEmail
        ? [
            {
              key: 'customer',
              label: $localize`:@@featureDomains-colCustomer:Customer`,
              value: domain.ownerEmail,
            },
          ]
        : []),
      {
        key: 'synced',
        label: $localize`:@@featureDomains-lastSynced:Last checked`,
        value: domain.lastSyncedAt ? formatBillingDateTime(domain.lastSyncedAt) : '-',
      },
    ];
  });

  readonly dnsItems = computed<FpcKeyValueItem[]>(() => {
    const domain = this.domain();

    if (!domain) return [];

    return [
      {
        key: 'mode',
        label: $localize`:@@featureDomains-dnsManagedBy:Managed by`,
        value: this.usesOurDns(domain)
          ? $localize`:@@featureDomains-dnsOurs:The DNS zone here`
          : $localize`:@@featureDomains-dnsExternal:Other nameservers`,
      },
      {
        key: 'nameservers',
        label: $localize`:@@featureDomains-nameservers:Nameservers`,
        value: domain.nameservers.join(', ') || '-',
        mono: domain.nameservers.length > 0,
      },
    ];
  });

  readonly contactItems = computed<FpcKeyValueItem[]>(() => {
    const domain = this.domain();

    if (!domain) return [];

    const byId = new Map(this.contacts().map((contact) => [contact.id, contact]));
    const owner = domain.contacts.owner ? byId.get(domain.contacts.owner) : undefined;
    const text = (id: string | null): string => {
      const contact = id ? byId.get(id) : undefined;

      return contact
        ? domainContactName(contact)
        : owner
          ? $localize`:@@featureDomains-sameAsOwner:Same as owner`
          : '-';
    };

    return [
      {
        key: 'owner',
        label: $localize`:@@featureDomains-roleOwner:Owner`,
        value: owner ? domainContactName(owner) : '-',
      },
      {
        key: 'admin',
        label: $localize`:@@featureDomains-roleAdmin:Administrative`,
        value: text(domain.contacts.admin),
      },
      { key: 'tech', label: $localize`:@@featureDomains-roleTech:Technical`, value: text(domain.contacts.tech) },
      { key: 'billing', label: $localize`:@@featureDomains-roleBilling:Billing`, value: text(domain.contacts.billing) },
    ];
  });

  readonly operationColumns: FpcTableColumn<DomainOperation>[] = [
    {
      id: 'kind',
      label: $localize`:@@featureDomains-colOperation:Order`,
      value: (row) => domainOperationLabel(row.kind),
      required: true,
    },
    {
      id: 'status',
      label: $localize`:@@featureDomains-colStatus:Status`,
      value: (row) => domainOperationStatusLabel(row.status),
    },
    {
      id: 'reason',
      label: $localize`:@@featureDomains-colReason:Reason`,
      value: (row) => domainProblemLabel(row.errorCode) ?? '-',
      priority: 1,
    },
    {
      id: 'date',
      label: $localize`:@@featureDomains-colDate:Date`,
      value: (row) => formatBillingDateTime(row.updatedAt),
    },
  ];
  readonly operationTone = domainOperationTone;
  readonly operationStatus = domainOperationStatusLabel;
  readonly switchText = domainSwitchLabel;

  // Dialogs
  readonly authCodeOpen = signal(false);
  readonly nameserversOpen = signal(false);
  readonly nameserverText = signal('');
  readonly parsedNameservers = computed(() => parseNameservers(this.nameserverText()));
  readonly nameserversValid = computed(() => {
    const names = this.parsedNameservers();

    return (
      names.length >= MIN_DOMAIN_NAMESERVERS && names.length <= MAX_DOMAIN_NAMESERVERS && names.every(isNameserver)
    );
  });
  readonly contactsOpen = signal(false);
  readonly roles = signal({ owner: '', admin: '', tech: '', billing: '' });
  readonly roleFields = [
    { key: 'owner', label: $localize`:@@featureDomains-roleOwner:Owner` },
    { key: 'admin', label: $localize`:@@featureDomains-roleAdmin:Administrative` },
    { key: 'tech', label: $localize`:@@featureDomains-roleTech:Technical` },
    { key: 'billing', label: $localize`:@@featureDomains-roleBilling:Billing` },
  ] as const;
  readonly retryOpen = signal(false);
  readonly retryAuthCode = signal('');
  readonly retryOwner = signal('');
  readonly dnssecOpen = signal(false);
  readonly ds = signal(emptyDsRecord());
  readonly dsRecord = computed<DomainDsRecord | null>(() => {
    const { keyTag, algorithm, digestType, digest, publicKey } = this.ds();
    const compact = digest.replace(/\s/g, '');
    const key = publicKey.replace(/\s/g, '');
    const numbers = [keyTag, algorithm, digestType].map((value) => Number(value));

    if (!String(keyTag).trim() || numbers.some((value) => !Number.isInteger(value) || value < 0)) return null;

    if (!/^[0-9a-fA-F]{40,128}$/.test(compact) || (key && !/^[A-Za-z0-9+/]+={0,2}$/.test(key))) return null;

    return {
      keyTag: numbers[0],
      algorithm: numbers[1],
      digestType: numbers[2],
      digest: compact,
      ...(key ? { publicKey: key } : {}),
    };
  });
  readonly dialogError = signal<string | null>(null);

  readonly confirmOpen = signal(false);
  readonly confirmation = signal<DomainConfirmation>('renew');
  readonly confirmTexts = computed(() => {
    const name = this.domain()?.displayName ?? '';

    switch (this.confirmation()) {
      case 'zone':
        return {
          title: $localize`:@@featureDomains-useZone:Use the DNS zone here`,
          message: $localize`:@@featureDomains-useZoneMessage:Switch ${name}:domain: to our nameservers? From then on only the records of the DNS zone here count. Add the records you need (website, email) before you switch.`,
          confirm: $localize`:@@featureDomains-useZoneConfirm:Switch`,
        };
      case 'dnssecOff':
        return {
          title: $localize`:@@featureDomains-dnssecOff:Switch DNSSEC off`,
          message: $localize`:@@featureDomains-dnssecOffMessage:Remove the DNSSEC keys of ${name}:domain: at the registry? The domain keeps working, but answers can no longer be verified.`,
          confirm: $localize`:@@featureDomains-dnssecOffConfirm:Switch off`,
        };
      default:
        return {
          title: this.renewLabel,
          message: $localize`:@@featureDomains-renewMessage:Renew ${name}:domain: by one year now? The renewal cannot be undone. It is part of your next billing period and costs nothing extra.`,
          confirm: $localize`:@@featureDomains-renewConfirm:Renew`,
        };
    }
  });

  constructor() {
    effect(() => {
      const target = `${this.domainId() ?? ''}|${this.subscriptionId() ?? ''}|${this.adminMode()}`;

      if (target.startsWith('||')) return;

      untracked(() => {
        this.domain.set(null);
        this.reload();
      });
    });

    // Orders take from seconds to days: the page follows while it is open.
    const timer = setInterval(() => {
      const domain = this.domain();

      if (domain && isDomainInProgress(domain) && !this.busy() && !this.loading()) this.reload(true);
    }, POLL_MS);

    this.destroyRef.onDestroy(() => clearInterval(timer));
  }

  usesOurDns(domain: RegisteredDomain): boolean {
    return domain.nameserverMode === 'zone' && domain.zone.state !== 'kept';
  }

  /** The zone exists, the domain still uses other nameservers. */
  canUseZone(domain: RegisteredDomain): boolean {
    return domain.capabilities.nameservers && !this.usesOurDns(domain);
  }

  zoneLink(domain: RegisteredDomain): string[] | null {
    if (!domain.zone.id) return null;

    return this.adminMode()
      ? ['/administration', 'dns-zones', domain.zone.id]
      : [...contributorPageLink('customer', 'domains'), domain.zone.id];
  }

  serviceLink(domain: RegisteredDomain): string[] {
    return [
      ...(this.adminMode() ? ['/administration', 'subscriptions'] : ['/subscriptions']),
      domain.subscriptionId,
      'services',
      domain.subscriptionItemId,
    ];
  }

  readonly contactsLink = contributorPageLink('customer', DOMAIN_CONTACTS_PAGE_ID);

  reload(silent = false): void {
    const id = this.domainId();
    const subscriptionId = this.subscriptionId();
    const admin = this.adminMode();
    const domain$ = id
      ? this.service.get(id, admin)
      : subscriptionId
        ? this.service.ofSubscription(subscriptionId, admin)
        : null;

    if (!domain$) return;

    this.request?.unsubscribe();

    if (!silent) this.loading.set(true);

    this.request = domain$.pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (domain) => {
        this.loading.set(false);
        this.error.set(null);
        this.apply(domain);
      },
      error: (error: unknown) => {
        this.loading.set(false);

        if (!silent) this.error.set(domainErrorMessage(error));
      },
    });
  }

  refresh(): void {
    this.change(
      (id, admin) => this.service.run(id, 'refresh', admin),
      $localize`:@@featureDomains-refreshed:Domain checked.`,
    );
  }

  setSwitch(setting: 'lock' | 'privacy', enabled: boolean): void {
    this.change(
      (id, admin) => this.service.setSwitch(id, setting, enabled, admin),
      $localize`:@@featureDomains-changed:Domain changed.`,
    );
  }

  /** One switch for zones managed here; other nameservers need the keys of the zone there. */
  setDnssec(enabled: boolean): void {
    const domain = this.domain();

    if (!domain) return;

    if (!enabled) this.ask('dnssecOff');
    else if (this.usesOurDns(domain) && domain.zone.state === 'ready') this.saveDnssec();
    else {
      this.ds.set(emptyDsRecord());
      this.dialogError.set(null);
      this.dnssecOpen.set(true);
    }
  }

  saveDnssec(record: DomainDsRecord | null = null): void {
    this.change(
      (id, admin) => this.service.setDnssec(id, { enabled: true, ...(record ? { dsRecords: [record] } : {}) }, admin),
      $localize`:@@featureDomains-dnssecOn:DNSSEC is on.`,
      () => this.dnssecOpen.set(false),
    );
  }

  setDs(change: Partial<ReturnType<typeof emptyDsRecord>>): void {
    this.ds.update((value) => ({ ...value, ...change }));
  }

  ask(confirmation: DomainConfirmation): void {
    this.confirmation.set(confirmation);
    this.confirmOpen.set(true);
  }

  confirm(): void {
    const close = () => this.confirmOpen.set(false);
    const changed = $localize`:@@featureDomains-changed:Domain changed.`;

    switch (this.confirmation()) {
      case 'zone':
        return this.change((id, admin) => this.service.setNameservers(id, { mode: 'zone' }, admin), changed, close);
      case 'dnssecOff':
        return this.change((id, admin) => this.service.setDnssec(id, { enabled: false }, admin), changed, close);
      default:
        return this.change(
          (id, admin) => this.service.run(id, 'renew', admin),
          $localize`:@@featureDomains-renewed:Domain renewed.`,
          close,
        );
    }
  }

  openNameservers(): void {
    const domain = this.domain();

    this.nameserverText.set(domain && !this.usesOurDns(domain) ? domain.nameservers.join('\n') : '');
    this.dialogError.set(null);
    this.nameserversOpen.set(true);
  }

  saveNameservers(): void {
    if (!this.nameserversValid()) return;

    const nameservers = this.parsedNameservers();

    this.change(
      (id, admin) => this.service.setNameservers(id, { mode: 'external', nameservers }, admin),
      $localize`:@@featureDomains-changed:Domain changed.`,
      () => this.nameserversOpen.set(false),
    );
  }

  openContacts(): void {
    const contacts = this.domain()?.contacts;

    this.roles.set({
      owner: contacts?.owner ?? '',
      admin: contacts?.admin ?? '',
      tech: contacts?.tech ?? '',
      billing: contacts?.billing ?? '',
    });
    this.dialogError.set(null);
    this.contactsOpen.set(true);
  }

  setRole(role: 'owner' | 'admin' | 'tech' | 'billing', id: string): void {
    this.roles.update((roles) => ({ ...roles, [role]: id }));
  }

  saveContacts(): void {
    const roles = this.roles();

    if (!roles.owner) return;

    this.change(
      (id, admin) =>
        this.service.setContacts(
          id,
          {
            ownerContactId: roles.owner,
            adminContactId: roles.admin || null,
            techContactId: roles.tech || null,
            billingContactId: roles.billing || null,
          },
          admin,
        ),
      $localize`:@@featureDomains-changed:Domain changed.`,
      () => this.contactsOpen.set(false),
    );
  }

  openRetry(): void {
    this.retryAuthCode.set('');
    this.retryOwner.set(this.domain()?.contacts.owner ?? '');
    this.dialogError.set(null);
    this.retryOpen.set(true);
  }

  retryValid(): boolean {
    return this.domain()?.action !== 'transfer' || !!this.retryAuthCode().trim();
  }

  saveRetry(): void {
    if (!this.retryValid()) return;

    const authCode = this.retryAuthCode().trim();
    const ownerContactId = this.retryOwner();

    this.change(
      (id, admin) =>
        this.service.retry(
          id,
          { ...(authCode ? { authCode } : {}), ...(ownerContactId ? { ownerContactId } : {}) },
          admin,
        ),
      $localize`:@@featureDomains-retried:The order is sent again.`,
      () => this.retryOpen.set(false),
    );
  }

  resendVerification(): void {
    const domain = this.domain();

    if (!domain || this.busy()) return;

    this.busy.set(true);
    this.service
      .resendVerification(domain.id, this.adminMode())
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.busy.set(false);
          this.notify.success($localize`:@@featureDomains-verificationSent:The email was sent again.`);
        },
        error: (error: unknown) => {
          this.busy.set(false);
          this.notify.error(domainErrorMessage(error));
        },
      });
  }

  private change(
    run: (id: string, admin: boolean) => Observable<RegisteredDomain>,
    success: string,
    done: () => void = () => undefined,
  ): void {
    const domain = this.domain();

    if (!domain || this.busy()) return;

    this.busy.set(true);
    this.dialogError.set(null);
    run(domain.id, this.adminMode())
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (updated) => {
          this.busy.set(false);
          done();
          this.notify.success(success);
          this.apply(updated);
        },
        error: (error: unknown) => {
          const message = domainErrorMessage(error);

          this.busy.set(false);

          if (this.nameserversOpen() || this.contactsOpen() || this.retryOpen() || this.dnssecOpen()) {
            this.dialogError.set(message);
          } else {
            this.confirmOpen.set(false);
            this.notify.error(message);
            // Switches show what the server has, not what was tried.
            this.domain.set({ ...domain });
          }
        },
      });
  }

  private apply(domain: RegisteredDomain): void {
    this.domain.set(domain);
    this.loaded.emit(domain);
    forkJoin({
      operations: this.service.operations(domain.id, this.adminMode()),
      contacts: this.contacts().length ? of(this.contacts()) : this.service.contacts(this.adminMode()),
    })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: ({ operations, contacts }) => {
          this.operations.set(operations);
          this.contacts.set(contacts);
        },
        error: () => undefined,
      });
  }
}
