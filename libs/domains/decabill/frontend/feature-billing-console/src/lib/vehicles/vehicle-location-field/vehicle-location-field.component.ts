import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, input, model, signal } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import {
  AdminVehiclesService,
  type VehicleGeocodeResult,
} from '@forepath/decabill/frontend/data-access-billing-console';
import { billingLocale } from '@forepath/decabill/frontend/ui-billing-format';
import { FpcButtonComponent, FpcFormControlComponent } from '@forepath/shared/frontend/ui-components';
import { numberInputValue } from '@forepath/shared/frontend/util-number-input';
import { map } from 'rxjs';

import { type VehicleMapMarker, VEHICLE_MAP_FALLBACK, vehicleMapConfig$, vehicleMapPoint } from '../vehicle-geo';
import { VehicleMapComponent } from '../vehicle-map/vehicle-map.component';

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
  templateUrl: './vehicle-location-field.component.html',
  styleUrl: './vehicle-location-field.component.scss',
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
