import { BadRequestException } from '@nestjs/common';

import { parseGpxTrack } from './gpx.util';

const gpx = (points: string) =>
  `<?xml version="1.0" encoding="UTF-8"?><gpx version="1.1" xmlns="http://www.topografix.com/GPX/1/1"><trk><trkseg>${points}</trkseg></trk></gpx>`;

describe('parseGpxTrack', () => {
  it('reads timed track points sorted by time without duplicates', () => {
    const points = parseGpxTrack(
      gpx(`
        <trkpt lat="48.2" lon="11.6"><time>2026-06-01T08:10:00Z</time><speed>10</speed></trkpt>
        <trkpt lat="48.1" lon="11.5"><time>2026-06-01T08:00:00Z</time></trkpt>
        <trkpt lat="48.1" lon="11.5"><time>2026-06-01T08:00:00Z</time></trkpt>
        <trkpt lat="999" lon="11.5"><time>2026-06-01T08:05:00Z</time></trkpt>
        <trkpt lat="48.15" lon="11.55"></trkpt>`),
    );

    expect(points.map((p) => p.recordedAt.toISOString())).toEqual([
      '2026-06-01T08:00:00.000Z',
      '2026-06-01T08:10:00.000Z',
    ]);
    expect(points[1].speedKmh).toBe(36);
  });

  it('falls back to route points', () => {
    const points = parseGpxTrack(
      `<gpx><rte><rtept lat="1" lon="1"><time>2026-01-01T00:00:00Z</time></rtept><rtept lat="1.1" lon="1"><time>2026-01-01T00:05:00Z</time></rtept></rte></gpx>`,
    );

    expect(points).toHaveLength(2);
  });

  it('rejects DTDs / entities (XXE), other roots and tracks without two timed points', () => {
    expect(() =>
      parseGpxTrack(`<?xml version="1.0"?><!DOCTYPE gpx [<!ENTITY x SYSTEM "file:///etc/passwd">]><gpx>&x;</gpx>`),
    ).toThrow(BadRequestException);
    expect(() => parseGpxTrack('<kml></kml>')).toThrow('root element must be <gpx>');
    expect(() => parseGpxTrack(gpx('<trkpt lat="1" lon="1"><time>2026-01-01T00:00:00Z</time></trkpt>'))).toThrow(
      'at least two track points',
    );
  });
});
