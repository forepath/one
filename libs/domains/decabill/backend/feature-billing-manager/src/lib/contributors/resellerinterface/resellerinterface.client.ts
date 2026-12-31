import { createHash } from 'node:crypto';
import { resolveNs } from 'node:dns/promises';

import type { ProvisioningCredentials } from '../../utils/provider-env-defaults.utils';
import { requireProviderCredentialValues } from '../../utils/provider-env-defaults.utils';
import { dsRecordOfKey } from '../shared/dnssec-key.utils';
import { parseRegistrarPrice, requestRegistrar } from '../shared/domain-registrar.http';
import {
  RegistrarError,
  type DomainRegistrarApi,
  type RegisterDomainInput,
  type RegistrarAvailability,
  type RegistrarContact,
  type RegistrarContacts,
  type RegistrarDomain,
  type RegistrarDomainStatus,
  type RegistrarDsRecord,
  type RegistrarTld,
  type TransferDomainInput,
} from '../shared/domain-registrar.types';

import {
  RESELLERINTERFACE_DEFAULT_TLDS,
  RESELLERINTERFACE_PROVIDER_ID,
  RESELLERINTERFACE_UNSUPPORTED_TLDS,
} from './resellerinterface.constants';

const LIVE_URL = 'https://core.resellerinterface.de';
const SANDBOX_URL = 'https://core-staging.resellerinterface.de';
const SESSION_MS = 15 * 60_000;
const PAGE_SIZE = 500;
const MAX_PAGES = 100;
const DAY_MS = 86_400_000;
const NOT_LOGGED_IN = 2100;
/** Codes that say nothing about the request itself: it was not executed. */
const NOT_EXECUTED = new Set([2006, 2104, 2206, 2209]);

type FormValue = string | number | boolean | readonly FormValue[] | { readonly [key: string]: FormValue | undefined };

interface RiAnswer {
  state?: number;
  stateName?: string;
  stateParam?: string;
  [key: string]: unknown;
}

interface RiDomain {
  domainID: number;
  domain: string;
  domainAce?: string;
  state?: string;
  subState?: string;
  cancellationDate?: string | null;
  transferLock?: boolean;
  whoisPrivacy?: boolean;
  nameserver?: Record<string, { nameserver?: string }[]>;
  dnssec?: Record<string, RiDnssec[]>;
}

interface RiDnssec {
  type?: string;
  dnskeyFlag?: number | string | null;
  dnskeyAlgorithm?: number | string | null;
  dsTag?: number | string | null;
  dsAlgorithm?: number | string | null;
  dsHash?: number | string | null;
  key?: string | null;
}

interface RiTldPrices {
  tld: string;
  products?: Record<string, { prices?: Record<string, { total?: { net?: string } }> }>;
}

/**
 * ResellerInterface (CoreAPI). Whether domains renew by themselves is one setting for the whole reseller account, which
 * is never changed: `renewal` of a domain says what applies, and a domain that must not renew is given an end date.
 */
export class ResellerInterfaceClient implements DomainRegistrarApi {
  private readonly sessions = new Map<string, { id: string; until: number }>();

  async listTlds(credentials: ProvisioningCredentials, tlds?: readonly string[]): Promise<RegistrarTld[]> {
    const result: RegistrarTld[] = [];

    for (const tld of tlds?.length ? tlds : RESELLERINTERFACE_DEFAULT_TLDS) {
      if (RESELLERINTERFACE_UNSUPPORTED_TLDS.has(tld)) continue;

      const prices = await this.call(credentials, 'prices/domains', { search: { tldExact: tld } });
      const row = asList<RiTldPrices>(prices['tld']).find((entry) => entry.tld.toLowerCase() === tld);

      if (!row) continue;

      const price = (product: string) => {
        const options = row.products?.[product]?.prices;

        return parseRegistrarPrice((options?.['12'] ?? options?.['any'])?.total?.net);
      };
      const feature = await this.featuresOf(tld, credentials);

      result.push({
        tld,
        prices: {
          currency: 'EUR',
          register: price('create'),
          renew: price('renew'),
          transfer: price('transfer'),
        },
        capabilities: {
          register: true,
          transferIn: true,
          contacts: true,
          nameservers: true,
          dnssec: feature['dnssecMode'] === 'DS' || feature['dnssecMode'] === 'DNSKEY',
          transferLock: isTrue(feature['transferLock']),
          privacy: isTrue(feature['whoisPrivacyAvailable']),
          authCode: true,
          autoRenewControl: true,
          renewal: isTrue(feature['explicitRenewals']) ? 'explicit' : 'automatic',
        },
        contactFields: [],
      });
    }

    return result;
  }

  async checkAvailability(name: string, credentials: ProvisioningCredentials): Promise<RegistrarAvailability> {
    const answer = await this.call(credentials, 'domain/check', { domain: [name] });
    const [entry] = asList<{ result?: string; premium?: unknown; premiumClass?: unknown }>(answer['results']);

    if (entry?.premium || entry?.premiumClass) return 'premium';

    switch (entry?.result) {
      case 'free':
        return 'available';
      case 'connect':
        return 'taken';
      case 'invalid':
      case 'syntax':
        return 'invalid';
      default:
        return 'unknown';
    }
  }

  async getDomain(name: string, credentials: ProvisioningCredentials): Promise<RegistrarDomain | null> {
    const found = await this.find(name, credentials);

    if (!found) return null;

    const [details, billing, dnssec] = await Promise.all([
      this.call(credentials, 'domain/details', { domain: found.domainID }),
      this.call(credentials, 'billing/listForRenewal', { days: 3650, search: { productName: name } }),
      this.call(credentials, 'domain/getDnssec', { domain: found.domainID }),
    ]);
    const domain = { ...found, ...(details['domain'] as Partial<RiDomain> | undefined) };
    const contract = asList<{ name?: string; productGroup?: string; expireDate?: string; renew?: unknown }>(
      billing['list'],
    ).find((entry) => entry.name?.toLowerCase() === name && (entry.productGroup ?? 'domain') === 'domain');
    const cancelled = parseDate(domain.cancellationDate);
    const expiresAt = parseDate(contract?.expireDate) ?? cancelled;
    const renews = isTrue(contract?.renew) && !cancelled;

    return {
      name,
      status: toStatus(domain, expiresAt),
      expiresAt,
      autoRenew: renews,
      // Without an end date and without renewal the account is set to renew by hand.
      renewal: contract && !renews && !cancelled ? 'explicit' : 'automatic',
      nameservers: (domain.nameserver?.['LIVE'] ?? []).flatMap(({ nameserver }) =>
        nameserver ? [nameserver.toLowerCase()] : [],
      ),
      ...(typeof domain.transferLock === 'boolean' ? { locked: domain.transferLock } : {}),
      ...(typeof domain.whoisPrivacy === 'boolean' ? { privacy: domain.whoisPrivacy } : {}),
      dsRecords: toDsRecords(name, dnssec, ['LIVE']),
    };
  }

  async listDomains(credentials: ProvisioningCredentials): Promise<RegistrarDomain[]> {
    const domains: RegistrarDomain[] = [];

    for (let page = 0; page < MAX_PAGES; page++) {
      const answer = await this.call(credentials, 'domain/list', {
        resellerID: 'OWN',
        offset: page * PAGE_SIZE,
        limit: PAGE_SIZE,
      });
      const rows = asList<RiDomain>(answer['list']);

      domains.push(
        ...rows.map((row) => ({
          name: (row.domainAce || row.domain).toLowerCase(),
          status: toStatus(row, null),
          expiresAt: null,
        })),
      );

      if (rows.length < PAGE_SIZE) break;
    }

    return domains;
  }

  async register(input: RegisterDomainInput, credentials: ProvisioningCredentials): Promise<RegistrarDomain> {
    await this.call(credentials, 'domain/create', {
      domain: input.name,
      handles: await this.createHandles(input.contacts, credentials),
      ...(input.nameservers?.length
        ? { redirectMode: 'external', nameserver: input.nameservers.map((nameserver) => ({ nameserver })) }
        : { redirectMode: 'unconfigured' }),
      whoisPrivacy: input.privacy === true,
      premiumOK: false,
      runtime: input.years * 12,
    });

    return (await this.lookAfterOrder(input.name, credentials)) ?? { name: input.name, status: 'pending_registration' };
  }

  async transferIn(input: TransferDomainInput, credentials: ProvisioningCredentials): Promise<RegistrarDomain> {
    const nameservers = await currentNameservers(input.name);

    await this.call(credentials, 'domain/transfer', {
      domain: input.name,
      handles: await this.createHandles(input.contacts, credentials),
      // The interface expects them; the current ones keep the domain working.
      ...(nameservers.length > 0
        ? { redirectMode: 'external', nameserver: nameservers.map((nameserver) => ({ nameserver })) }
        : { redirectMode: 'unconfigured' }),
      ...(input.authCode ? { authcode: input.authCode } : {}),
      premiumOK: false,
    });

    return { name: input.name, status: 'pending_transfer_in' };
  }

  async renew(name: string, currentExpiry: Date, credentials: ProvisioningCredentials): Promise<RegistrarDomain> {
    const domain = await this.getDomain(name, credentials);

    if (!domain) throw new RegistrarError('ResellerInterface: not found', 'refused', 'not_found');

    // The API has no protection of its own against renewing twice.
    if (domain.expiresAt && domain.expiresAt.getTime() - currentExpiry.getTime() > 180 * DAY_MS) {
      throw new RegistrarError('ResellerInterface: already renewed', 'refused', 'already_renewed');
    }

    await this.call(credentials, 'domain/renew', { domain: await this.idOf(name, credentials), runtime: 12 });

    return (await this.lookAfterOrder(name, credentials)) ?? { name, status: 'active' };
  }

  async setAutoRenew(name: string, enabled: boolean, credentials: ProvisioningCredentials): Promise<void> {
    const domain = await this.idOf(name, credentials);

    if (enabled) {
      await this.call(credentials, 'domain/undelete', { domain });

      return;
    }

    const expiresAt = (await this.getDomain(name, credentials))?.expiresAt;

    // Without a date the domain would be deleted at once.
    if (!expiresAt || expiresAt.getTime() < Date.now() + DAY_MS) {
      throw new RegistrarError('ResellerInterface: no end date', 'refused', 'rejected');
    }

    await this.call(credentials, 'domain/delete', { domain, date: expiresAt.toISOString().slice(0, 10) });
  }

  async setNameservers(name: string, nameservers: string[], credentials: ProvisioningCredentials): Promise<void> {
    await this.change(name, credentials, 'domain/setNameserver', {
      nameserver: nameservers.map((nameserver) => ({ nameserver })),
    });
  }

  async setContacts(name: string, contacts: RegistrarContacts, credentials: ProvisioningCredentials): Promise<void> {
    await this.change(
      name,
      credentials,
      'domain/setHandles',
      { handles: await this.createHandles(contacts, credentials) },
      { tradeOK: true },
    );
  }

  async setLock(name: string, locked: boolean, credentials: ProvisioningCredentials): Promise<void> {
    await this.change(name, credentials, 'domain/setStatus', { transferLock: locked });
  }

  async setPrivacy(name: string, enabled: boolean, credentials: ProvisioningCredentials): Promise<void> {
    await this.call(credentials, 'domain/update', {
      domain: await this.idOf(name, credentials),
      whoisPrivacy: enabled,
    });
  }

  async setDsRecords(name: string, records: RegistrarDsRecord[], credentials: ProvisioningCredentials): Promise<void> {
    // Some registries (.de) publish the key itself.
    const asKey = records.length > 0 && (await this.featuresOf(tldOf(name), credentials))['dnssecMode'] === 'DNSKEY';

    if (asKey && records.some((record) => !record.publicKey)) {
      throw new RegistrarError('ResellerInterface: public key missing', 'refused', 'not_supported');
    }

    await this.change(name, credentials, 'domain/setDnssec', {
      dnssec:
        records.length === 0
          ? [{ type: 'NONE' }]
          : records.map((record) =>
              asKey
                ? {
                    type: 'DNSKEY',
                    dnskeyFlag: 257,
                    dnskeyProtocol: 3,
                    dnskeyAlgorithm: record.algorithm,
                    key: record.publicKey,
                  }
                : {
                    type: 'DS',
                    dsTag: record.keyTag,
                    dsAlgorithm: record.algorithm,
                    dsHash: record.digestType,
                    key: record.digest,
                  },
            ),
    });
  }

  /** Keys of a zone hosted here; the interface keeps them with the domain. */
  async zoneKeys(name: string, credentials: ProvisioningCredentials): Promise<RegistrarDsRecord[]> {
    const domain = await this.idOf(name, credentials);
    const answer = await this.call(credentials, 'domain/getDnssec', { domain });

    return toDsRecords(name, answer, ['LIVE', 'PENDING', 'OPEN']);
  }

  async getAuthCode(name: string, credentials: ProvisioningCredentials): Promise<string> {
    const domain = await this.idOf(name, credentials);
    const shown = await this.call(credentials, 'domain/showAuthcode', { domain }).catch((error: unknown) => {
      if (error instanceof RegistrarError && error.outcome === 'refused') return null;

      throw error;
    });

    if (shown?.['authcode']) return String(shown['authcode']);

    const created = await this.call(credentials, 'domain/generateAuthcode', { domain, waitForResponse: true });

    return String(created['authcode'] ?? '');
  }

  async resendOwnerVerification(name: string, credentials: ProvisioningCredentials): Promise<void> {
    await this.call(credentials, 'domain/requestResendIrtpContactVerification', {
      domain: await this.idOf(name, credentials),
    });
  }

  async getBalance(credentials: ProvisioningCredentials): Promise<{ amount: number; currency: string } | null> {
    const answer = await this.call(credentials, 'payment/balance', {});
    const amount = Number(answer['availableBalance'] ?? answer['balance']);

    return Number.isFinite(amount) ? { amount, currency: 'EUR' } : null;
  }

  // Requests

  /** One call with a valid session; also used for DNS, which is part of the same API. */
  async call(credentials: ProvisioningCredentials, path: string, body: Record<string, FormValue>): Promise<RiAnswer> {
    const values = requireProviderCredentialValues(RESELLERINTERFACE_PROVIDER_ID, credentials);
    const username = values['RESELLERINTERFACE_USERNAME']?.trim() ?? '';
    const password = values['RESELLERINTERFACE_PASSWORD']?.trim() ?? '';

    if (!username || !password) {
      throw new RegistrarError('ResellerInterface is not configured', 'refused', 'credentials_rejected');
    }

    // The test system is a choice of the operator only; accounts of customers are always real ones.
    const base =
      !credentials.strict && process.env.RESELLERINTERFACE_SANDBOX?.trim() === 'true' ? SANDBOX_URL : LIVE_URL;
    const key = createHash('sha256').update(`${base}\n${username}\n${password}`).digest('hex');
    const session = await this.session(key, base, username, password);
    let answer = await this.post(base, path, body, session);

    if (answer.state === NOT_LOGGED_IN) {
      this.sessions.delete(key);
      answer = await this.post(base, path, body, await this.session(key, base, username, password));
    }

    return accepted(answer);
  }

  private async session(key: string, base: string, username: string, password: string): Promise<string> {
    const known = this.sessions.get(key);

    if (known && known.until > Date.now()) return known.id;

    const answer = accepted(await this.post(base, 'reseller/login', { username, password }));
    const id = String(answer['coreSID'] ?? '');

    if (!/^[\w,-]{8,256}$/.test(id)) {
      throw new RegistrarError('ResellerInterface: no session', 'not_sent', 'unreachable');
    }

    for (const [entry, { until }] of this.sessions) if (until <= Date.now()) this.sessions.delete(entry);

    this.sessions.set(key, { id, until: Date.now() + SESSION_MS });

    return id;
  }

  private async post(base: string, path: string, body: Record<string, FormValue>, session?: string): Promise<RiAnswer> {
    const { status, data } = await requestRegistrar<RiAnswer>('ResellerInterface', {
      method: 'POST',
      url: `${base}/${path}`,
      data: toForm(body).toString(),
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        ...(session ? { Cookie: `coreSID=${session}` } : {}),
      },
    });

    if (status === 401 || status === 403) {
      throw new RegistrarError('ResellerInterface: access denied', 'refused', 'ip_not_allowed');
    }

    if (typeof data !== 'object' || data === null || data.state === undefined) {
      throw new RegistrarError('ResellerInterface: unexpected answer', 'unknown', 'unreachable');
    }

    return { ...data, state: Number(data.state) };
  }

  /** `set…` only notes a change, `domain/update` carries it out. */
  private async change(
    name: string,
    credentials: ProvisioningCredentials,
    path: string,
    body: Record<string, FormValue>,
    update: Record<string, FormValue> = {},
  ): Promise<void> {
    const domain = await this.idOf(name, credentials);

    await this.call(credentials, path, { domain, ...body });

    if (path !== 'domain/setStatus') await this.call(credentials, 'domain/update', { domain, ...update });
  }

  private async featuresOf(tld: string, credentials: ProvisioningCredentials): Promise<Record<string, unknown>> {
    const { tldInfo } = (await this.call(credentials, 'tld/details', { tld })) as {
      tldInfo?: { settings?: { feature?: Record<string, unknown> } };
    };

    return tldInfo?.settings?.feature ?? {};
  }

  private async find(name: string, credentials: ProvisioningCredentials): Promise<RiDomain | null> {
    const dot = name.indexOf('.');
    const answer = await this.call(credentials, 'domain/list', {
      resellerID: 'OWN',
      search: { sldACE: name.slice(0, dot) },
      limit: PAGE_SIZE,
    });

    return (
      asList<RiDomain>(answer['list']).find((entry) => (entry.domainAce || entry.domain).toLowerCase() === name) ?? null
    );
  }

  private async idOf(name: string, credentials: ProvisioningCredentials): Promise<number> {
    const domain = await this.find(name, credentials);

    if (!domain) throw new RegistrarError('ResellerInterface: not found', 'refused', 'not_found');

    return domain.domainID;
  }

  private async createHandles(contacts: RegistrarContacts, credentials: ProvisioningCredentials) {
    const names = new Map<RegistrarContact, string>();
    const handleOf = async (contact: RegistrarContact): Promise<string> => {
      const known = names.get(contact);

      if (known) return known;

      const answer = await this.call(credentials, 'handle/create', {
        type: contact.type === 'organization' ? 'org' : 'person',
        ...(contact.organization ? { company: contact.organization } : {}),
        firstname: contact.firstName,
        lastname: contact.lastName,
        street: contact.street,
        postcode: contact.postalCode,
        city: contact.city,
        country: contact.countryCode,
        telephone: contact.phone,
        email: contact.email,
        ...(contact.state ? { additionalParams: { state: contact.state } } : {}),
        useExisting: true,
      });
      const handle = String(answer['handleName'] ?? '');

      if (!handle) throw new RegistrarError('ResellerInterface: no handle', 'refused', 'invalid_contact');

      names.set(contact, handle);

      return handle;
    };

    return {
      owner: await handleOf(contacts.owner),
      admin: await handleOf(contacts.admin ?? contacts.owner),
      tech: await handleOf(contacts.tech ?? contacts.owner),
      zone: await handleOf(contacts.tech ?? contacts.owner),
    };
  }

  /** Reads the result; when that fails, the order itself was still accepted. */
  private async lookAfterOrder(name: string, credentials: ProvisioningCredentials): Promise<RegistrarDomain | null> {
    try {
      return await this.getDomain(name, credentials);
    } catch {
      return null;
    }
  }
}

function accepted(answer: RiAnswer): RiAnswer {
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

function toStatus(domain: RiDomain, expiresAt: Date | null): RegistrarDomainStatus {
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
function parseDate(value: unknown): Date | null {
  const raw = typeof value === 'string' ? value.trim() : '';
  const german = /^(\d{2})\.(\d{2})\.(\d{4})$/.exec(raw);
  const iso = german ? `${german[3]}-${german[2]}-${german[1]}` : raw.replace(' ', 'T');
  const date = iso ? new Date(iso.length > 10 && !/[zZ]|[+-]\d\d:?\d\d$/.test(iso) ? `${iso}Z` : iso) : null;

  return date && date.getTime() > 0 ? date : null;
}

/** PHP style form fields: `search[tldExact]=de`, `domain[0]=example.de`. */
function toForm(body: Record<string, FormValue>): URLSearchParams {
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

function asList<T>(value: unknown): T[] {
  if (Array.isArray(value)) return value as T[];

  return value && typeof value === 'object' ? (Object.values(value) as T[]) : [];
}

function isTrue(value: unknown): boolean {
  return value === true || value === 1 || value === '1' || value === 'true';
}

function tldOf(name: string): string {
  return name.slice(name.indexOf('.') + 1);
}

function toDsRecords(name: string, answer: RiAnswer, states: string[]): RegistrarDsRecord[] {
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
async function currentNameservers(name: string): Promise<string[]> {
  try {
    return (await resolveNs(name)).map((host) => host.toLowerCase()).sort();
  } catch (error) {
    if (['ENOTFOUND', 'ENODATA'].includes((error as NodeJS.ErrnoException).code ?? '')) return [];

    throw new RegistrarError('The nameservers of the domain cannot be read', 'not_sent', 'unreachable');
  }
}
