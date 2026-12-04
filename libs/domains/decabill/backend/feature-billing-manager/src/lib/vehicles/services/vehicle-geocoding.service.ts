import { createHash } from 'crypto';

import { BadRequestException, Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import { DataSource } from 'typeorm';

import type { GeocodeResultDto, VehicleMapConfigResponseDto } from '../dto/vehicle.dto';
import { isValidLatitude, isValidLongitude, roundCoordinate } from '../utils/geo.util';

const DEFAULT_GEOCODER_URL = 'https://nominatim.openstreetmap.org';
const DEFAULT_TILE_URL = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
const DEFAULT_ATTRIBUTION = '© OpenStreetMap contributors';
const CACHE_TTL_DAYS = 30;
const REQUEST_TIMEOUT_MS = 8_000;
const MAX_RESPONSE_BYTES = 512 * 1024;
const MAX_RESULTS = 8;

/**
 * Geocoding through a Nominatim server (OpenStreetMap), proxied by the backend so browsers never talk to it directly
 * and the usage policy is kept: one request per second per instance, an identifying User-Agent, results cached for 30
 * days, searches only on explicit request (no autocomplete). `BILLING_GEOCODING_ENABLED=false` switches it off
 * (coordinates are then picked on the map); `BILLING_GEOCODING_URL` points to a self-hosted instance.
 */
@Injectable()
export class VehicleGeocodingService {
  private readonly logger = new Logger(VehicleGeocodingService.name);
  private queue: Promise<void> = Promise.resolve();
  private lastRequestAt = 0;

  constructor(private readonly dataSource: DataSource) {}

  isEnabled(): boolean {
    return (process.env.BILLING_GEOCODING_ENABLED ?? 'true').trim().toLowerCase() !== 'false';
  }

  mapConfig(): VehicleMapConfigResponseDto {
    const tileUrl = process.env.BILLING_MAP_TILE_URL?.trim() || DEFAULT_TILE_URL;

    return {
      tileUrl: /^https:\/\/[^\s"'<>]+$/.test(tileUrl) ? tileUrl : DEFAULT_TILE_URL,
      attribution: (process.env.BILLING_MAP_ATTRIBUTION?.trim() || DEFAULT_ATTRIBUTION).slice(0, 300),
      maxZoom: 19,
      geocodingEnabled: this.isEnabled(),
    };
  }

  async search(query: string, lang?: string): Promise<GeocodeResultDto[]> {
    const q = query.trim();

    if (q.length < 3) {
      throw new BadRequestException('Enter at least three characters');
    }

    return await this.cached(`search|${lang ?? ''}|${q.toLowerCase()}`, async () => {
      const params = new URLSearchParams({ q, format: 'jsonv2', limit: String(MAX_RESULTS), addressdetails: '0' });

      if (lang) {
        params.set('accept-language', lang);
      }

      const body = await this.request(`/search?${params.toString()}`);

      return Array.isArray(body) ? body.map((row) => toResult(row)).filter((r): r is GeocodeResultDto => !!r) : [];
    });
  }

  async reverse(lat: number, lon: number, lang?: string): Promise<GeocodeResultDto | null> {
    if (!isValidLatitude(lat) || !isValidLongitude(lon)) {
      throw new BadRequestException('Invalid coordinates');
    }

    // ~11 m grid: neighbouring clicks share a cache entry.
    const rlat = Math.round(lat * 10_000) / 10_000;
    const rlon = Math.round(lon * 10_000) / 10_000;
    const results = await this.cached(`reverse|${lang ?? ''}|${rlat}|${rlon}`, async () => {
      const params = new URLSearchParams({ lat: String(rlat), lon: String(rlon), format: 'jsonv2', zoom: '18' });

      if (lang) {
        params.set('accept-language', lang);
      }

      const body = await this.request(`/reverse?${params.toString()}`);
      const result = toResult(body);

      return result ? [{ ...result, lat: roundCoordinate(lat), lon: roundCoordinate(lon) }] : [];
    });

    return results[0] ?? null;
  }

  private async cached(key: string, load: () => Promise<GeocodeResultDto[]>): Promise<GeocodeResultDto[]> {
    if (!this.isEnabled()) {
      throw new ServiceUnavailableException('Geocoding is disabled; pick the location on the map');
    }

    const cacheKey = createHash('sha256').update(key).digest('hex');
    const rows: Array<{ result: GeocodeResultDto[] }> = await this.dataSource.query(
      `SELECT result FROM billing_geocode_cache WHERE cache_key = $1 AND created_at > now() - ($2 || ' days')::interval`,
      [cacheKey, String(CACHE_TTL_DAYS)],
    );

    if (rows.length > 0) {
      return rows[0].result;
    }

    const result = await load();

    await this.dataSource.query(
      `INSERT INTO billing_geocode_cache (cache_key, result, created_at) VALUES ($1, $2, now())
       ON CONFLICT (cache_key) DO UPDATE SET result = EXCLUDED.result, created_at = now()`,
      [cacheKey, JSON.stringify(result)],
    );

    return result;
  }

  /** Serialized requests, at most one per second (Nominatim usage policy). */
  private async request(path: string): Promise<unknown> {
    const run = this.queue.then(async () => {
      const wait = this.lastRequestAt + 1_000 - Date.now();

      if (wait > 0) {
        await new Promise((resolve) => setTimeout(resolve, wait));
      }

      this.lastRequestAt = Date.now();
    });

    this.queue = run.catch(() => undefined);
    await run;

    const base = (process.env.BILLING_GEOCODING_URL?.trim() || DEFAULT_GEOCODER_URL).replace(/\/+$/, '');
    const email = process.env.BILLING_GEOCODING_EMAIL?.trim();
    const url = `${base}${path}${email ? `&email=${encodeURIComponent(email)}` : ''}`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

    try {
      const response = await fetch(url, {
        headers: {
          'User-Agent': process.env.BILLING_GEOCODING_USER_AGENT?.trim() || 'Decabill-Fleet/1.0 (self-hosted)',
          Accept: 'application/json',
        },
        redirect: 'error',
        signal: controller.signal,
      });

      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
      }

      const text = await response.text();

      if (text.length > MAX_RESPONSE_BYTES) {
        throw new Error('Response too large');
      }

      return JSON.parse(text);
    } catch (error) {
      this.logger.warn(`Geocoding request failed: ${(error as Error).message}`);

      throw new ServiceUnavailableException('The geocoding service is not reachable; pick the location on the map');
    } finally {
      clearTimeout(timer);
    }
  }
}

function toResult(value: unknown): GeocodeResultDto | null {
  if (!value || typeof value !== 'object') {
    return null;
  }

  const row = value as Record<string, unknown>;
  const lat = Number(row['lat']);
  const lon = Number(row['lon']);
  const label = typeof row['display_name'] === 'string' ? row['display_name'] : null;

  if (!label || !isValidLatitude(lat) || !isValidLongitude(lon)) {
    return null;
  }

  return {
    label: label.slice(0, 512),
    lat: roundCoordinate(lat),
    lon: roundCoordinate(lon),
    type: typeof row['type'] === 'string' ? row['type'].slice(0, 64) : null,
  };
}
