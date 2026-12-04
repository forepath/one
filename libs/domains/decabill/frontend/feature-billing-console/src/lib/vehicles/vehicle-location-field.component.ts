import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, input, model, signal } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import {
  AdminVehiclesService,
  type VehicleGeocodeResult,
} from '@forepath/decabill/frontend/data-access-billing-console';
import { FpcButtonComponent, FpcFormControlComponent } from '@forepath/shared/frontend/ui-components';
import { map } from 'rxjs';

import { billingLocale } from '../billing-format';
import { numberInputValue } from '../optional-number-input.util';

import { type VehicleMapMarker, VEHICLE_MAP_FALLBACK, vehicleMapConfig$, vehicleMapPoint } from './vehicle-geo';
import { VehicleMapComponent } from './vehicle-map.component';

/** Address with optional coordinates (trip start / destination / waypoint, fuel station, accident location). */
export interface VehicleLocationValue {
  address: string;
  lat: number | null;
  lon: number | null;
}

export function emptyVehicleLocation(): VehicleLocationValue {
  return { address: '', lat: null, lon: null };
}

export function vehicleLocation(
  address: string | null | undefined,
  lat: number | null | undefined,
  lon: number | null | undefined,
): VehicleLocationValue {
  return { address: address ?? '', lat: lat ?? null, lon: lon ?? null };
}

/**
 * Location input: address text, an explicit "Search" (geocoding, only on click: Nominatim usage policy) with a result
 * list to pick from, a map to click the position on, and the coordinates. Without geocoding (configuration) the search
 * is hidden; picking on the map still works.
 */
@Component({
  selector: 'framework-vehicle-location-field',
  standalone: true,
  imports: [FormsModule, FpcButtonComponent, FpcFormControlComponent, VehicleMapComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="d-flex flex-column gap-2" data-testid="vehicle-location-field">
      <div class="d-flex gap-2 align-items-start">
        <fpc-form-control
          class="flex-grow-1 min-w-0"
          [controlId]="inputId()"
          [name]="inputId()"
          [placeholder]="placeholder()"
          [disabled]="disabled()"
          [required]="required()"
          [maxLength]="512"
          [ngModel]="location().address"
          (ngModelChange)="patch({ address: $event })"
          (keydown.enter)="$event.preventDefault(); search()"
        />
        @if (geocoding()) {
          <fpc-button
            variant="secondary"
            iconOnly
            [disabled]="disabled() || location().address.trim().length < 3 || searching()"
            [loading]="searching()"
            [title]="searchLabel"
            [ariaLabel]="searchLabel"
            (clicked)="search()"
            data-testid="vehicle-location-search"
          >
            <i class="bi bi-search" aria-hidden="true"></i>
          </fpc-button>
        }
        <fpc-button
          [variant]="mapOpen() ? 'primary' : 'secondary'"
          iconOnly
          [disabled]="disabled()"
          [title]="mapLabel"
          [ariaLabel]="mapLabel"
          [ariaPressed]="mapOpen()"
          (clicked)="mapOpen.set(!mapOpen())"
          data-testid="vehicle-location-map-toggle"
        >
          <i class="bi bi-geo-alt" aria-hidden="true"></i>
        </fpc-button>
      </div>

      @if (searchError()) {
        <p class="small text-danger mb-0">{{ searchError() }}</p>
      }
      @if (results(); as list) {
        @if (list.length === 0) {
          <p class="small text-body-secondary mb-0" i18n="@@featureVehiclesLocation-noResults">No places found.</p>
        } @else {
          <div class="list-group small" role="listbox" [attr.aria-label]="resultsLabel">
            @for (result of list; track $index) {
              <button
                type="button"
                class="list-group-item list-group-item-action py-1 text-start"
                role="option"
                aria-selected="false"
                (click)="pickResult(result)"
                data-testid="vehicle-location-result"
              >
                <i class="bi bi-geo-alt me-1 text-body-secondary" aria-hidden="true"></i>{{ result.label }}
              </button>
            }
          </div>
        }
      }

      @if (mapOpen()) {
        <framework-vehicle-map height="14rem" pick [markers]="markers()" (picked)="pickPoint($event.lat, $event.lon)" />
      }

      <div class="d-flex gap-2 align-items-center small">
        <span class="text-body-secondary" i18n="@@featureVehiclesLocation-coordinates">Coordinates</span>
        <fpc-form-control
          class="vehicle-location-coord"
          inputType="number"
          [controlId]="inputId() + 'Lat'"
          [name]="inputId() + 'Lat'"
          [ariaLabel]="latLabel"
          [placeholder]="latLabel"
          [disabled]="disabled()"
          step="0.000001"
          min="-90"
          max="90"
          [ngModel]="location().lat ?? ''"
          (ngModelChange)="patch({ lat: coordinate($event) })"
        />
        <fpc-form-control
          class="vehicle-location-coord"
          inputType="number"
          [controlId]="inputId() + 'Lon'"
          [name]="inputId() + 'Lon'"
          [ariaLabel]="lonLabel"
          [placeholder]="lonLabel"
          [disabled]="disabled()"
          step="0.000001"
          min="-180"
          max="180"
          [ngModel]="location().lon ?? ''"
          (ngModelChange)="patch({ lon: coordinate($event) })"
        />
        @if (location().lat !== null || location().lon !== null) {
          <button
            type="button"
            class="btn btn-sm btn-link p-0 text-body-secondary"
            [disabled]="disabled()"
            [title]="clearCoordinatesLabel"
            [attr.aria-label]="clearCoordinatesLabel"
            (click)="patch({ lat: null, lon: null })"
          >
            <i class="bi bi-x-circle" aria-hidden="true"></i>
          </button>
        }
      </div>
    </div>
  `,
  styles: [
    `
      .vehicle-location-coord {
        max-width: 9rem;
      }
    `,
  ],
})
export class VehicleLocationFieldComponent {
  readonly location = model<VehicleLocationValue>(emptyVehicleLocation());
  readonly inputId = input('vehicleLocation');
  readonly placeholder = input<string | null>($localize`:@@featureVehiclesLocation-placeholder:Address or place`);
  readonly disabled = input(false);
  readonly required = input(false);

  private readonly service = inject(AdminVehiclesService);
  private readonly destroyRef = inject(DestroyRef);

  readonly searchLabel = $localize`:@@featureVehiclesLocation-search:Search address`;
  readonly mapLabel = $localize`:@@featureVehiclesLocation-map:Pick on the map`;
  readonly resultsLabel = $localize`:@@featureVehiclesLocation-results:Search results`;
  readonly latLabel = $localize`:@@featureVehiclesLocation-lat:Latitude`;
  readonly lonLabel = $localize`:@@featureVehiclesLocation-lon:Longitude`;
  readonly clearCoordinatesLabel = $localize`:@@featureVehiclesLocation-clearCoordinates:Remove coordinates`;

  readonly geocoding = toSignal(vehicleMapConfig$(this.service).pipe(map((config) => config.geocodingEnabled)), {
    initialValue: VEHICLE_MAP_FALLBACK.geocodingEnabled,
  });
  readonly mapOpen = signal(false);
  readonly searching = signal(false);
  readonly results = signal<VehicleGeocodeResult[] | null>(null);
  readonly searchError = signal<string | null>(null);
  readonly markers = computed<VehicleMapMarker[]>(() => {
    const point = vehicleMapPoint(this.location().lat, this.location().lon);

    return point ? [{ ...point, label: this.location().address || null, kind: 'pick' }] : [];
  });

  patch(change: Partial<VehicleLocationValue>): void {
    this.location.set({ ...this.location(), ...change });
  }

  coordinate(raw: string | number | null): number | null {
    return numberInputValue(raw);
  }

  /** Geocoding search (explicit click / Enter only). */
  search(): void {
    const query = this.location().address.trim();

    if (!this.geocoding() || query.length < 3 || this.searching()) return;

    this.searching.set(true);
    this.searchError.set(null);
    this.service
      .geocode(query, this.lang())
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (results) => {
          this.results.set(results);
          this.searching.set(false);
        },
        error: () => {
          this.results.set(null);
          this.searchError.set(
            $localize`:@@featureVehiclesLocation-searchFailed:The address search is not available right now.`,
          );
          this.searching.set(false);
        },
      });
  }

  pickResult(result: VehicleGeocodeResult): void {
    this.patch({ address: result.label, lat: result.lat, lon: result.lon });
    this.results.set(null);
  }

  /** Map click: sets the position; an empty address is filled from the reverse geocoding (when enabled). */
  pickPoint(lat: number, lon: number): void {
    this.patch({ lat, lon });

    if (!this.geocoding() || this.location().address.trim()) return;

    this.service
      .reverseGeocode(lat, lon, this.lang())
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (result) => {
          const current = this.location();

          if (result?.label && !current.address.trim() && current.lat === lat && current.lon === lon) {
            this.patch({ address: result.label });
          }
        },
        error: () => undefined,
      });
  }

  private lang(): string {
    return billingLocale().slice(0, 2);
  }
}
