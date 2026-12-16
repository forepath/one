import { computed, signal, type DestroyRef } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import type {
  AdminDnsZonesService,
  DnsLabelMode,
  DnsPlanZoneOffer,
  DnsZone,
} from '@forepath/decabill/frontend/data-access-billing-console';
import type { FpcCheckPickerItem } from '@forepath/shared/frontend/ui-components';
import { forkJoin, map, of } from 'rxjs';

export type PlanDnsZoneOffersMode = 'create' | 'edit';

type Selection = Record<string, DnsLabelMode>;

/** Zones plans may offer: platform zones whose "Plans may offer subdomains of this zone" switch is on. */
export function isPlanOfferableDnsZone(zone: DnsZone): boolean {
  return zone.kind === 'platform' && zone.allowCustomerSubdomains;
}

function sameSelection(a: Selection, b: Selection): boolean {
  const keys = Object.keys(a);

  return keys.length === Object.keys(b).length && keys.every((zoneId) => a[zoneId] === b[zoneId]);
}

/**
 * "Customer-selectable DNS zones" of the plan dialogs: the way back of the plan offers on the DNS zones page (same
 * table, same eligibility). The plan is saved first; the zones follow through the DNS admin API.
 */
export class PlanDnsZoneOffers {
  /** Offerable zones (empty while loading or when loading failed: the section is then hidden). */
  readonly zones = signal<DnsZone[]>([]);
  private readonly selection = {
    create: signal<Selection>({}),
    edit: signal<Selection>({}),
  };
  /** Entries of the zone picker (name and description are searched). */
  readonly pickerItems = computed<FpcCheckPickerItem[]>(() =>
    this.zones().map((zone) => ({ id: zone.id, label: zone.name, hint: zone.description ?? null })),
  );
  /** Selected zone ids per dialog (stable references for the picker). */
  readonly selectedIds = {
    create: computed(() => Object.keys(this.selection.create())),
    edit: computed(() => Object.keys(this.selection.edit())),
  };
  /** Edit: the plan's offers as loaded; null until loaded (saving then leaves the plan's offers untouched). */
  private loadedEdit: Selection | null = null;
  /** Ignores answers of an earlier `load` (dialog reopened for another plan before they arrived). */
  private loadCounter = 0;

  constructor(
    private readonly service: AdminDnsZonesService,
    private readonly destroyRef: DestroyRef,
  ) {}

  load(mode: PlanDnsZoneOffersMode, planId: string | null = null): void {
    const loadId = ++this.loadCounter;

    this.reset(mode);
    this.zones.set([]);
    forkJoin({
      zones: this.service.listZones({ kind: 'platform' }).pipe(map((zones) => zones.filter(isPlanOfferableDnsZone))),
      offers: mode === 'edit' && planId ? this.service.getPlanZoneOffers(planId) : of([] as DnsPlanZoneOffer[]),
    })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: ({ zones, offers }) => {
          if (loadId !== this.loadCounter) return;

          const offerable = new Set(zones.map((zone) => zone.id));
          // Offers of zones that are no longer offerable are not shown; the backend would refuse to keep them.
          const selection: Selection = Object.fromEntries(
            offers.filter((offer) => offerable.has(offer.zoneId)).map((offer) => [offer.zoneId, offer.labelMode]),
          );

          this.zones.set(zones);
          this.selection[mode].set(selection);

          if (mode === 'edit') {
            this.loadedEdit = { ...selection };
          }
        },
        error: () => {
          if (loadId !== this.loadCounter) return;

          this.zones.set([]);
        },
      });
  }

  reset(mode: PlanDnsZoneOffersMode): void {
    this.selection[mode].set({});

    if (mode === 'edit') {
      this.loadedEdit = null;
    }
  }

  isSelected(mode: PlanDnsZoneOffersMode, zoneId: string): boolean {
    return zoneId in this.selection[mode]();
  }

  toggle(mode: PlanDnsZoneOffersMode, zoneId: string, selected: boolean): void {
    this.selection[mode].update((current) => {
      const next = { ...current };

      if (selected) {
        next[zoneId] = current[zoneId] ?? 'generated';
      } else {
        delete next[zoneId];
      }

      return next;
    });
  }

  zoneById(zoneId: string): DnsZone | undefined {
    return this.zones().find((zone) => zone.id === zoneId);
  }

  /** Select-all of the shown zones. */
  toggleMany(mode: PlanDnsZoneOffersMode, zoneIds: readonly string[], selected: boolean): void {
    for (const zoneId of zoneIds) {
      this.toggle(mode, zoneId, selected);
    }
  }

  labelMode(mode: PlanDnsZoneOffersMode, zoneId: string): DnsLabelMode {
    return this.selection[mode]()[zoneId] ?? 'generated';
  }

  setLabelMode(mode: PlanDnsZoneOffersMode, zoneId: string, labelMode: DnsLabelMode): void {
    if (!this.isSelected(mode, zoneId)) return;

    this.selection[mode].update((current) => ({ ...current, [zoneId]: labelMode }));
  }

  /** Selected offers in the order of the zone list. */
  offers(mode: PlanDnsZoneOffersMode): DnsPlanZoneOffer[] {
    const selection = this.selection[mode]();

    return this.zones()
      .filter((zone) => zone.id in selection)
      .map((zone) => ({ zoneId: zone.id, labelMode: selection[zone.id] ?? 'generated' }));
  }

  /** Edit: offers to save, or null when the offers never loaded or nothing changed. */
  editChanges(): DnsPlanZoneOffer[] | null {
    if (!this.loadedEdit || sameSelection(this.selection.edit(), this.loadedEdit)) {
      return null;
    }

    return this.offers('edit');
  }
}
