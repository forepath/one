import { RESOURCE_SECTIONS, type ResourceSection } from '../../constants/docker-resources.constants';
import { record } from '../json.utils';

/** Splits the command output into its sections (unknown markers are ignored). */
export function splitResourceSections(raw: string): Partial<Record<ResourceSection, string>> {
  const sections: Partial<Record<ResourceSection, string>> = {};
  let current: ResourceSection | null = null;
  let buffer: string[] = [];
  const flush = (): void => {
    if (current) sections[current] = buffer.join('\n');
  };

  for (const line of raw.replace(/\r\n/g, '\n').split('\n')) {
    const marker = /^@@([a-z]+)$/.exec(line.trim());

    if (marker && (RESOURCE_SECTIONS as readonly string[]).includes(marker[1])) {
      flush();
      current = marker[1] as ResourceSection;
      buffer = [];
      continue;
    }

    buffer.push(line);
  }

  flush();

  return sections;
}

export function parseNdjson(raw: string | undefined): Array<Record<string, unknown>> {
  return (raw ?? '')
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
    .flatMap((line) => {
      try {
        const parsed = JSON.parse(line) as unknown;

        return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
          ? [parsed as Record<string, unknown>]
          : [];
      } catch {
        return [];
      }
    });
}

export function parseJsonArray(raw: string | undefined): Array<Record<string, unknown>> {
  try {
    const parsed = JSON.parse((raw ?? '').trim() || '[]') as unknown;

    return Array.isArray(parsed)
      ? parsed.filter((entry): entry is Record<string, unknown> => !!entry && typeof entry === 'object')
      : [];
  } catch {
    return [];
  }
}

/** `188MB`, `1.2GiB`, `512kB` → bytes (Docker prints decimal units). */
export function parseByteSize(raw: unknown): number | null {
  if (typeof raw !== 'string') return null;

  const match = raw.trim().match(/^([\d.]+)\s*([KMGTP]?i?B)?$/i);

  if (!match) return null;

  const value = Number.parseFloat(match[1]);
  const factors: Record<string, number> = {
    B: 1,
    KB: 1000,
    MB: 1000 ** 2,
    GB: 1000 ** 3,
    TB: 1000 ** 4,
    PB: 1000 ** 5,
    KIB: 1024,
    MIB: 1024 ** 2,
    GIB: 1024 ** 3,
    TIB: 1024 ** 4,
  };

  return Number.isFinite(value) ? value * (factors[(match[2] ?? 'B').toUpperCase()] ?? 1) : null;
}

export function parsePercent(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) return value;

  if (typeof value !== 'string') return null;

  const n = Number.parseFloat(value.replace('%', '').trim());

  return Number.isFinite(n) ? n : null;
}

export function count(value: unknown): number | null {
  const parsed = Number.parseInt(String(value ?? ''), 10);

  return Number.isFinite(parsed) ? parsed : null;
}

export function splitPair(raw: unknown): [number | null, number | null] {
  const parts = String(raw ?? '')
    .split('/')
    .map((part) => part.trim());

  return [parts[0] ? parseByteSize(parts[0]) : null, parts[1] ? parseByteSize(parts[1]) : null];
}

export function str(value: unknown): string | null {
  return typeof value === 'string' && value.trim() ? value.trim() : null;
}

export function labelsOf(value: unknown): Record<string, string> {
  const result: Record<string, string> = {};

  for (const [key, label] of Object.entries(record(value))) {
    if (typeof label === 'string') result[key] = label;
  }

  return result;
}
