import type { AdminVehiclesService, VehicleMapConfig } from '@forepath/decabill/frontend/data-access-billing-console';
import { catchError, type Observable, of, shareReplay } from 'rxjs';

/** Used when the map configuration cannot be loaded (OpenStreetMap standard tiles, no geocoding). */
export const VEHICLE_MAP_FALLBACK: VehicleMapConfig = {
  tileUrl: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
  attribution:
    '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>',
  maxZoom: 19,
  geocodingEnabled: false,
};

let config$: Observable<VehicleMapConfig> | null = null;

/** Map tiles / geocoding configuration (loaded once per session, shared by every map and location field). */
export function vehicleMapConfig$(service: AdminVehiclesService): Observable<VehicleMapConfig> {
  if (!config$) {
    config$ = service.mapConfig().pipe(
      catchError(() => {
        config$ = null;

        return of(VEHICLE_MAP_FALLBACK);
      }),
      shareReplay({ bufferSize: 1, refCount: false }),
    );
  }

  return config$;
}

/** A point on a fleet map. */
export interface VehicleMapPoint {
  lat: number;
  lon: number;
}

export type VehicleMapMarkerKind = 'start' | 'end' | 'waypoint' | 'fuel' | 'accident' | 'pick' | 'point';

export interface VehicleMapMarker extends VehicleMapPoint {
  label?: string | null;
  kind?: VehicleMapMarkerKind;
}

/** A point when both coordinates are set and valid. */
export function vehicleMapPoint(
  lat: number | null | undefined,
  lon: number | null | undefined,
): VehicleMapPoint | null {
  if (lat === null || lat === undefined || lon === null || lon === undefined) return null;

  const la = Number(lat);
  const lo = Number(lon);

  if (!Number.isFinite(la) || !Number.isFinite(lo) || Math.abs(la) > 90 || Math.abs(lo) > 180) return null;

  return { lat: la, lon: lo };
}

/** Straight route of a trip: start, waypoints, destination (points without coordinates are skipped). */
export function vehicleTripRoute(trip: {
  startLat: number | null;
  startLon: number | null;
  endLat: number | null;
  endLon: number | null;
  waypoints?: Array<{ lat?: number | null; lon?: number | null }> | null;
}): VehicleMapPoint[] {
  return [
    vehicleMapPoint(trip.startLat, trip.startLon),
    ...(trip.waypoints ?? []).map((w) => vehicleMapPoint(w.lat, w.lon)),
    vehicleMapPoint(trip.endLat, trip.endLon),
  ].filter((p): p is VehicleMapPoint => p !== null);
}

/** Markers of a trip: start, waypoints and destination. */
export function vehicleTripMarkers(trip: {
  startAddress: string | null;
  startLat: number | null;
  startLon: number | null;
  endAddress: string | null;
  endLat: number | null;
  endLon: number | null;
  waypoints?: Array<{ address?: string | null; lat?: number | null; lon?: number | null }> | null;
}): VehicleMapMarker[] {
  const markers: VehicleMapMarker[] = [];
  const start = vehicleMapPoint(trip.startLat, trip.startLon);
  const end = vehicleMapPoint(trip.endLat, trip.endLon);

  if (start) markers.push({ ...start, label: trip.startAddress, kind: 'start' });

  for (const waypoint of trip.waypoints ?? []) {
    const point = vehicleMapPoint(waypoint.lat, waypoint.lon);

    if (point) markers.push({ ...point, label: waypoint.address ?? null, kind: 'waypoint' });
  }

  if (end) markers.push({ ...end, label: trip.endAddress, kind: 'end' });

  return markers;
}
