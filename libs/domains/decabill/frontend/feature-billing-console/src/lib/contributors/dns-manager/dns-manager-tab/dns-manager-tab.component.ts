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
import {
  AdminDnsZonesService,
  normalizeDnsError,
  type DnsGrantAccess,
  type DnsZone,
} from '@forepath/decabill/frontend/data-access-billing-console';
import { NotifyService } from '@forepath/shared/frontend/data-access-notification-center';
import {
  FpcAlertComponent,
  FpcBadgeComponent,
  FpcButtonComponent,
  FpcButtonGroupComponent,
  FpcDataTableComponent,
  FpcEmptyStateComponent,
  FpcFormCheckComponent,
  FpcFormControlComponent,
  FpcFormFieldComponent,
  FpcInputGroupComponent,
  FpcLaneHeaderComponent,
  FpcModalComponent,
  FpcModalFooterDirective,
  FpcTableCellDirective,
  type FpcMenuItem,
  type FpcTableColumn,
  FpcItemCardComponent,
} from '@forepath/shared/frontend/ui-components';
import type { Observable } from 'rxjs';

import { hideBillingModal, showBillingModal } from '../../../billing-modal';
import { DB_DL_DELETE, DB_DL_EDIT } from '../../../shared/data-list';
import { DnsManagerService } from '../dns-manager.service';
import type { DnsGrant, DnsManagerOverview, DnsRecord, DnsRecordInput, DnsZoneOffer } from '../dns-manager.types';

export interface DnsRecordForm {
  type: string;
  name: string;
  content: string;
  ttl: number;
  priority: number | null;
  proxied: boolean;
}

export function emptyDnsRecordForm(): DnsRecordForm {
  return { type: 'A', name: '', content: '', ttl: 1, priority: null, proxied: false };
}

/** Record request (priority only for MX / SRV, proxying only for A / AAAA / CNAME). */
export function toDnsRecordInput(form: DnsRecordForm): DnsRecordInput {
  const needsPriority = form.type === 'MX' || form.type === 'SRV';
  const proxiable = form.type === 'A' || form.type === 'AAAA' || form.type === 'CNAME';

  return {
    type: form.type,
    name: form.name.trim() || '@',
    content: form.content.trim(),
    ttl: Number(form.ttl) || 1,
    ...(needsPriority ? { priority: form.priority === null ? null : Number(form.priority) } : {}),
    ...(proxiable ? { proxied: form.proxied } : {}),
  };
}

/** Record types offered for a grant: provider types, without NS for subdomains. */
export function dnsRecordTypesForGrant(grant: DnsGrant | null, providerTypes: string[]): string[] {
  return providerTypes.filter((type) => !(grant?.scope === 'subdomain' && type === 'NS'));
}

/**
 * DNS Manager service tab: the service's zones (own domains and subdomains of shared zones) and their records.
 * Customers change records only in writable grants; admin mode is always writable and manages grants.
 */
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

@Component({
  selector: 'framework-dns-manager-tab',
  standalone: true,
  imports: [
    FpcItemCardComponent,
    CommonModule,
    FormsModule,
    FpcAlertComponent,
    FpcBadgeComponent,
    FpcButtonComponent,
    FpcButtonGroupComponent,
    FpcDataTableComponent,
    FpcEmptyStateComponent,
    FpcFormControlComponent,
    FpcFormFieldComponent,
    FpcInputGroupComponent,
    FpcLaneHeaderComponent,
    FpcModalComponent,
    FpcModalFooterDirective,
    FpcTableCellDirective,
    FpcFormCheckComponent,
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
  private readonly zonesService = inject(AdminDnsZonesService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly notify = inject(NotifyService);

  readonly recordsLabel = $localize`:@@featureDnsManager-records:DNS records`;
  readonly addRecordLabel = $localize`:@@featureDnsManager-addRecord:Add record`;
  readonly editRecordLabel = $localize`:@@featureDnsManager-editRecord:Edit record`;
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
  readonly deleteRecordTitle = $localize`:@@featureDnsManager-deleteRecord:Delete record`;
  readonly readLabel = $localize`:@@featureDnsManager-read:Read-only`;
  readonly writeLabel = $localize`:@@featureDnsManager-write:Writable`;
  readonly autoTtlLabel = $localize`:@@featureDnsManager-ttlAuto:Auto`;
  readonly zoneSelectLabel = $localize`:@@featureDnsManager-zoneSelect:Zone`;
  readonly subdomainKindLabel = $localize`:@@featureDnsManager-kindSubdomain:Subdomain`;
  readonly ownDomainKindLabel = $localize`:@@featureDnsManager-kindOwnDomain:Own domain`;
  readonly ttlOptions = [1, 60, 300, 600, 1800, 3600, 14400, 43200, 86400];

  readonly overview = signal<DnsManagerOverview | null>(null);
  readonly selectedGrantId = signal<string | null>(null);
  readonly records = signal<DnsRecord[]>([]);
  readonly loading = signal(false);
  readonly recordsLoading = signal(false);
  readonly error = signal<string | null>(null);
  readonly recordsError = signal<string | null>(null);
  readonly mutating = signal(false);
  /** Failure of the last change, shown inline in the open dialog (actions without a dialog toast it). */
  readonly mutationError = signal<string | null>(null);
  searchQuery = '';

  readonly grants = computed(() => this.overview()?.grants ?? []);
  readonly selectedGrant = computed(
    () => this.grants().find((grant) => grant.id === this.selectedGrantId()) ?? this.grants()[0] ?? null,
  );
  readonly writable = computed(() => this.selectedGrant()?.writable === true);
  readonly claimableOffers = computed(() => (this.overview()?.offers ?? []).filter((offer) => offer.canClaim));
  readonly canAddOwnDomain = computed(() => this.adminMode || this.overview()?.limits.allowCustomerZones === true);
  /** Kinds of domain the "+" button offers: subdomains of offered zones (customers), own domains, admin grants. */
  readonly addKinds = computed(() =>
    dnsAddKinds({
      adminMode: this.adminMode,
      canClaimSubdomain: this.claimableOffers().length > 0,
      canAddOwnDomain: this.canAddOwnDomain(),
    }),
  );
  readonly recordTypes = computed(() =>
    dnsRecordTypesForGrant(this.selectedGrant(), this.overview()?.capabilities.recordTypes ?? []),
  );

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

  readonly copyNameLabel = $localize`:@@featureDnsManager-copyRecordName:Copy name`;

  ownedTitle(owner: { label: string }): string {
    return $localize`:@@featureDnsManager-ownedTitle:Managed by ${owner.label}:module:`;
  }
  readonly copyContentLabel = $localize`:@@featureDnsManager-copyRecordContent:Copy content`;

  /** Copy actions for every record (also read-only); edit / delete where the grant is writable. */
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

  // ---- Record modal ----
  readonly recordOpen = signal(false);
  readonly editingRecord = signal<DnsRecord | null>(null);
  recordForm: DnsRecordForm = emptyDnsRecordForm();
  readonly deleteRecordOpen = signal(false);
  readonly deletingRecord = signal<DnsRecord | null>(null);

  // ---- Grants ----
  readonly addDomainOpen = signal(false);
  readonly addKind = signal<DnsAddKind>('subdomain');
  claimZoneId = '';
  claimLabelText = '';
  /** Set while the label in the field is a generated one held for this service (cleared once the user edits it). */
  readonly claimHeldUntil = signal<Date | null>(null);
  readonly generating = signal(false);
  ownDomainName = '';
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

          if (!overview.grants.some((grant) => grant.id === this.selectedGrantId())) {
            this.selectedGrantId.set(overview.grants[0]?.id ?? null);
          }

          this.loadRecords();
        },
        error: (error: unknown) => {
          this.loading.set(false);
          this.error.set(normalizeDnsError(error));
        },
      });
  }

  selectGrant(grantId: string): void {
    this.selectedGrantId.set(grantId);
    this.loadRecords();
  }

  loadRecords(): void {
    const grant = this.selectedGrant();

    this.records.set([]);
    this.recordsError.set(null);

    if (!grant) return;

    this.recordsLoading.set(true);
    this.service
      .listRecords(this.subscriptionId, this.itemId, grant.id, this.adminMode)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (records) => {
          this.records.set(records);
          this.recordsLoading.set(false);
        },
        error: (error: unknown) => {
          this.recordsLoading.set(false);
          this.recordsError.set(normalizeDnsError(error));
        },
      });
  }

  contentText(record: DnsRecord): string {
    return record.priority !== null && (record.type === 'MX' || record.type === 'SRV')
      ? `${record.priority} ${record.content}`
      : record.content;
  }

  nameserversMessage(grant: DnsGrant): string {
    const nameservers = grant.zone.nameservers.join(', ');

    return $localize`:@@featureDnsManager-nameservers:Set these nameservers at your registrar: ${nameservers}:nameservers:`;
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

  // ---- Records ----

  openAddRecord(): void {
    this.editingRecord.set(null);
    this.recordForm = emptyDnsRecordForm();
    this.recordForm.type = this.recordTypes()[0] ?? 'A';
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

    return this.overview()?.capabilities.proxied === true && (type === 'A' || type === 'AAAA' || type === 'CNAME');
  }

  recordValid(): boolean {
    return (
      !!this.recordForm.type &&
      !!this.recordForm.content.trim() &&
      (!this.needsPriority() || this.recordForm.priority !== null)
    );
  }

  submitRecord(): void {
    const grant = this.selectedGrant();

    if (!grant || !this.recordValid()) return;

    const input = toDnsRecordInput(this.recordForm);
    const editing = this.editingRecord();
    const request$ = editing
      ? this.service.updateRecord(this.subscriptionId, this.itemId, grant.id, editing.id, input, this.adminMode)
      : this.service.createRecord(this.subscriptionId, this.itemId, grant.id, input, this.adminMode);

    this.run(request$, () => {
      hideBillingModal(this.recordOpen);
      this.notify.success($localize`:@@featureDnsManager-recordSaved:Record saved.`);
      this.loadRecords();
    });
  }

  confirmDeleteRecord(): void {
    const grant = this.selectedGrant();
    const record = this.deletingRecord();

    if (!grant || !record) return;

    this.run(this.service.deleteRecord(this.subscriptionId, this.itemId, grant.id, record.id, this.adminMode), () => {
      hideBillingModal(this.deleteRecordOpen);
      this.notify.success($localize`:@@featureDnsManager-recordDeleted:Record deleted.`);
      this.loadRecords();
    });
  }

  // ---- Grants ----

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
    this.ownDomainName = '';
    this.adminGrantZoneId = '';
    this.adminGrantLabel = '';
    this.adminGrantAccess = this.overview()?.limits.defaultAccess ?? 'write';
    this.adminZonesLoaded = false;
    this.mutationError.set(null);
    this.setAddKind(kinds[0]);
    showBillingModal(this.addDomainOpen);
  }

  setAddKind(kind: DnsAddKind): void {
    this.addKind.set(kind);
    this.mutationError.set(null);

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
    this.mutationError.set(null);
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
          this.mutationError.set(normalizeDnsError(error));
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

  submitOwnDomain(): void {
    if (!this.ownDomainName.trim()) return;

    this.run(
      this.service.addCustomerZone(this.subscriptionId, this.itemId, this.ownDomainName.trim(), this.adminMode),
      (grant) => {
        hideBillingModal(this.addDomainOpen);
        this.selectedGrantId.set((grant as DnsGrant).id);
        this.notify.success(
          $localize`:@@featureDnsManager-domainAdded:Domain added. Delegate it to the nameservers shown to activate it.`,
        );
        this.loadOverview();
      },
    );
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
    this.mutationError.set(null);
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
        error: (error: unknown) => this.mutationError.set(normalizeDnsError(error)),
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

  private run<T>(request: Observable<T>, done: (result: T) => void): void {
    if (this.mutating()) return;

    this.mutating.set(true);
    this.mutationError.set(null);
    request.pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (result) => {
        this.mutating.set(false);
        done(result);
      },
      error: (error: unknown) => {
        this.mutating.set(false);

        if (this.recordOpen() || this.addDomainOpen() || this.removeGrantOpen() || this.deleteRecordOpen()) {
          this.mutationError.set(normalizeDnsError(error));
        } else {
          // Actions without a dialog (e.g. the access toggle).
          this.notify.error(normalizeDnsError(error));
        }
      },
    });
  }
}
