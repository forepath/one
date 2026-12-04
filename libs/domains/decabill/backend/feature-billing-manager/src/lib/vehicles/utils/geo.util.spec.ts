import { haversineMeters, isValidLatitude, isValidLongitude, simplifyTrack, trackLengthMeters } from './geo.util';

describe('geo utils', () => {
  it('validates coordinates', () => {
    expect(isValidLatitude(48.1)).toBe(true);
    expect(isValidLatitude(91)).toBe(false);
    expect(isValidLongitude(-180)).toBe(true);
    expect(isValidLongitude(Number.NaN)).toBe(false);
  });

  it('computes great-circle distances (Munich → Berlin ≈ 504 km)', () => {
    const km = haversineMeters({ lat: 48.1374, lon: 11.5755 }, { lat: 52.52, lon: 13.405 }) / 1000;

    expect(km).toBeGreaterThan(500);
    expect(km).toBeLessThan(510);
  });

  it('sums track lengths and simplifies straight segments', () => {
    const line = Array.from({ length: 101 }, (_, i) => ({ lat: 48 + i * 0.001, lon: 11 }));

    expect(trackLengthMeters(line)).toBeGreaterThan(11_000);
    expect(simplifyTrack(line, 5)).toHaveLength(2);
    expect(simplifyTrack([{ lat: 1, lon: 1 }], 5)).toHaveLength(1);
  });
});
