import { createHmac, randomUUID } from 'node:crypto';

import type { Method } from 'axios';

import type { ProvisioningCredentials } from '../../utils/provider-env-defaults.utils';
import { requireProviderCredentialValues } from '../../utils/provider-env-defaults.utils';
import { parseRegistrarPrice, RegistrarQueue, requestRegistrar, splitPhone } from '../shared/domain-registrar.http';
import {
  RegistrarError,
  type DomainRegistrarApi,
  type RegisterDomainInput,
  type RegistrarAvailability,
  type RegistrarCapabilities,
  type RegistrarContact,
  type RegistrarContacts,
  type RegistrarDomain,
  type RegistrarDsRecord,
  type RegistrarTld,
  type TransferDomainInput,
} from '../shared/domain-registrar.types';

import {
  DYNADOT_DS_ALGORITHMS,
  DYNADOT_DS_DIGESTS,
  DYNADOT_NAMESERVERS,
  DYNADOT_PROVIDER_ID,
  DYNADOT_UNSUPPORTED_TLDS,
} from './dynadot.constants';

const LIVE_URL = 'https://api.dynadot.com';
const SANDBOX_URL = 'https://api-sandbox.dynadot.com';
const PREFIX = '/restful/v2';
const PAGE_SIZE = 100;
const MAX_PAGES = 200;
const CAPABILITIES: RegistrarCapabilities = {
  register: true,
  transferIn: true,
  contacts: true,
  nameservers: true,
  dnssec: true,
  transferLock: true,
  privacy: true,
  authCode: true,
  autoRenewControl: true,
  renewal: 'explicit',
};

interface DynadotDomainInfo {
  domain_name: string;
  expiration_date?: number | string;
  locked?: string;
  disabled?: string;
  hold?: string;
  registrant_unverified?: string;
  privacy?: string;
  renew_option?: string;
  status?: string;
}

interface DynadotTldPrice {
  tld: string;
  all_years_register_price?: unknown[];
  all_years_renew_price?: unknown[];
  transfer_price?: unknown;
  support_privacy?: string;
  min_duration?: number;
  restriction?: string;
}

interface DynadotEnvelope {
  code?: number | string;
  message?: string;
  data?: Record<string, unknown>;
}

/** Dynadot RESTful API v2. An account may only have one request at a time. */
export class DynadotClient implements DomainRegistrarApi {
  private readonly queue = new RegistrarQueue(200);

  async listTlds(credentials: ProvisioningCredentials, tlds?: readonly string[]): Promise<RegistrarTld[]> {
    const result: RegistrarTld[] = [];

    for (let page = 1; page <= MAX_PAGES; page++) {
      const data = await this.request(credentials, 'GET', '/domains/get_tld_price', {
        params: {
          currency: 'usd',
          page: String(page),
          page_size: String(PAGE_SIZE),
          ...(tlds?.length ? { tlds: tlds.join(',') } : {}),
        },
      });
      const rows = asList<DynadotTldPrice>(data['tld_price_list']);

      for (const row of rows) {
        const tld = String(row.tld).toLowerCase().replace(/^\./, '');

        if (DYNADOT_UNSUPPORTED_TLDS.has(tld) || (row.min_duration ?? 1) > 1) continue;

        if (tlds?.length && !tlds.includes(tld)) continue;

        result.push({
          tld,
          prices: {
            currency: 'USD',
            register: parseRegistrarPrice(row.all_years_register_price?.[0]),
            renew: parseRegistrarPrice(row.all_years_renew_price?.[0]),
            transfer: parseRegistrarPrice(row.transfer_price),
          },
          capabilities: { ...CAPABILITIES, privacy: isYes(row.support_privacy) },
          contactFields: [],
        });
      }

      if (rows.length < PAGE_SIZE) break;
    }

    return result;
  }

  async checkAvailability(name: string, credentials: ProvisioningCredentials): Promise<RegistrarAvailability> {
    const data = await this.request(credentials, 'GET', `/domains/${name}/search`, { params: { show_price: 'true' } });

    if (isYes(data['premium'])) return 'premium';

    if (isYes(data['available'])) return 'available';

    return data['available'] === undefined ? 'unknown' : 'taken';
  }

  async getDomain(name: string, credentials: ProvisioningCredentials): Promise<RegistrarDomain | null> {
    let info: DynadotDomainInfo | undefined;

    try {
      const data = await this.request(credentials, 'GET', `/domains/${name}`);

      info = (Array.isArray(data['domain_info']) ? data['domain_info'][0] : data['domain_info']) as DynadotDomainInfo;
    } catch (error) {
      if (!(error instanceof RegistrarError) || error.code !== 'not_found') throw error;
    }

    if (!info?.domain_name) return await this.pendingTransfer(name, credentials);

    const domain = toDomain(info);

    if (domain.status === 'transferred_away') return domain;

    const nameservers = await this.request(credentials, 'GET', `/domains/${name}/nameservers`);
    const dnssec = await this.request(credentials, 'GET', `/domains/${name}/dnssec`);

    return {
      ...domain,
      nameservers:
        String(nameservers['glue_type'] ?? '').toLowerCase() === 'dns'
          ? [...DYNADOT_NAMESERVERS]
          : asList<{ server_name?: string }>(nameservers['nameserver_list']).flatMap(({ server_name }) =>
              server_name ? [server_name.toLowerCase()] : [],
            ),
      dsRecords: asList<Record<string, unknown>>(dnssec['dnssec_info_list']).map((entry) => ({
        keyTag: Number(entry['key_tag']),
        algorithm: numberInParentheses(entry['algorithm']),
        digestType: numberInParentheses(entry['digest_type']),
        digest: String(entry['digest'] ?? '').toUpperCase(),
      })),
    };
  }

  async listDomains(credentials: ProvisioningCredentials): Promise<RegistrarDomain[]> {
    const domains: RegistrarDomain[] = [];

    for (let page = 1; page <= MAX_PAGES; page++) {
      const data = await this.request(credentials, 'GET', '/domains', {
        params: { page: String(page), page_size: String(PAGE_SIZE) },
      });
      const rows = asList<DynadotDomainInfo>(data['domain_info_list']);

      domains.push(...rows.filter((row) => row.domain_name).map(toDomain));

      if (!isYes((data['pagination_result'] as { has_next_page?: string } | undefined)?.has_next_page)) break;
    }

    return domains;
  }

  async register(input: RegisterDomainInput, credentials: ProvisioningCredentials): Promise<RegistrarDomain> {
    const data = await this.request(credentials, 'POST', `/domains/${input.name}/register`, {
      body: {
        currency: 'usd',
        register_premium: false,
        domain: {
          duration: input.years,
          ...toContacts(input.contacts),
          ...(input.nameservers?.length ? { name_server_list: input.nameservers } : {}),
          privacy: input.privacy ? 'full' : 'off',
        },
      },
    });

    return { name: input.name, status: 'active', expiresAt: toDate(data['expiration_date']) };
  }

  async transferIn(input: TransferDomainInput, credentials: ProvisioningCredentials): Promise<RegistrarDomain> {
    await this.request(credentials, 'POST', `/domains/${input.name}/transfer_in`, {
      body: {
        currency: 'usd',
        transfer_premium: false,
        domain: { duration: 1, auth_code: input.authCode ?? '', ...toContacts(input.contacts) },
      },
    });

    return { name: input.name, status: 'pending_transfer_in' };
  }

  async renew(name: string, currentExpiry: Date, credentials: ProvisioningCredentials): Promise<RegistrarDomain> {
    const data = await this.request(credentials, 'POST', `/domains/${name}/renew`, {
      body: {
        duration: 1,
        year: currentExpiry.getUTCFullYear(),
        currency: 'usd',
        no_renew_if_late_renew_fee_needed: true,
      },
    });

    return { name, status: 'active', expiresAt: toDate(data['expiration_date']) };
  }

  async setAutoRenew(name: string, enabled: boolean, credentials: ProvisioningCredentials): Promise<void> {
    await this.request(credentials, 'PUT', `/domains/${name}/renew_option`, {
      body: { renew_option: enabled ? 'auto' : 'donot' },
    });
  }

  async setNameservers(name: string, nameservers: string[], credentials: ProvisioningCredentials): Promise<void> {
    // Setting the nameservers again would discard the records of a domain that already uses the DNS of Dynadot.
    if (nameservers.every((host) => DYNADOT_NAMESERVERS.includes(host))) {
      const current = await this.request(credentials, 'GET', `/domains/${name}/nameservers`);

      if (String(current['glue_type'] ?? '').toLowerCase() === 'dns') return;
    }

    await this.request(credentials, 'PUT', `/domains/${name}/nameservers`, { body: { nameserver_list: nameservers } });
  }

  async setContacts(name: string, contacts: RegistrarContacts, credentials: ProvisioningCredentials): Promise<void> {
    const ids = new Map<RegistrarContact, number>();
    const idOf = async (contact: RegistrarContact): Promise<number> => {
      const known = ids.get(contact);

      if (known !== undefined) return known;

      const data = await this.request(credentials, 'POST', '/contacts', { body: { contact: toContact(contact) } });
      const id = Number(data['contact_id']);

      ids.set(contact, id);

      return id;
    };

    await this.request(credentials, 'PUT', `/domains/${name}/contacts`, {
      body: {
        registrant_contact_id: await idOf(contacts.owner),
        admin_contact_id: await idOf(contacts.admin ?? contacts.owner),
        technical_contact_id: await idOf(contacts.tech ?? contacts.owner),
        billing_contact_id: await idOf(contacts.billing ?? contacts.owner),
      },
    });
  }

  async setLock(name: string, locked: boolean, credentials: ProvisioningCredentials): Promise<void> {
    await this.request(credentials, 'PUT', `/domains/${name}/domain_lock`, { body: { lock: locked } });
  }

  async setPrivacy(name: string, enabled: boolean, credentials: ProvisioningCredentials): Promise<void> {
    await this.request(credentials, 'PUT', `/domains/${name}/privacy`, {
      body: { privacy_level: enabled ? 'full' : 'off' },
    });
  }

  async setDsRecords(name: string, records: RegistrarDsRecord[], credentials: ProvisioningCredentials): Promise<void> {
    const bodies = records.map((record) => {
      const algorithm = DYNADOT_DS_ALGORITHMS.get(record.algorithm);
      const digestType = DYNADOT_DS_DIGESTS.get(record.digestType);

      if (!algorithm || !digestType) {
        throw new RegistrarError('Dynadot: algorithm not supported', 'refused', 'not_supported');
      }

      return { key_tag: record.keyTag, algorithm, digest_type: digestType, digest: record.digest };
    });

    await this.request(credentials, 'DELETE', `/domains/${name}/dnssec`).catch((error: unknown) => {
      // Nothing to remove is fine.
      if (!(error instanceof RegistrarError) || error.outcome !== 'refused') throw error;
    });

    for (const body of bodies) await this.request(credentials, 'PUT', `/domains/${name}/dnssec`, { body });
  }

  async getAuthCode(name: string, credentials: ProvisioningCredentials): Promise<string> {
    const data = await this.request(credentials, 'GET', `/domains/${name}/transfer_auth_code`, {
      params: { new_code: 'false', unlock_domain_for_transfer: 'false' },
    });

    return String(data['auth_code'] ?? '');
  }

  async getBalance(credentials: ProvisioningCredentials): Promise<{ amount: number; currency: string } | null> {
    const { account_info: info } = (await this.request(credentials, 'GET', '/accounts/info')) as {
      account_info?: { balance_list?: { currency?: string; amount?: string }[] };
    };
    const entry = asList<{ currency?: string; amount?: string }>(info?.balance_list).find(
      ({ currency }) => currency?.toUpperCase() === 'USD',
    );
    const amount = parseRegistrarPrice(entry?.amount);

    return amount === null ? null : { amount, currency: 'USD' };
  }

  /** One signed request; also used for DNS, which is part of the same API. */
  async request(
    credentials: ProvisioningCredentials,
    method: Method,
    path: string,
    options: { params?: Record<string, string>; body?: unknown } = {},
  ): Promise<Record<string, unknown>> {
    const values = requireProviderCredentialValues(DYNADOT_PROVIDER_ID, credentials);
    const key = values['DYNADOT_API_KEY']?.trim() ?? '';
    const secret = values['DYNADOT_API_SECRET']?.trim() ?? '';

    if (!key || !secret) throw new RegistrarError('Dynadot is not configured', 'refused', 'credentials_rejected');

    const query = new URLSearchParams(options.params ?? {}).toString();
    const target = `${PREFIX}${path}${query ? `?${query}` : ''}`;
    const body = options.body === undefined ? '' : JSON.stringify(options.body);
    const requestId = randomUUID();
    const signature = createHmac('sha256', secret).update(`${key}\n${target}\n${requestId}\n${body}`).digest('base64');
    // The test system is a choice of the operator only; accounts of customers are always real ones.
    const sandbox = !credentials.strict && process.env.DYNADOT_SANDBOX?.trim() === 'true';
    const { status, data } = await this.queue.run(key, () =>
      requestRegistrar<DynadotEnvelope>('Dynadot', {
        method,
        url: `${sandbox ? SANDBOX_URL : LIVE_URL}${target}`,
        ...(body ? { data: body } : {}),
        headers: {
          Accept: 'application/json',
          'Content-Type': 'application/json',
          Authorization: `Bearer ${key}`,
          'X-Request-ID': requestId,
          'X-Signature': signature,
        },
      }),
    );

    if (typeof data !== 'object' || data === null) {
      throw new RegistrarError('Dynadot: unexpected answer', 'unknown', 'unreachable');
    }

    const code = Number(data.code ?? status);

    if (status >= 400 || code < 200 || code >= 300) throw refusal(code >= 400 ? code : status, data);

    return data.data ?? {};
  }

  private async pendingTransfer(name: string, credentials: ProvisioningCredentials): Promise<RegistrarDomain | null> {
    try {
      const data = await this.request(credentials, 'GET', `/domains/${name}/transfer_status`, {
        params: { transfer_type: 'transfer_in' },
      });
      const list = asList<{ transfer_status?: string; order_created_date?: number }>(
        data['domain_transfer_status_list'] ?? data['transfer_list'],
      ).sort((a, b) => Number(b.order_created_date ?? 0) - Number(a.order_created_date ?? 0));
      const status = list[0]?.transfer_status;

      if (!status) return null;

      return { name, status: /cancel|fail|reject|denied/i.test(status) ? 'failed' : 'pending_transfer_in' };
    } catch (error) {
      if (error instanceof RegistrarError && error.outcome === 'refused' && error.code !== 'credentials_rejected') {
        return null;
      }

      throw error;
    }
  }
}

/** The text of the registrar is only matched, never passed on: it may repeat contact data. */
function refusal(status: number, envelope: DynadotEnvelope): RegistrarError {
  const description = (envelope.data?.['error'] as { description?: string } | undefined)?.description;
  const text = `${envelope.message ?? ''} ${description ?? ''}`;

  if (status === 429) return new RegistrarError('Dynadot: too many requests', 'not_sent', 'rate_limited');

  if (status >= 500) return new RegistrarError(`Dynadot: server error ${status}`, 'unknown', 'unreachable');

  if (/\bip\b.*(allow|whitelist|permit)/i.test(text)) {
    return new RegistrarError('Dynadot: address not allowed', 'refused', 'ip_not_allowed');
  }

  if (status === 401 || status === 403) {
    return new RegistrarError('Dynadot: credentials rejected', 'refused', 'credentials_rejected');
  }

  if (/insufficient|not enough|balance/i.test(text)) {
    return new RegistrarError('Dynadot: balance too low', 'refused', 'insufficient_balance');
  }

  if (/auth.?code/i.test(text)) return new RegistrarError('Dynadot: wrong code', 'refused', 'invalid_auth_code');

  if (/not available|already registered|unavailable/i.test(text)) {
    return new RegistrarError('Dynadot: domain taken', 'refused', 'unavailable');
  }

  if (/already.*renew|year.*(match|incorrect|invalid)/i.test(text)) {
    return new RegistrarError('Dynadot: already renewed', 'refused', 'already_renewed');
  }

  if (/\block/i.test(text)) return new RegistrarError('Dynadot: domain locked', 'refused', 'locked');

  if (status === 404 || /not found|does not (exist|belong)|not in your account/i.test(text)) {
    return new RegistrarError('Dynadot: not found', 'refused', 'not_found');
  }

  if (/contact|phone|address|zip/i.test(text)) {
    return new RegistrarError('Dynadot: contact refused', 'refused', 'invalid_contact');
  }

  return new RegistrarError(`Dynadot: refused (${status})`, 'refused', 'rejected');
}

function toDomain(info: DynadotDomainInfo): RegistrarDomain {
  const expiresAt = toDate(info.expiration_date);
  const status = (info.status ?? '').toLowerCase();

  return {
    name: info.domain_name.toLowerCase(),
    status: /transferaway|moved|deleted by|tag released/.test(status)
      ? 'transferred_away'
      : /grace|redemption/.test(status)
        ? 'redemption'
        : expiresAt && expiresAt.getTime() < Date.now()
          ? 'expired'
          : 'active',
    expiresAt,
    autoRenew: /^auto/i.test(info.renew_option ?? ''),
    locked: isYes(info.locked),
    privacy: /full|partial/i.test(info.privacy ?? ''),
    ownerVerificationPending: isYes(info.registrant_unverified),
  };
}

function toContacts(contacts: RegistrarContacts): Record<string, unknown> {
  return {
    registrant_contact: toContact(contacts.owner),
    admin_contact: toContact(contacts.admin ?? contacts.owner),
    tech_contact: toContact(contacts.tech ?? contacts.owner),
    billing_contact: toContact(contacts.billing ?? contacts.owner),
  };
}

function toContact(contact: RegistrarContact): Record<string, string> {
  const phone = splitPhone(contact.phone);

  return {
    organization: contact.organization?.trim() ?? '',
    name: `${contact.firstName} ${contact.lastName}`,
    email: contact.email,
    phone_cc: phone.countryCode,
    phone_number: phone.number,
    address1: contact.street,
    city: contact.city,
    state: contact.state?.trim() || contact.city,
    zip: contact.postalCode,
    country: contact.countryCode,
  };
}

function asList<T>(value: unknown): T[] {
  return Array.isArray(value) ? (value as T[]) : [];
}

function isYes(value: unknown): boolean {
  return value === true || /^yes$/i.test(String(value ?? ''));
}

/** Milliseconds; 0 stands for none. */
function toDate(value: unknown): Date | null {
  const time = Number(value);

  return Number.isFinite(time) && time > 0 ? new Date(time) : null;
}

/** `SHA-256 (2)` or `2`. */
function numberInParentheses(value: unknown): number {
  return Number(/\((\d+)\)/.exec(String(value))?.[1] ?? value);
}
