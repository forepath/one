import { HttpClient } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import type { Environment } from '@forepath/decabill/frontend/util-configuration';
import { ENVIRONMENT } from '@forepath/decabill/frontend/util-configuration';
import { catchError, distinctUntilChanged, type Observable, of, shareReplay, switchMap } from 'rxjs';

/** Vehicle shown by the label (subset of the admin vehicle response). */
export interface VehicleSelectOption {
  id: string;
  vehicleNumber?: string | null;
  licensePlate: string;
  make?: string | null;
  model?: string | null;
  status?: string | null;
}

/** Short-lived cache of single vehicles (labels of chosen vehicles; many lines on one form share one request). */
const BY_ID_TTL_MS = 60_000;
const byIdCache = new Map<string, { at: number; vehicle$: Observable<VehicleSelectOption | null> }>();

/** "B-AB 123 (VW Caddy)": licence plate plus make / model when known. */
export function vehicleOptionLabel(vehicle: VehicleSelectOption | null | undefined): string {
  if (!vehicle) return '';

  const makeModel = [vehicle.make, vehicle.model]
    .map((part) => part?.trim())
    .filter(Boolean)
    .join(' ');

  return makeModel ? `${vehicle.licensePlate} (${makeModel})` : vehicle.licensePlate;
}

function vehicleById$(http: HttpClient, apiUrl: string, id: string): Observable<VehicleSelectOption | null> {
  const hit = byIdCache.get(id);

  if (hit && Date.now() - hit.at < BY_ID_TTL_MS) return hit.vehicle$;

  const vehicle$ = http.get<VehicleSelectOption>(`${apiUrl}/admin/billing/vehicles/${id}`).pipe(
    catchError(() => of(null)),
    shareReplay({ bufferSize: 1, refCount: false }),
  );

  byIdCache.set(id, { at: Date.now(), vehicle$ });

  return vehicle$;
}

/** Read-only label of a vehicle by id (licence plate plus make / model), e.g. on a stored supplier invoice line. */
@Component({
  selector: 'framework-vehicle-label',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './vehicle-select.component.html',
})
export class VehicleLabelComponent {
  readonly vehicleId = input<string | null | undefined>(null);

  private readonly http = inject(HttpClient);
  private readonly environment = inject<Environment>(ENVIRONMENT);
  private readonly vehicle = toSignal(
    toObservable(this.vehicleId).pipe(
      distinctUntilChanged(),
      switchMap((id) => (id ? vehicleById$(this.http, this.environment.billing.urls.restApi, id) : of(null))),
    ),
    { initialValue: null },
  );

  readonly label = computed(() => vehicleOptionLabel(this.vehicle()) || (this.vehicleId() ? '-' : ''));
}
