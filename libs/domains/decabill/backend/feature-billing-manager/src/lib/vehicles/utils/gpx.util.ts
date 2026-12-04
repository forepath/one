import { BadRequestException } from '@nestjs/common';

import {
  attributeOf,
  children,
  child,
  parseXml,
  textAt,
  type XmlElement,
} from '../../accounting/bank-import/parsers/safe-xml';
import { VEHICLE_MAX_TRACK_POINTS } from '../constants/vehicle.constants';

import { isValidLatitude, isValidLongitude, roundCoordinate } from './geo.util';

export interface GpxPoint {
  lat: number;
  lon: number;
  recordedAt: Date;
  speedKmh?: number | null;
}

/**
 * Parses the track points of a GPX 1.0 / 1.1 file (`trk/trkseg/trkpt`, else `rte/rtept`) with the hardened XML
 * parser (no DTD / external entities). Points need a timestamp; they are returned sorted by time without duplicates.
 */
export function parseGpxTrack(content: Buffer | string): GpxPoint[] {
  const text = typeof content === 'string' ? content : content.toString('utf8');
  let root: XmlElement;

  try {
    root = parseXml(text.replace(/^\uFEFF/, ''), { maxDepth: 16, maxElements: VEHICLE_MAX_TRACK_POINTS * 8 });
  } catch (error) {
    throw new BadRequestException(`Invalid GPX file: ${(error as Error).message}`);
  }

  if (root.name !== 'gpx') {
    throw new BadRequestException('Invalid GPX file: root element must be <gpx>');
  }

  const raw: XmlElement[] = [];

  for (const track of children(root, 'trk')) {
    for (const segment of children(track, 'trkseg')) {
      raw.push(...children(segment, 'trkpt'));
    }
  }

  if (raw.length === 0) {
    for (const route of children(root, 'rte')) {
      raw.push(...children(route, 'rtept'));
    }
  }

  if (raw.length > VEHICLE_MAX_TRACK_POINTS) {
    throw new BadRequestException(`GPX file has more than ${VEHICLE_MAX_TRACK_POINTS} points`);
  }

  const byTime = new Map<number, GpxPoint>();

  for (const element of raw) {
    const lat = Number(attributeOf(element, 'lat'));
    const lon = Number(attributeOf(element, 'lon'));
    const time = textAt(element, 'time');
    const recordedAt = time ? new Date(time) : null;

    if (!isValidLatitude(lat) || !isValidLongitude(lon) || !recordedAt || Number.isNaN(recordedAt.getTime())) {
      continue;
    }

    const speed = Number(textAt(element, 'speed') ?? textAt(child(element, 'extensions'), 'speed') ?? NaN);

    byTime.set(recordedAt.getTime(), {
      lat: roundCoordinate(lat),
      lon: roundCoordinate(lon),
      recordedAt,
      // GPX speeds are metres per second.
      speedKmh: Number.isFinite(speed) && speed >= 0 ? Math.round(speed * 36) / 10 : null,
    });
  }

  const points = [...byTime.values()].sort((a, b) => a.recordedAt.getTime() - b.recordedAt.getTime());

  if (points.length < 2) {
    throw new BadRequestException('GPX file needs at least two track points with a timestamp');
  }

  return points;
}
