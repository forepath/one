import { CommonModule } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  Input,
  OnChanges,
  computed,
  inject,
  signal,
  type SimpleChanges,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import {
  AdminDnsZonesService,
  type DnsGrantAccess,
  type DnsZone,
} from '@forepath/decabill/frontend/data-access-billing-console';
import { NotifyService } from '@forepath/shared/frontend/data-access-notification-center';
import {
  FpcAlertComponent,
  FpcBadgeComponent,
  FpcButtonComponent,
  FpcButtonGroupComponent,
  FpcEmptyStateComponent,
  FpcFormControlComponent,
  FpcFormFieldComponent,
  FpcInputGroupComponent,
  FpcLaneHeaderComponent,
  FpcModalComponent,
  FpcModalFooterDirective,
  FpcItemCardComponent,
  FpcKeyValueListComponent,
} from '@forepath/shared/frontend/ui-components';
import type { Observable } from 'rxjs';

import { hideBillingModal, showBillingModal } from '../../../billing-modal';
import { DnsDomainsService } from '../dns-domains.service';
import { dnsGrantDetailItems, dnsNameserversMessage } from '../dns-domains.util';
import { dnsErrorLink, dnsErrorMessage } from '../dns-manager.errors';
import { DnsManagerService } from '../dns-manager.service';
import type { DnsGrant, DnsManagerOverview, DnsZoneOffer } from '../dns-manager.types';
import {
  DnsOwnDomainFormComponent,
  type DnsOwnDomainValue,
} from '../dns-own-domain-form/dns-own-domain-form.component';
import { DnsRecordsTableComponent } from '../dns-records-table/dns-records-table.component';
import type { DnsRecordSource } from '../dns-records-table/dns-records.util';

/** Kind of domain added from the DNS tab's "+" button. */
export type DnsAddKind = 'subdomain' | 'own' | 'grant';

/** Kinds the "+" button offers, in modal order: subdomains of offered zones (customers only; admins grant instead),
 * own domains, admin grants of any zone. Empty: no button. */
export function dnsAddKinds(options: {
  adminMode: boolean;
  canClaimSubdomain: boolean;
  canAddOwnDomain: boolean;
}): DnsAddKind[] {
  const kinds: DnsAddKind[] = [];

  if (options.canClaimSubdomain && !options.adminMode) kinds.push('subdomain');

  if (options.canAddOwnDomain) kinds.push('own');

  if (options.adminMode) kinds.push('grant');

  return kinds;
}

/**
 * DNS service tab: the service's zones (own domains and subdomains of shared zones) and their records. Customers change
 * records only in writable grants; admin mode is always writable and manages grants. Own domains belong to the customer
 * (Domains page): here they are assigned to the service or taken off it.
 */
@Component({
  selector: 'framework-dns-manager-tab',
  standalone: true,
  imports: [
    FpcItemCardComponent,
    CommonModule,
    DnsOwnDomainFormComponent,
    DnsRecordsTableComponent,
    RouterLink,
    FormsModule,
    FpcAlertComponent,
    FpcBadgeComponent,
    FpcButtonComponent,
    FpcButtonGroupComponent,
    FpcEmptyStateComponent,
    FpcFormControlComponent,
    FpcFormFieldComponent,
    FpcInputGroupComponent,
    FpcKeyValueListComponent,
    FpcLaneHeaderComponent,
    FpcModalComponent,
    FpcModalFooterDirective,
  ],
  templateUrl: './dns-manager-tab.component.html',
  styleUrl: './dns-manager-tab.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DnsManagerTabComponent implements OnChanges {
  @Input({ required: true }) subscriptionId!: string;
  @Input({ required: true }) itemId!: string;
  @Input() adminMode = false;

  private readonly service = inject(DnsManagerService);
  private readonly domains = inject(DnsDomainsService);
  private readonly zonesService = inject(AdminDnsZonesService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly notify = inject(NotifyService);

  readonly addDomainLabel = $localize`:@@featureDnsManager-addDomain:Add domain`;
  readonly copyDomainLabel = $localize`:@@featureDnsManager-copyDomain:Copy domain`;
  readonly copiedLabel = $localize`:@@featureDnsManager-copied:Copied`;
  /** Briefly true after the selected domain was copied (check mark instead of the clipboard icon). */
  readonly rootCopied = signal(false);
  private rootCopiedTimer: ReturnType<typeof setTimeout> | null = null;
  readonly domainActionsLabel = $localize`:@@featureDnsManager-domainActionsAria:Domain actions`;
  readonly addKindLabel = $localize`:@@featureDnsManager-addKind:Kind of domain`;
  readonly addKindLabels: Record<DnsAddKind, string> = {
    subdomain: $localize`:@@featureDnsManager-subdomain:Subdomain`,
    own: $localize`:@@featureDnsManager-ownDomainKind:Own domain`,
    grant: $localize`:@@featureDnsManager-grant:Grant zone`,
  };
  readonly removeGrantTitle = $localize`:@@featureDnsManager-removeGrant:Remove zone`;
  readonly readLabel = $localize`:@@featureDnsManager-read:Read-only`;
  readonly writeLabel = $localize`:@@featureDnsManager-write:Writable`;
  readonly zoneSelectLabel = $localize`:@@featureDnsManager-zoneSelect:Zone`;
  readonly subdomainKindLabel = $localize`:@@featureDnsManager-kindSubdomain:Subdomain`;
  readonly ownDomainKindLabel = $localize`:@@featureDnsManager-kindOwnDomain:Own domain`;

  readonly overview = signal<DnsManagerOverview | null>(null);
  readonly selectedGrantId = signal<string | null>(null);
  readonly loading = signal(false);
  readonly error = signal<string | null>(null);
  readonly mutating = signal(false);
  /** Failure of the last change, shown inline in the open dialog (actions without a dialog toast it). */
  readonly mutationError = signal<string | null>(null);
  /** Where a refused domain can be found instead (own domain, DNS tab). */
  readonly mutationLink = signal<string[] | null>(null);
  private selectAfterReload: ((grant: DnsGrant) => boolean) | null = null;

  readonly grants = computed(() => this.overview()?.grants ?? []);
  readonly selectedGrant = computed(
    () => this.grants().find((grant) => grant.id === this.selectedGrantId()) ?? this.grants()[0] ?? null,
  );
  readonly detailItems = computed(() => {
    const grant = this.selectedGrant();

    return grant ? dnsGrantDetailItems(grant, this.overview()?.limits.recordQuota ?? 0, this.adminMode) : [];
  });
  readonly writable = computed(() => this.selectedGrant()?.writable === true);
  /** Records of the selected grant (a new source reloads the table). */
  readonly recordSource = computed<DnsRecordSource>(() => {
    const [subscriptionId, itemId, grantId, admin] = [
      this.subscriptionId,
      this.itemId,
      this.selectedGrant()?.id ?? '',
      this.adminMode,
    ];

    return {
      list: () => this.service.listRecords(subscriptionId, itemId, grantId, admin),
      create: (input) => this.service.createRecord(subscriptionId, itemId, grantId, input, admin),
      update: (id, input) => this.service.updateRecord(subscriptionId, itemId, grantId, id, input, admin),
      delete: (id) => this.service.deleteRecord(subscriptionId, itemId, grantId, id, admin),
    };
  });
  readonly claimableOffers = computed(() => (this.overview()?.offers ?? []).filter((offer) => offer.canClaim));
  /** New domains at the operator's DNS: add-on option, unless the plan requires own DNS accounts. */
  readonly operatorDomainsAllowed = computed(
    () =>
      (this.adminMode || this.overview()?.limits.allowCustomerZones === true) &&
      this.overview()?.dnsAccountMode !== 'required',
  );
  /** Domains in own DNS accounts: the customer's choice (accounts and their zones are never shown to admins). */
  readonly accountDomainsAllowed = computed(
    () => !this.adminMode && (this.overview()?.dnsAccountMode ?? 'prohibited') !== 'prohibited',
  );
  readonly canAddOwnDomain = computed(
    () =>
      this.operatorDomainsAllowed() ||
      this.accountDomainsAllowed() ||
      (this.overview()?.availableDomains?.length ?? 0) > 0,
  );
  /** Kinds of domain the "+" button offers: subdomains of offered zones (customers), own domains, admin grants. */
  readonly addKinds = computed(() =>
    dnsAddKinds({
      adminMode: this.adminMode,
      canClaimSubdomain: this.claimableOffers().length > 0,
      canAddOwnDomain: this.canAddOwnDomain(),
    }),
  );
  // ---- Grants ----
  readonly addDomainOpen = signal(false);
  readonly addKind = signal<DnsAddKind>('subdomain');
  claimZoneId = '';
  claimLabelText = '';
  /** Set while the label in the field is a generated one held for this service (cleared once the user edits it). */
  readonly claimHeldUntil = signal<Date | null>(null);
  readonly generating = signal(false);
  readonly ownDomain = signal<DnsOwnDomainValue | null>(null);
  readonly removeGrantOpen = signal(false);
  readonly adminZones = signal<DnsZone[]>([]);
  adminGrantZoneId = '';
  adminGrantLabel = '';
  adminGrantAccess: DnsGrantAccess = 'write';

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['subscriptionId'] || changes['itemId'] || changes['adminMode']) {
      this.selectedGrantId.set(null);
      this.loadOverview();
    }
  }

  loadOverview(): void {
    this.loading.set(true);
    this.error.set(null);
    this.service
      .overview(this.subscriptionId, this.itemId, this.adminMode)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (overview) => {
          this.overview.set(overview);
          this.loading.set(false);

          const wanted = this.selectAfterReload && overview.grants.find(this.selectAfterReload);

          this.selectAfterReload = null;

          if (wanted) this.selectedGrantId.set(wanted.id);

          if (!overview.grants.some((grant) => grant.id === this.selectedGrantId())) {
            this.selectedGrantId.set(overview.grants[0]?.id ?? null);
          }
        },
        error: (error: unknown) => {
          this.loading.set(false);
          this.error.set(dnsErrorMessage(error));
        },
      });
  }

  selectGrant(grantId: string): void {
    this.selectedGrantId.set(grantId);
  }

  nameserversMessage(grant: DnsGrant): string {
    return dnsNameserversMessage(grant.zone.nameservers);
  }

  grantKindLabel(grant: DnsGrant): string {
    return grant.scope === 'subdomain' ? this.subdomainKindLabel : this.ownDomainKindLabel;
  }

  grantTitle(grant: DnsGrant): string {
    return grant.root;
  }

  offerModeLabel(offer: DnsZoneOffer): string {
    switch (offer.labelMode) {
      case 'generated':
        return $localize`:@@featureDnsManager-modeGenerated:A subdomain is generated`;
      case 'custom':
        return $localize`:@@featureDnsManager-modeCustom:Choose your subdomain`;
      default:
        return $localize`:@@featureDnsManager-modeEither:Choose a subdomain or generate one`;
    }
  }

  selectedOffer(): DnsZoneOffer | null {
    return this.claimableOffers().find((offer) => offer.zoneId === this.claimZoneId) ?? null;
  }

  // ---- Grants ----

  /** Copies the selected domain (zone or subdomain) to the clipboard. */
  async copySelectedRoot(): Promise<void> {
    const root = this.selectedGrant()?.root;

    if (!root || !navigator.clipboard?.writeText) return;

    try {
      await navigator.clipboard.writeText(root);
      this.rootCopied.set(true);

      if (this.rootCopiedTimer) clearTimeout(this.rootCopiedTimer);

      this.rootCopiedTimer = setTimeout(() => this.rootCopied.set(false), 2000);
    } catch {
      this.rootCopied.set(false);
    }
  }

  /** Opens the one "add domain" modal on the first kind this user may add. */
  openAddDomain(): void {
    const kinds = this.addKinds();

    if (kinds.length === 0) return;

    this.claimZoneId = this.claimableOffers()[0]?.zoneId ?? '';
    this.claimLabelText = '';
    this.claimHeldUntil.set(null);
    this.ownDomain.set(null);
    this.adminGrantZoneId = '';
    this.adminGrantLabel = '';
    this.adminGrantAccess = this.overview()?.limits.defaultAccess ?? 'write';
    this.adminZonesLoaded = false;
    this.clearMutationError();
    this.setAddKind(kinds[0]);
    showBillingModal(this.addDomainOpen);
  }

  setAddKind(kind: DnsAddKind): void {
    this.addKind.set(kind);
    this.clearMutationError();

    if (kind === 'grant' && !this.adminZonesLoaded) {
      this.loadAdminZones();
    }

    this.autoGenerateClaimLabel();
  }

  setClaimZone(zoneId: string): void {
    this.claimZoneId = zoneId;
    this.claimLabelText = '';
    this.claimHeldUntil.set(null);
    this.autoGenerateClaimLabel();
  }

  /**
   * Subdomain kind with an empty name: fill in a generated one right away (zones that only allow chosen names excepted).
   * Unused holds simply expire.
   */
  private autoGenerateClaimLabel(): void {
    if (
      this.addKind() === 'subdomain' &&
      !this.claimLabelText.trim() &&
      this.selectedOffer()?.labelMode !== 'custom' &&
      !this.generating()
    ) {
      this.generateClaimLabel(true);
    }
  }

  /** Fills in a free name and holds it for this service (nothing is created until "Add subdomain"). */
  generateClaimLabel(auto = false): void {
    if (!this.claimZoneId) return;

    this.generating.set(true);
    this.clearMutationError();
    this.service
      .suggestSubdomain(this.subscriptionId, this.itemId, this.claimZoneId)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (suggestion) => {
          this.generating.set(false);

          // Ignore stale answers (zone changed) and, for the automatic fill, names the user typed meanwhile.
          if (suggestion.zoneId !== this.claimZoneId || (auto && this.claimLabelText.trim())) return;

          this.claimLabelText = suggestion.label;
          this.claimHeldUntil.set(new Date(suggestion.expiresAt));
        },
        error: (error: unknown) => {
          this.generating.set(false);
          this.mutationError.set(dnsErrorMessage(error));
        },
      });
  }

  submitClaim(): void {
    const label = this.claimLabelText.trim();

    if (!this.claimZoneId || !label) return;

    this.run(
      this.service.claimSubdomain(this.subscriptionId, this.itemId, { zoneId: this.claimZoneId, label }),
      (grant) => {
        hideBillingModal(this.addDomainOpen);
        this.selectedGrantId.set((grant as DnsGrant).id);
        this.notify.success($localize`:@@featureDnsManager-claimed:Subdomain added.`);
        this.loadOverview();
      },
    );
  }

  /** Assigns a domain the customer already has, or adds a new one and assigns it. */
  submitOwnDomain(): void {
    const value = this.ownDomain();

    if (!value) return;

    const existing = value.kind === 'existing';
    const request$: Observable<unknown> = existing
      ? this.domains.assign(
          value.domainId,
          { subscriptionId: this.subscriptionId, itemId: this.itemId },
          this.adminMode,
        )
      : this.service.addCustomerZone(this.subscriptionId, this.itemId, value, this.adminMode);

    this.run(request$, (result) => {
      hideBillingModal(this.addDomainOpen);

      if (existing) {
        this.selectAfterReload = (grant) => grant.scope === 'zone' && grant.zone.id === value.domainId;
        this.notify.success($localize`:@@featureDnsManager-domainAssigned:Domain assigned to this service.`);
      } else {
        const grant = result as DnsGrant;

        this.selectedGrantId.set(grant.id);
        this.notify.success(
          grant.zone?.status === 'active'
            ? $localize`:@@featureDnsManager-domainConnected:Domain added.`
            : $localize`:@@featureDnsManager-domainAdded:Domain added. Delegate it to the nameservers shown to activate it.`,
        );
      }

      this.loadOverview();
    });
  }

  canRemoveGrant(grant: DnsGrant | null): boolean {
    return !!grant && (this.adminMode || grant.origin !== 'admin');
  }

  confirmRemoveGrant(): void {
    const grant = this.selectedGrant();

    if (!grant) return;

    this.run(this.service.removeGrant(this.subscriptionId, this.itemId, grant.id, this.adminMode), () => {
      hideBillingModal(this.removeGrantOpen);
      this.selectedGrantId.set(null);
      this.notify.success($localize`:@@featureDnsManager-grantRemoved:Zone removed from this service.`);
      this.loadOverview();
    });
  }

  openRemoveGrant(): void {
    this.clearMutationError();
    showBillingModal(this.removeGrantOpen);
  }

  toggleAccess(): void {
    const grant = this.selectedGrant();

    if (!grant || !this.adminMode) return;

    this.run(
      this.service.updateGrantAccess(
        this.subscriptionId,
        this.itemId,
        grant.id,
        grant.access === 'write' ? 'read' : 'write',
      ),
      () => this.loadOverview(),
    );
  }

  private adminZonesLoaded = false;

  private loadAdminZones(): void {
    this.adminZonesLoaded = true;
    this.zonesService
      .listZones()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (zones) => {
          this.adminZones.set(zones.filter((zone) => zone.kind === 'customer' || zone.allowCustomerSubdomains));
          this.adminGrantZoneId = this.adminZones()[0]?.id ?? '';
        },
        error: (error: unknown) => this.mutationError.set(dnsErrorMessage(error)),
      });
  }

  adminGrantZone(): DnsZone | null {
    return this.adminZones().find((zone) => zone.id === this.adminGrantZoneId) ?? null;
  }

  submitAdminGrant(): void {
    if (!this.adminGrantZoneId) return;

    this.run(
      this.service.createGrant(this.subscriptionId, this.itemId, {
        zoneId: this.adminGrantZoneId,
        label: this.adminGrantLabel.trim() || null,
        access: this.adminGrantAccess,
      }),
      (grant) => {
        hideBillingModal(this.addDomainOpen);
        this.selectedGrantId.set((grant as DnsGrant).id);
        this.loadOverview();
      },
    );
  }

  private clearMutationError(): void {
    this.mutationError.set(null);
    this.mutationLink.set(null);
  }

  private run<T>(request: Observable<T>, done: (result: T) => void): void {
    if (this.mutating()) return;

    this.mutating.set(true);
    this.clearMutationError();
    request.pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (result) => {
        this.mutating.set(false);
        done(result);
      },
      error: (error: unknown) => {
        this.mutating.set(false);

        if (this.addDomainOpen() || this.removeGrantOpen()) {
          this.mutationError.set(dnsErrorMessage(error));
          this.mutationLink.set(this.adminMode ? null : dnsErrorLink(error));
        } else {
          // Actions without a dialog (e.g. the access toggle).
          this.notify.error(dnsErrorMessage(error));
        }
      },
    });
  }
}
