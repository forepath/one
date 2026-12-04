import {
  ChangeDetectionStrategy,
  Component,
  booleanAttribute,
  computed,
  inject,
  input,
  model,
  signal,
} from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { AdminVehiclesService, type Vehicle } from '@forepath/decabill/frontend/data-access-billing-console';
import { FpcTypeaheadSelectComponent } from '@forepath/shared/frontend/ui-components';
import { catchError, map, type Observable, of, shareReplay, switchMap } from 'rxjs';

import { vehicleLabel } from './vehicles-ui';

/** Short-lived cache of the vehicles per viewed tenant (several pickers on one page share one request). */
const OPTIONS_TTL_MS = 30_000;
const cache = new Map<string, { at: number; options$: Observable<Vehicle[]> }>();

export function vehicleOptions$(
  service: AdminVehiclesService,
  viewTenantId: string | null | undefined,
): Observable<Vehicle[]> {
  const key = viewTenantId || '';
  const hit = cache.get(key);

  if (hit && Date.now() - hit.at < OPTIONS_TTL_MS) return hit.options$;

  const options$ = service.list({ limit: 500, offset: 0 }, viewTenantId || undefined).pipe(
    map((page) => [...page.items].sort((a, b) => a.licensePlate.localeCompare(b.licensePlate))),
    catchError(() => of([] as Vehicle[])),
    shareReplay({ bufferSize: 1, refCount: false }),
  );

  cache.set(key, { at: Date.now(), options$ });

  return options$;
}

/** Drops cached vehicles (after vehicles changed). */
export function resetVehicleOptionsCache(): void {
  cache.clear();
}

/**
 * Vehicle picker: typeahead over the viewed tenant's vehicles by licence plate, number, make or model, `vehicleId`
 * two-way. The chosen vehicle shows as the field text with a clear button. Disposed vehicles are offered only while
 * selected.
 */
@Component({
  selector: 'framework-vehicle-select',
  standalone: true,
  imports: [FpcTypeaheadSelectComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <fpc-typeahead-select
      class="d-block"
      [inputId]="inputId()"
      [listboxId]="inputId() + '-listbox'"
      [placeholder]="placeholder()"
      [disabled]="disabled()"
      [required]="required()"
      [query]="displayText()"
      (queryChange)="onQuery($event)"
      [open]="open()"
      (openChange)="onOpenChange($event)"
      (cleared)="clear()"
      [clearAriaLabel]="clearLabel"
      data-testid="vehicle-select"
    >
      <div fpcTypeaheadSuggestions>
        @for (option of matches(); track option.id) {
          <button
            type="button"
            class="dropdown-item py-2 text-start"
            (mousedown)="pick(option.id, $event)"
            data-testid="vehicle-option"
          >
            <span class="font-monospace me-2">{{ option.licensePlate }}</span
            ><span class="text-body-secondary">{{ name(option) }}</span>
          </button>
        } @empty {
          <span class="dropdown-item-text text-body-secondary small" i18n="@@featureVehiclesSelect-none"
            >No vehicles found.</span
          >
        }
      </div>
    </fpc-typeahead-select>
  `,
})
export class VehicleSelectComponent {
  readonly vehicleId = model<string | null>(null);
  readonly inputId = input('vehicleSelect');
  readonly disabled = input(false);
  readonly required = input(false, { transform: booleanAttribute });
  /** Viewed tenant (`null` = own tenant). */
  readonly viewTenantId = input<string | null>(null);
  readonly placeholder = input<string | null>($localize`:@@featureVehiclesSelect-placeholder:Search licence plate`);

  private readonly service = inject(AdminVehiclesService);
  private readonly options = toSignal(
    toObservable(this.viewTenantId).pipe(switchMap((tenant) => vehicleOptions$(this.service, tenant))),
    { initialValue: [] as Vehicle[] },
  );

  readonly clearLabel = $localize`:@@featureVehiclesSelect-clear:Clear vehicle`;
  readonly query = signal('');
  readonly editing = signal(false);
  readonly open = signal(false);
  readonly selected = computed(() => this.options().find((option) => option.id === this.vehicleId()) ?? null);
  readonly displayText = computed(() => {
    const vehicle = this.selected();

    return this.editing() || !vehicle ? this.query() : vehicleLabel(vehicle);
  });
  readonly matches = computed(() => {
    const term = this.editing() ? this.query().trim().toLowerCase() : '';

    return this.options()
      .filter((option) => option.status !== 'disposed' || option.id === this.vehicleId())
      .filter(
        (option) =>
          !term ||
          [option.licensePlate, option.vehicleNumber, option.make, option.model]
            .filter(Boolean)
            .some((value) => String(value).toLowerCase().includes(term)),
      )
      .slice(0, 50);
  });

  name(vehicle: Vehicle): string {
    return [vehicle.make, vehicle.model].filter(Boolean).join(' ');
  }

  onQuery(value: string): void {
    const vehicle = this.selected();

    if (!this.editing()) {
      if (!value) return;

      const label = vehicle ? vehicleLabel(vehicle) : '';

      if (label && value.startsWith(label)) value = value.slice(label.length);
    }

    this.editing.set(true);
    this.query.set(value);
  }

  onOpenChange(open: boolean): void {
    this.open.set(open);

    if (!open) {
      this.editing.set(false);
      this.query.set('');
    }
  }

  pick(id: string, event: Event): void {
    event.preventDefault();
    this.vehicleId.set(id);
    this.editing.set(false);
    this.query.set('');
    this.open.set(false);
  }

  clear(): void {
    if (!this.editing() && this.selected()) {
      this.vehicleId.set(null);
    }

    this.editing.set(false);
    this.query.set('');
  }
}
