/** Geographic helpers (WGS 84). */

const EARTH_RADIUS_M = 6_371_008.8;

export interface GeoPoint {
  lat: number;
  lon: number;
}

export function isValidLatitude(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= -90 && value <= 90;
}

export function isValidLongitude(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= -180 && value <= 180;
}

/** Great-circle distance in metres (haversine). */
export function haversineMeters(a: GeoPoint, b: GeoPoint): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLon = toRad(b.lon - a.lon);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLon / 2) ** 2;

  return 2 * EARTH_RADIUS_M * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** Length of a track in metres. */
export function trackLengthMeters(points: GeoPoint[]): number {
  let total = 0;

  for (let i = 1; i < points.length; i += 1) {
    total += haversineMeters(points[i - 1], points[i]);
  }

  return Math.round(total);
}

/** Rounds a coordinate to the stored precision (6 decimals ≈ 0.1 m). */
export function roundCoordinate(value: number): number {
  return Math.round(value * 1e6) / 1e6;
}

/**
 * Douglas–Peucker simplification (iterative) of a track for display; keeps first / last points. `toleranceM` is the
 * maximum deviation in metres (equirectangular approximation, accurate enough for display tolerances).
 */
export function simplifyTrack<T extends GeoPoint>(points: T[], toleranceM: number, maxPoints = 2_000): T[] {
  if (points.length <= 2) {
    return points;
  }

  const keep = new Uint8Array(points.length);
  const stack: Array<[number, number]> = [[0, points.length - 1]];

  keep[0] = 1;
  keep[points.length - 1] = 1;

  while (stack.length > 0) {
    const [start, end] = stack.pop() as [number, number];
    let maxDistance = 0;
    let index = -1;

    for (let i = start + 1; i < end; i += 1) {
      const distance = perpendicularMeters(points[i], points[start], points[end]);

      if (distance > maxDistance) {
        maxDistance = distance;
        index = i;
      }
    }

    if (index >= 0 && maxDistance > toleranceM) {
      keep[index] = 1;
      stack.push([start, index], [index, end]);
    }
  }

  const result = points.filter((_, i) => keep[i] === 1);

  if (result.length <= maxPoints) {
    return result;
  }

  const step = Math.ceil(result.length / maxPoints);

  return result.filter((_, i) => i % step === 0 || i === result.length - 1);
}

function perpendicularMeters(p: GeoPoint, a: GeoPoint, b: GeoPoint): number {
  const lat0 = ((a.lat + b.lat) / 2) * (Math.PI / 180);
  const x = (q: GeoPoint) => q.lon * Math.cos(lat0) * 111_320;
  const y = (q: GeoPoint) => q.lat * 110_540;
  const [px, py, ax, ay, bx, by] = [x(p), y(p), x(a), y(a), x(b), y(b)];
  const dx = bx - ax;
  const dy = by - ay;
  const lengthSq = dx * dx + dy * dy;

  if (lengthSq === 0) {
    return Math.hypot(px - ax, py - ay);
  }

  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / lengthSq));

  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}
