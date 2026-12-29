import { CommonModule } from '@angular/common';
import { ChangeDetectionStrategy, Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import {
  AdminDnsZonesService,
  ServicePlansService,
  normalizeDnsError,
  type CreateDnsZoneInput,
  type DnsProviderSummary,
  type DnsZone,
  type DnsZoneKind,
  type DnsZonePlanOffer,
  type ServicePlanResponse,
} from '@forepath/decabill/frontend/data-access-billing-console';
import { NotifyService } from '@forepath/shared/frontend/data-access-notification-center';
import {
  FpcAlertComponent,
  FpcBadgeComponent,
  FpcButtonComponent,
  fpcCopyText,
  FpcDataTableComponent,
  FpcEmptyStateComponent,
  FpcFormCheckComponent,
  FpcFormControlComponent,
  FpcFormFieldComponent,
  FpcModalComponent,
  FpcModalFooterDirective,
  FpcPageHeaderComponent,
  FpcTableCellDirective,
  type FpcBadgeTone,
  type FpcMenuItem,
  type FpcTableColumn,
  FpcItemCardComponent,
  FpcListEditorComponent,
  FpcListEditorItemDirective,
} from '@forepath/shared/frontend/ui-components';
import { forkJoin, type Observable } from 'rxjs';

import { BillingAdminUserSelectComponent } from '../billing-admin-user-select/billing-admin-user-select.component';
import { hideBillingModal, showBillingModal } from '../billing-modal';
import { ProvidersNavComponent } from '../providers-nav/providers-nav.component';
import { DB_DL_DELETE, DB_DL_EDIT, DB_DL_OPEN, dbCopyIdItem } from '../shared/data-list';

import { DNS_LABEL_MODE_OPTIONS, dnsLabelModeLabels } from './dns-label-modes';

/** How a new zone is bound to the provider. */
export type DnsZoneBindMode = 'reference' | 'lookup' | 'create';

export interface DnsZoneForm {
  name: string;
  kind: DnsZoneKind;
  providerType: string;
  bindMode: DnsZoneBindMode;
  providerZoneRef: string;
  isServiceHostnameZone: boolean;
  allowCustomerSubdomains: boolean;
  /** Customer zones: whose domain it is. */
  ownerUserId: string;
  description: string;
}

export function emptyDnsZoneForm(providerType = ''): DnsZoneForm {
  return {
    name: '',
    kind: 'platform',
    providerType,
    bindMode: 'reference',
    providerZoneRef: '',
    isServiceHostnameZone: false,
    allowCustomerSubdomains: false,
    ownerUserId: '',
    description: '',
  };
}

/** Request body of the create form (platform-only flags dropped for customer zones). */
export function toCreateDnsZoneInput(form: DnsZoneForm): CreateDnsZoneInput {
  const platform = form.kind === 'platform';

  return {
    name: form.name.trim(),
    kind: form.kind,
    ...(form.providerType ? { providerType: form.providerType } : {}),
    ...(form.bindMode === 'reference' && form.providerZoneRef.trim()
      ? { providerZoneRef: form.providerZoneRef.trim() }
      : {}),
    ...(form.bindMode === 'create' ? { createAtProvider: true } : {}),
    isServiceHostnameZone: platform && form.isServiceHostnameZone,
    allowCustomerSubdomains: platform && form.allowCustomerSubdomains,
    ...(!platform && form.ownerUserId ? { ownerUserId: form.ownerUserId } : {}),
    description: form.description.trim() || null,
  };
}

export function dnsZoneStatusTone(status: DnsZone['status']): FpcBadgeTone {
  return status === 'active' ? 'success' : status === 'pending' ? 'warning' : 'danger';
}

/**
 * Administration → Providers → DNS: platform zones (shared zones, the service hostname zone) and customer zones in one
 * list, marked by type, with the provider and how the zone is referenced there. Platform zones that allow customer
 * subdomains are offered per plan (label mode: generated, custom or either).
 */
@Component({
  selector: 'framework-dns-zones-page',
  standalone: true,
  imports: [
    BillingAdminUserSelectComponent,
    FpcItemCardComponent,
    CommonModule,
    FormsModule,
    FpcAlertComponent,
    FpcBadgeComponent,
    FpcButtonComponent,
    FpcDataTableComponent,
    FpcEmptyStateComponent,
    FpcFormControlComponent,
    FpcFormFieldComponent,
    FpcModalComponent,
    FpcModalFooterDirective,
    FpcPageHeaderComponent,
    FpcTableCellDirective,
    ProvidersNavComponent,
    FpcFormCheckComponent,
    FpcListEditorComponent,
    FpcListEditorItemDirective,
  ],
  templateUrl: './dns-zones-page.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DnsZonesPageComponent implements OnInit {
  private readonly service = inject(AdminDnsZonesService);
  private readonly plansService = inject(ServicePlansService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly notify = inject(NotifyService);
  private readonly router = inject(Router);

  readonly pageTitle = $localize`:@@featureDnsZones-title:DNS zones`;
  readonly searchPlaceholder = $localize`:@@featureDnsZones-search:Search zone, type or reference`;
  readonly createLabel = $localize`:@@featureDnsZones-create:Add zone`;
  readonly editTitle = $localize`:@@featureDnsZones-editTitle:Edit zone`;
  readonly verifyLabel = $localize`:@@featureDnsZones-verify:Check at provider`;
  readonly deleteTitle = $localize`:@@featureDnsZones-deleteTitle:Delete zone`;
  readonly platformLabel = $localize`:@@featureDnsZones-kindPlatform:Platform`;
  readonly customerLabel = $localize`:@@featureDnsZones-kindCustomer:Customer`;
  readonly hostnameZoneLabel = $localize`:@@featureDnsZones-hostnameZone:Service host names`;
  readonly subdomainsLabel = $localize`:@@featureDnsZones-subdomains:Customer subdomains`;
  readonly labelModeLabels = dnsLabelModeLabels();
  readonly statusLabels: Record<DnsZone['status'], string> = {
    active: $localize`:@@featureDnsZones-statusActive:Active`,
    pending: $localize`:@@featureDnsZones-statusPending:Pending delegation`,
    error: $localize`:@@featureDnsZones-statusError:Error`,
  };
  readonly labelModes = DNS_LABEL_MODE_OPTIONS;

  readonly zones = signal<DnsZone[]>([]);
  readonly providers = signal<DnsProviderSummary[]>([]);
  readonly plans = signal<ServicePlanResponse[]>([]);
  readonly loading = signal(false);
  readonly error = signal<string | null>(null);
  readonly mutating = signal(false);
  /** Failure of the last save / delete, shown inline in the open dialog (row actions without a dialog toast it). */
  readonly mutationError = signal<string | null>(null);
  searchQuery = '';
  readonly customerAccountLabel = $localize`:@@featureDnsZones-customerAccount:Customer's DNS account`;
  readonly filterCustomerLabel = $localize`:@@featureDnsZones-colCustomer:Customer`;
  readonly filtersOpen = signal(false);
  readonly kindFilter = signal<'' | DnsZoneKind>('');
  readonly ownerFilter = signal('');
  readonly filterCount = computed(() => (this.kindFilter() ? 1 : 0) + (this.ownerFilter() ? 1 : 0));

  readonly noConfiguredProvider = computed(
    () => this.providers().length > 0 && this.providers().every((provider) => !provider.configured),
  );

  readonly columns: FpcTableColumn<DnsZone>[] = [
    { id: 'name', label: $localize`:@@featureDnsZones-colZone:Zone`, value: (z) => z.name, required: true },
    {
      id: 'kind',
      label: $localize`:@@featureDnsZones-colType:Type`,
      value: (z) => (z.kind === 'platform' ? this.platformLabel : this.customerLabel),
    },
    {
      id: 'customer',
      label: $localize`:@@featureDnsZones-colCustomer:Customer`,
      value: (z) => z.ownerEmail ?? '',
      priority: 1,
    },
    {
      id: 'services',
      label: $localize`:@@featureDnsZones-colServices:Services`,
      value: (z) => (z.kind === 'platform' ? (z.subdomainCount ?? 0) : (z.serviceCount ?? 0)),
      priority: 2,
    },
    {
      id: 'provider',
      label: $localize`:@@featureDnsZones-colProvider:Provider`,
      value: (z) => this.providerName(z.providerType),
      priority: 1,
    },
    {
      id: 'reference',
      label: $localize`:@@featureDnsZones-colReference:Provider reference`,
      value: (z) => z.providerZoneRef,
      mono: true,
      priority: 2,
    },
    {
      id: 'status',
      label: $localize`:@@featureDnsZones-colStatus:Status`,
      value: (z) => this.statusLabels[z.status],
    },
    {
      id: 'usage',
      label: $localize`:@@featureDnsZones-colUsage:Usage`,
      value: (z) =>
        [z.isServiceHostnameZone ? this.hostnameZoneLabel : '', z.allowCustomerSubdomains ? this.subdomainsLabel : '']
          .filter(Boolean)
          .join(', '),
      priority: 1,
    },
  ];

  readonly rowMenu = (): FpcMenuItem[] => [
    { id: 'open', label: DB_DL_OPEN, icon: 'box-arrow-up-right' },
    { id: 'edit', label: DB_DL_EDIT, icon: 'pencil' },
    { id: 'verify', label: this.verifyLabel, icon: 'arrow-repeat' },
    dbCopyIdItem(),
    { id: 'delete', label: DB_DL_DELETE, icon: 'trash', danger: true, dividerBefore: true },
  ];

  // ---- Create ----
  readonly createOpen = signal(false);
  createForm: DnsZoneForm = emptyDnsZoneForm();

  // ---- Edit ----
  readonly editOpen = signal(false);
  readonly editZone = signal<DnsZone | null>(null);
  editRef = '';
  editHostname = false;
  editSubdomains = false;
  editDescription = '';
  /** Picked customer of a customer zone without one. */
  editOwnerUserId = '';
  offers: DnsZonePlanOffer[] = [];
  readonly addOfferLabel = $localize`:@@featureDnsZones-addOffer:Offer in a plan`;
  readonly offersEmptyText = $localize`:@@featureDnsZones-offersEmpty:No plan offers yet.`;
  private readonly planWord = $localize`:@@featureDnsZones-plan:Plan`;
  readonly offerItemLabel = (offer: DnsZonePlanOffer, index: number): string =>
    this.plans().find((plan) => plan.id === offer.planId)?.name ?? `${this.planWord} ${index + 1}`;
  readonly offersLoading = signal(false);

  // ---- Delete ----
  readonly deleteOpen = signal(false);
  readonly deleteZone = signal<DnsZone | null>(null);
  deleteAtProvider = false;

  ngOnInit(): void {
    this.reload();
  }

  reload(): void {
    this.loading.set(true);
    this.error.set(null);
    const filter = {
      ...(this.kindFilter() ? { kind: this.kindFilter() as DnsZoneKind } : {}),
      ...(this.ownerFilter() ? { ownerUserId: this.ownerFilter() } : {}),
    };

    forkJoin({ zones: this.service.listZones(filter), providers: this.service.listProviders() })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: ({ zones, providers }) => {
          this.zones.set(zones);
          this.providers.set(providers);
          this.loading.set(false);
        },
        error: (error: unknown) => {
          this.loading.set(false);
          this.error.set(normalizeDnsError(error));
        },
      });
  }

  providerName(type: string): string {
    return this.providers().find((provider) => provider.type === type)?.displayName ?? type;
  }

  statusLabel(zone: DnsZone): string {
    return this.statusLabels[zone.status];
  }

  statusTone(zone: DnsZone): FpcBadgeTone {
    return dnsZoneStatusTone(zone.status);
  }

  /** Records, services and subdomains of a zone. */
  openZone(zone: DnsZone): void {
    void this.router.navigate(['/administration', 'dns-zones', zone.id]);
  }

  /** "2 subdomains" for platform zones, "1 service" for customer zones. */
  usageCount(zone: DnsZone): string {
    const count = (zone.kind === 'platform' ? zone.subdomainCount : zone.serviceCount) ?? 0;

    return zone.kind === 'platform'
      ? $localize`:@@featureDnsZones-subdomainCount:Subdomains: ${count}:count:`
      : String(count);
  }

  applyFilters(): void {
    this.filtersOpen.set(false);
    this.reload();
  }

  clearFilters(): void {
    this.kindFilter.set('');
    this.ownerFilter.set('');
    this.reload();
  }

  onRowAction(zone: DnsZone, action: string): void {
    switch (action) {
      case 'open':
        this.openZone(zone);
        break;
      case 'edit':
        this.openEdit(zone);
        break;
      case 'verify':
        this.verify(zone);
        break;
      case 'delete':
        this.deleteAtProvider = false;
        this.deleteZone.set(zone);
        showBillingModal(this.deleteOpen);
        break;
      case 'copy-id':
        fpcCopyText(zone.id);
        break;
    }
  }

  openCreate(): void {
    const defaultProvider = this.providers().find((provider) => provider.isDefault) ?? this.providers()[0];

    this.createForm = emptyDnsZoneForm(defaultProvider?.type ?? '');
    this.mutationError.set(null);
    showBillingModal(this.createOpen);
  }

  createValid(): boolean {
    const form = this.createForm;

    return !!form.name.trim() && (form.bindMode !== 'reference' || !!form.providerZoneRef.trim());
  }

  canCreateAtProvider(): boolean {
    return (
      this.providers().find((provider) => provider.type === this.createForm.providerType)?.capabilities.zoneCreation ===
      true
    );
  }

  submitCreate(): void {
    if (!this.createValid() || this.mutating()) return;

    this.runMutation(this.service.createZone(toCreateDnsZoneInput(this.createForm)), () => {
      hideBillingModal(this.createOpen);
      this.notify.success($localize`:@@featureDnsZones-created:Zone added.`);
    });
  }

  openEdit(zone: DnsZone): void {
    this.editZone.set(zone);
    this.editRef = zone.providerZoneRef;
    this.editHostname = zone.isServiceHostnameZone;
    this.editSubdomains = zone.allowCustomerSubdomains;
    this.editDescription = zone.description ?? '';
    this.editOwnerUserId = '';
    this.offers = [];
    this.mutationError.set(null);
    showBillingModal(this.editOpen);

    if (zone.kind === 'platform') {
      this.offersLoading.set(true);
      forkJoin({
        offers: this.service.getPlanOffers(zone.id),
        plans: this.plansService.listServicePlans({ limit: 500 }),
      })
        .pipe(takeUntilDestroyed(this.destroyRef))
        .subscribe({
          next: ({ offers, plans }) => {
            this.offers = offers.map((offer) => ({ ...offer }));
            this.plans.set(plans);
            this.offersLoading.set(false);
          },
          error: (error: unknown) => {
            this.offersLoading.set(false);
            this.mutationError.set(normalizeDnsError(error));
          },
        });
    }
  }

  addOffer(): void {
    const used = new Set(this.offers.map((offer) => offer.planId));
    const next = this.plans().find((plan) => !used.has(plan.id));

    if (next) {
      this.offers = [...this.offers, { planId: next.id, labelMode: 'generated' }];
    }
  }

  removeOffer(index: number): void {
    this.offers = this.offers.filter((_, i) => i !== index);
  }

  offersValid(): boolean {
    return new Set(this.offers.map((offer) => offer.planId)).size === this.offers.length;
  }

  submitEdit(): void {
    const zone = this.editZone();

    if (!zone || this.mutating() || !this.offersValid()) return;

    const update$ = this.service.updateZone(zone.id, {
      ...(this.editRef.trim() !== zone.providerZoneRef ? { providerZoneRef: this.editRef.trim() } : {}),
      isServiceHostnameZone: zone.kind === 'platform' && this.editHostname,
      allowCustomerSubdomains: zone.kind === 'platform' && this.editSubdomains,
      ...(zone.kind === 'customer' && !zone.ownerUserId && this.editOwnerUserId
        ? { ownerUserId: this.editOwnerUserId }
        : {}),
      description: this.editDescription.trim() || null,
    });
    const offers = zone.kind === 'platform' && this.editSubdomains ? this.offers : [];

    this.mutating.set(true);
    this.mutationError.set(null);
    update$.pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: () => {
        if (zone.kind !== 'platform') {
          this.finishEdit();

          return;
        }

        this.service
          .setPlanOffers(zone.id, offers)
          .pipe(takeUntilDestroyed(this.destroyRef))
          .subscribe({
            next: () => this.finishEdit(),
            error: (error: unknown) => {
              this.mutating.set(false);
              this.mutationError.set(normalizeDnsError(error));
            },
          });
      },
      error: (error: unknown) => {
        this.mutating.set(false);
        this.mutationError.set(normalizeDnsError(error));
      },
    });
  }

  private finishEdit(): void {
    this.mutating.set(false);
    hideBillingModal(this.editOpen);
    this.notify.success($localize`:@@featureDnsZones-saved:Zone saved.`);
    this.reload();
  }

  verify(zone: DnsZone): void {
    this.runMutation(this.service.verifyZone(zone.id), (updated) => {
      const zoneStatus = (updated as DnsZone).status;
      const status = this.statusLabels[zoneStatus];

      this.notify.result({
        tone: zoneStatus === 'active' ? 'success' : zoneStatus === 'pending' ? 'warning' : 'danger',
        message: $localize`:@@featureDnsZones-verified:Zone checked: ${status}:status:.`,
      });
    });
  }

  confirmDelete(): void {
    const zone = this.deleteZone();

    if (!zone) return;

    this.runMutation(this.service.deleteZone(zone.id, this.deleteAtProvider && zone.createdAtProvider), () => {
      hideBillingModal(this.deleteOpen);
      this.notify.success($localize`:@@featureDnsZones-deleted:Zone deleted.`);
    });
  }

  private runMutation<T>(request: Observable<T>, done: (result: T) => void): void {
    if (this.mutating()) return;

    this.mutating.set(true);
    this.mutationError.set(null);
    request.pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (result) => {
        this.mutating.set(false);
        done(result);
        this.reload();
      },
      error: (error: unknown) => {
        this.mutating.set(false);

        if (this.createOpen() || this.editOpen() || this.deleteOpen()) {
          this.mutationError.set(normalizeDnsError(error));
        } else {
          // Row actions (Verify) have no dialog to show the error in.
          this.notify.error(normalizeDnsError(error));
        }
      },
    });
  }
}
