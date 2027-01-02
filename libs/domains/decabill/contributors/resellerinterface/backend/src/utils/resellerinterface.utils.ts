import { resolveNs } from 'node:dns/promises';

import {
  dsRecordOfKey,
  type RegistrarDomainStatus,
  type RegistrarDsRecord,
  RegistrarError,
} from '@forepath/decabill/backend/util-contributor-host';

import type { FormValue, RiAnswer, RiDnssec, RiDomain } from '../types/resellerinterface.types';

/** Codes that say nothing about the request itself: it was not executed. */
const NOT_EXECUTED = new Set([2006, 2104, 2206, 2209]);

export function accepted(answer: RiAnswer): RiAnswer {
  const code = Number(answer.state);

  if (code >= 1000 && code < 2000) return answer;

  const about = `${answer.stateName ?? ''} ${answer.stateParam ?? ''}`;

  if (NOT_EXECUTED.has(code)) throw new RegistrarError(`ResellerInterface: busy (${code})`, 'not_sent', 'rate_limited');

  if ([2100, 2101, 2102, 2103, 2105, 2200, 2207].includes(code)) {
    throw new RegistrarError(
      `ResellerInterface: access denied (${code})`,
      'refused',
      /\bip\b/i.test(about) ? 'ip_not_allowed' : 'credentials_rejected',
    );
  }

  if (code === 2401) throw new RegistrarError('ResellerInterface: balance too low', 'refused', 'insufficient_balance');

  if (code === 2002) throw new RegistrarError('ResellerInterface: not found', 'refused', 'not_found');

  if (code === 2001) throw new RegistrarError('ResellerInterface: exists already', 'refused', 'unavailable');

  if (code === 2210) throw new RegistrarError('ResellerInterface: locked', 'refused', 'locked');

  if (/auth.?code/i.test(about)) {
    throw new RegistrarError('ResellerInterface: wrong transfer code', 'refused', 'invalid_auth_code');
  }

  if (/handle|telephone|postcode|street|city|country|email|name\b/i.test(answer.stateParam ?? '')) {
    throw new RegistrarError('ResellerInterface: contact refused', 'refused', 'invalid_contact');
  }

  throw new RegistrarError(`ResellerInterface: refused (${code})`, 'refused', 'rejected');
}

export function toStatus(domain: RiDomain, expiresAt: Date | null): RegistrarDomainStatus {
  switch (domain.state) {
    case 'OPEN':
    case 'PREORDER':
      return /TRANSFER/.test(domain.subState ?? '') ? 'pending_transfer_in' : 'pending_registration';
    case 'PENDING':
      if (/TRANSFER/.test(domain.subState ?? '')) return 'pending_transfer_in';

      return /REG/.test(domain.subState ?? '') ? 'pending_registration' : 'active';
    case 'FAILED':
      return 'failed';
    case 'INACTIVE':
      return 'transferred_away';
    default:
      return expiresAt && expiresAt.getTime() < Date.now() ? 'expired' : 'active';
  }
}

/** `02.09.2019`, `2019-09-02` or `2019-09-02 12:00:00`, in UTC. */
export function parseDate(value: unknown): Date | null {
  const raw = typeof value === 'string' ? value.trim() : '';
  const german = /^(\d{2})\.(\d{2})\.(\d{4})$/.exec(raw);
  const iso = german ? `${german[3]}-${german[2]}-${german[1]}` : raw.replace(' ', 'T');
  const date = iso ? new Date(iso.length > 10 && !/[zZ]|[+-]\d\d:?\d\d$/.test(iso) ? `${iso}Z` : iso) : null;

  return date && date.getTime() > 0 ? date : null;
}

/** PHP style form fields: `search[tldExact]=de`, `domain[0]=example.de`. */
export function toForm(body: Record<string, FormValue>): URLSearchParams {
  const form = new URLSearchParams();
  const add = (key: string, value: FormValue | undefined): void => {
    if (value === undefined) return;

    if (typeof value === 'object') {
      for (const [name, entry] of Object.entries(value)) add(`${key}[${name}]`, entry as FormValue);
    } else {
      form.append(key, typeof value === 'boolean' ? (value ? '1' : '0') : String(value));
    }
  };

  for (const [key, value] of Object.entries(body)) add(key, value);

  return form;
}

export function asList<T>(value: unknown): T[] {
  if (Array.isArray(value)) return value as T[];

  return value && typeof value === 'object' ? (Object.values(value) as T[]) : [];
}

export function isTrue(value: unknown): boolean {
  return value === true || value === 1 || value === '1' || value === 'true';
}

export function tldOf(name: string): string {
  return name.slice(name.indexOf('.') + 1);
}

export function toDsRecords(name: string, answer: RiAnswer, states: string[]): RegistrarDsRecord[] {
  const byState = (answer['dnssec'] ?? {}) as Record<string, unknown>;

  return states
    .flatMap((state) => asList<RiDnssec>(byState[state]))
    .flatMap((entry) => {
      const key = String(entry.key ?? '');

      if (entry.type === 'DNSKEY') {
        return key && Number(entry.dnskeyFlag) === 257 ? [dsRecordOfKey(name, Number(entry.dnskeyAlgorithm), key)] : [];
      }

      return entry.type === 'DS'
        ? [
            {
              keyTag: Number(entry.dsTag),
              algorithm: Number(entry.dsAlgorithm),
              digestType: Number(entry.dsHash),
              digest: key.toUpperCase(),
            },
          ]
        : [];
    });
}

/** A transfer needs them; going on without would take a working domain offline. */
export async function currentNameservers(name: string): Promise<string[]> {
  try {
    return (await resolveNs(name)).map((host) => host.toLowerCase()).sort();
  } catch (error) {
    if (['ENOTFOUND', 'ENODATA'].includes((error as NodeJS.ErrnoException).code ?? '')) return [];

    throw new RegistrarError('The nameservers of the domain cannot be read', 'not_sent', 'unreachable');
  }
}
