import { createHash, randomBytes } from 'node:crypto';

import type { ProvisioningCredentials } from '../../utils/provider-env-defaults.utils';
import { requireProviderCredentialValues } from '../../utils/provider-env-defaults.utils';
import { parseRegistrarPrice, requestRegistrar } from '../shared/domain-registrar.http';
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

import { buildOpsRequest, parseOpsResponse, type OpsValue } from './opensrs-xml.utils';
import { OPENSRS_DEFAULT_TLDS, OPENSRS_PROVIDER_ID, OPENSRS_UNSUPPORTED_TLDS } from './opensrs.constants';

const LIVE_URL = 'https://rr-n1-tor.opensrs.net:55443';
const SANDBOX_URL = 'https://horizon.opensrs.net:55443';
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
/** Registries without a transfer lock or without private registration at OpenSRS. */
const NO_LOCK_OR_PRIVACY: ReadonlySet<string> = new Set(['eu', 'be', 'nl', 'at', 'ch', 'li', 'uk', 'co.uk', 'org.uk']);

type Attributes = Record<string, OpsValue>;

interface OpsResult {
  code: number;
  success: boolean;
  text: string;
  attributes: Attributes;
}

/** OpenSRS (Tucows) XML API. Prices are in USD; it has no list of prices, so they are read per domain ending. */
export class OpenSrsClient implements DomainRegistrarApi {
  async listTlds(credentials: ProvisioningCredentials, tlds?: readonly string[]): Promise<RegistrarTld[]> {
    const result: RegistrarTld[] = [];

    for (const tld of tlds?.length ? tlds : OPENSRS_DEFAULT_TLDS) {
      if (OPENSRS_UNSUPPORTED_TLDS.has(tld)) continue;

      const renew = await this.price(tld, 'renewal', credentials);

      if (renew === null) continue;

      const restricted = NO_LOCK_OR_PRIVACY.has(tld);

      result.push({
        tld,
        prices: {
          currency: 'USD',
          register: await this.price(tld, 'new', credentials),
          renew,
          transfer: await this.price(tld, 'transfer', credentials),
        },
        capabilities: { ...CAPABILITIES, transferLock: !restricted, privacy: !restricted },
        contactFields: [],
      });
    }

    return result;
  }

  async checkAvailability(name: string, credentials: ProvisioningCredentials): Promise<RegistrarAvailability> {
    const result = await this.call('lookup', { domain: name, no_cache: '1' }, credentials);

    if (result.attributes['reason'] === 'Premium Name' || result.attributes['is_registry_premium'] === '1') {
      return 'premium';
    }

    if (result.code === 210) return 'available';

    if (result.code === 211 || result.code === 221) return 'taken';

    return result.code === 460 || result.code === 465 ? 'invalid' : 'unknown';
  }

  async getDomain(name: string, credentials: ProvisioningCredentials): Promise<RegistrarDomain | null> {
    const result = await this.call('get', { domain: name, type: 'all_info' }, credentials);

    if (!result.success) {
      if (![400, 415, 460, 480].includes(result.code)) throw this.refusal(result);

      return await this.pendingDomain(name, credentials);
    }

    const info = result.attributes;
    const status = await this.call('get', { domain: name, type: 'status' }, credentials);
    const privacy = await this.call('get', { domain: name, type: 'whois_privacy_state' }, credentials);
    const verification = await this.call('get_registrant_verification_status', { domain: name }, credentials);
    const away = await this.call('get_transfers_away', { domain: name, status: 'pending_owner' }, credentials);
    const dnssec = await this.call('get', { domain: name, type: 'dnssec' }, credentials);
    const expiresAt = parseDate(info['registry_expiredate'] ?? info['expiredate']);

    return {
      name,
      status:
        away.success && Number(away.attributes['total'] ?? 0) > 0
          ? 'pending_transfer_out'
          : expiresAt && expiresAt.getTime() < Date.now()
            ? 'expired'
            : 'active',
      expiresAt,
      nameservers: list(info['nameserver_list']).flatMap((entry) => {
        const host = text(assoc(entry)['name']).toLowerCase();

        return host ? [host] : [];
      }),
      autoRenew: text(info['auto_renew']) === '1',
      ...(status.success ? { locked: text(status.attributes['lock_state']) === '1' } : {}),
      ...(privacy.success ? { privacy: /^enabl/.test(text(privacy.attributes['state'])) } : {}),
      ...(dnssec.success
        ? { dsRecords: list(dnssec.attributes['dnssec']).map((entry) => toDsRecord(assoc(entry))) }
        : {}),
      ownerVerificationPending: ['unverified', 'pending', 'verifying'].includes(
        text(verification.attributes['registrant_verification_status']),
      ),
    };
  }

  async listDomains(credentials: ProvisioningCredentials): Promise<RegistrarDomain[]> {
    const domains: RegistrarDomain[] = [];
    const day = (offset: number) => new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10);

    for (let page = 1; page <= MAX_PAGES; page++) {
      const result = await this.require(
        'get_domains_by_expiredate',
        { exp_from: day(-45), exp_to: day(3660), limit: String(PAGE_SIZE), page: String(page) },
        credentials,
      );
      const rows = list(result.attributes['exp_domains']).map(assoc);

      domains.push(
        ...rows.map((row): RegistrarDomain => {
          const expiresAt = parseDate(row['expiredate']);

          return {
            name: text(row['name']).toLowerCase(),
            status: expiresAt && expiresAt.getTime() < Date.now() ? 'expired' : 'active',
            expiresAt,
            autoRenew: text(row['f_auto_renew']) === 'Y',
          };
        }),
      );

      if (text(result.attributes['remainder']) !== '1' || rows.length === 0) break;
    }

    return domains;
  }

  async register(input: RegisterDomainInput, credentials: ProvisioningCredentials): Promise<RegistrarDomain> {
    const nameservers = input.nameservers ?? [];

    await this.require(
      'sw_register',
      {
        ...this.orderAttributes(input.name, input.contacts),
        reg_type: 'new',
        period: String(input.years),
        custom_nameservers: nameservers.length > 0 ? '1' : '0',
        ...(nameservers.length > 0 ? { nameserver_list: toNameserverList(nameservers) } : {}),
        f_whois_privacy: input.privacy ? '1' : '0',
      },
      credentials,
    );

    return (await this.lookAfterOrder(input.name, credentials)) ?? { name: input.name, status: 'pending_registration' };
  }

  async transferIn(input: TransferDomainInput, credentials: ProvisioningCredentials): Promise<RegistrarDomain> {
    const check = await this.require('check_transfer', { domain: input.name }, credentials);

    if (text(check.attributes['transferrable']) === '0') {
      throw new RegistrarError(
        'OpenSRS: the domain cannot be transferred',
        'refused',
        /lock|status/i.test(text(check.attributes['reason'])) ? 'locked' : 'rejected',
      );
    }

    await this.require(
      'sw_register',
      {
        ...this.orderAttributes(input.name, input.contacts),
        reg_type: 'transfer',
        custom_nameservers: '0',
        custom_transfer_nameservers: '0',
        change_contact: '1',
        ...(input.authCode ? { auth_info: input.authCode } : {}),
      },
      credentials,
    );

    return { name: input.name, status: 'pending_transfer_in' };
  }

  async renew(name: string, currentExpiry: Date, credentials: ProvisioningCredentials): Promise<RegistrarDomain> {
    await this.require(
      'renew',
      {
        domain: name,
        currentexpirationyear: String(currentExpiry.getUTCFullYear()),
        period: '1',
        auto_renew: '0',
        handle: 'process',
      },
      credentials,
    );

    return (await this.lookAfterOrder(name, credentials)) ?? { name, status: 'active' };
  }

  async setAutoRenew(name: string, enabled: boolean, credentials: ProvisioningCredentials): Promise<void> {
    await this.modify(
      name,
      'expire_action',
      { auto_renew: enabled ? '1' : '0', let_expire: enabled ? '0' : '1' },
      credentials,
    );
  }

  async setNameservers(name: string, nameservers: string[], credentials: ProvisioningCredentials): Promise<void> {
    for (const fqdn of nameservers) {
      // Nameservers a registry does not know yet have to be added first; known ones are refused, which is fine.
      await this.call(
        'registry_add_ns',
        { fqdn, tld: name.slice(name.lastIndexOf('.') + 1), all: '0' },
        credentials,
        'nameserver',
      );
    }

    await this.require(
      'advanced_update_nameservers',
      { domain: name, op_type: 'assign', assign_ns: nameservers },
      credentials,
    );
  }

  async setContacts(name: string, contacts: RegistrarContacts, credentials: ProvisioningCredentials): Promise<void> {
    await this.require(
      'update_contacts',
      { domain: name, types: ['owner', 'admin', 'tech', 'billing'], contact_set: toContactSet(contacts) },
      credentials,
    );
  }

  async setLock(name: string, locked: boolean, credentials: ProvisioningCredentials): Promise<void> {
    await this.modify(name, 'status', { lock_state: locked ? '1' : '0' }, credentials);
  }

  async setPrivacy(name: string, enabled: boolean, credentials: ProvisioningCredentials): Promise<void> {
    await this.modify(name, 'whois_privacy_state', { state: enabled ? 'enable' : 'disable' }, credentials);
  }

  async setDsRecords(name: string, records: RegistrarDsRecord[], credentials: ProvisioningCredentials): Promise<void> {
    await this.require(
      'set_dnssec_info',
      {
        domain: name,
        dnssec: records.map((record) => ({
          key_tag: String(record.keyTag),
          algorithm: String(record.algorithm),
          digest_type: String(record.digestType),
          digest: record.digest,
        })),
      },
      credentials,
    );
  }

  async getAuthCode(name: string, credentials: ProvisioningCredentials): Promise<string> {
    const result = await this.require('get', { domain: name, type: 'domain_auth_info' }, credentials);

    return text(result.attributes['domain_auth_info']);
  }

  async resendOwnerVerification(name: string, credentials: ProvisioningCredentials): Promise<void> {
    await this.require('send_registrant_verification_email', { domain: name }, credentials);
  }

  async getBalance(credentials: ProvisioningCredentials): Promise<{ amount: number; currency: string } | null> {
    const { attributes } = await this.require('get_balance', {}, credentials, 'balance');
    const balance = parseRegistrarPrice(text(attributes['balance']));
    const held = parseRegistrarPrice(text(attributes['hold_balance'])) ?? 0;

    return balance === null ? null : { amount: balance - held, currency: 'USD' };
  }

  // Requests

  /** `require` for DNS, which uses the same API and account. */
  async require(
    action: string,
    attributes: Attributes,
    credentials: ProvisioningCredentials,
    object = 'domain',
  ): Promise<OpsResult> {
    const result = await this.call(action, attributes, credentials, object);

    if (!result.success) throw this.refusal(result);

    return result;
  }

  async call(
    action: string,
    attributes: Attributes,
    credentials: ProvisioningCredentials,
    object = 'domain',
  ): Promise<OpsResult> {
    const values = requireProviderCredentialValues(OPENSRS_PROVIDER_ID, credentials);
    const username = values['OPENSRS_USERNAME']?.trim() ?? '';
    const key = values['OPENSRS_API_KEY']?.trim() ?? '';

    if (!username || !key) {
      throw new RegistrarError('OpenSRS is not configured', 'refused', 'credentials_rejected');
    }

    const body = buildOpsRequest(action, object, attributes);
    // The test system is a choice of the operator only; accounts of customers are always real ones.
    const sandbox = !credentials.strict && process.env.OPENSRS_SANDBOX?.trim() === 'true';
    const response = await requestRegistrar<string>('OpenSRS', {
      method: 'POST',
      url: sandbox ? SANDBOX_URL : LIVE_URL,
      data: body,
      responseType: 'text',
      headers: { 'Content-Type': 'text/xml', 'X-Username': username, 'X-Signature': md5(md5(body + key) + key) },
    });
    const block = parseOpsResponse(String(response.data ?? ''));

    if (!block) {
      throw response.status === 401 || response.status === 403
        ? new RegistrarError('OpenSRS: access denied', 'refused', 'ip_not_allowed')
        : new RegistrarError('OpenSRS: unexpected answer', 'unknown', 'unreachable');
    }

    const result: OpsResult = {
      code: Number(text(block['response_code'])),
      success: text(block['is_success']) === '1',
      text: text(block['response_text']),
      attributes: assoc(block['attributes']),
    };

    if (result.code === 400 && /authenticat/i.test(result.text)) {
      throw new RegistrarError('OpenSRS: credentials rejected', 'refused', 'credentials_rejected');
    }

    return result;
  }

  /** The text of the registrar stays out: it may repeat contact data. */
  private refusal(result: OpsResult): RegistrarError {
    const { code } = result;

    if (code === 401) return new RegistrarError('OpenSRS: access denied', 'refused', 'credentials_rejected');

    if (code === 440 || /insufficient|not enough funds/i.test(result.text)) {
      return new RegistrarError('OpenSRS: balance too low', 'refused', 'insufficient_balance');
    }

    if (code === 485) return new RegistrarError('OpenSRS: domain taken', 'refused', 'unavailable');

    if (code === 541 || code === 555)
      return new RegistrarError('OpenSRS: already renewed', 'refused', 'already_renewed');

    if (/auth.?(code|info)/i.test(result.text)) {
      return new RegistrarError('OpenSRS: wrong transfer code', 'refused', 'invalid_auth_code');
    }

    if (code === 465 && /contact|phone|postal|address/i.test(result.text)) {
      return new RegistrarError('OpenSRS: contact refused', 'refused', 'invalid_contact');
    }

    return new RegistrarError(`OpenSRS: refused (${code})`, 'refused', 'rejected');
  }

  private async price(
    tld: string,
    type: 'new' | 'renewal' | 'transfer',
    credentials: ProvisioningCredentials,
  ): Promise<number | null> {
    // Any ordinary name has the standard price of the ending.
    const result = await this.call(
      'get_price',
      { domain: `q7x4kz9m2w8.${tld}`, period: '1', reg_type: type },
      credentials,
    );

    return result.success ? parseRegistrarPrice(text(result.attributes['price'])) : null;
  }

  private async pendingDomain(name: string, credentials: ProvisioningCredentials): Promise<RegistrarDomain | null> {
    const transfer = await this.call('check_transfer', { domain: name, check_status: '1' }, credentials);
    const status = text(transfer.attributes['status']);

    if (/^pending_/.test(status)) return { name, status: 'pending_transfer_in' };

    return status === 'cancelled' ? { name, status: 'failed' } : null;
  }

  /** Reads the result; when that fails, the order itself was still accepted. */
  private async lookAfterOrder(name: string, credentials: ProvisioningCredentials): Promise<RegistrarDomain | null> {
    try {
      return await this.getDomain(name, credentials);
    } catch {
      return null;
    }
  }

  private async modify(name: string, data: string, values: Attributes, credentials: ProvisioningCredentials) {
    await this.require('modify', { domain: name, affect_domains: '0', data, ...values }, credentials);
  }

  /** Every order gets its own owner profile, so customers never share one; its password is never needed. */
  private orderAttributes(name: string, contacts: RegistrarContacts): Attributes {
    return {
      domain: name,
      handle: 'process',
      auto_renew: '0',
      custom_tech_contact: '1',
      contact_set: toContactSet(contacts),
      reg_username: `d${randomBytes(8).toString('hex')}`,
      reg_password: randomBytes(10).toString('hex'),
      owner_confirm_address: contacts.owner.email,
    };
  }
}

function md5(value: string): string {
  return createHash('md5').update(value, 'utf8').digest('hex');
}

function text(value: OpsValue | undefined): string {
  return typeof value === 'string' ? value : '';
}

function list(value: OpsValue | undefined): OpsValue[] {
  return Array.isArray(value) ? value : [];
}

function assoc(value: OpsValue | undefined): Attributes {
  return typeof value === 'object' && !Array.isArray(value) ? value : {};
}

/** `2027-05-01 12:00:00` in UTC. */
function parseDate(value: OpsValue | undefined): Date | null {
  const raw = text(value);
  const date = raw ? new Date(`${raw.replace(' ', 'T')}${raw.length > 10 ? 'Z' : ''}`) : null;

  return date && !Number.isNaN(date.getTime()) ? date : null;
}

function toNameserverList(names: string[]): OpsValue {
  return names.map((name, index) => ({ name, sortorder: String(index + 1) }));
}

function toDsRecord(entry: Attributes): RegistrarDsRecord {
  return {
    keyTag: Number(text(entry['key_tag'])),
    algorithm: Number(text(entry['algorithm'])),
    digestType: Number(text(entry['digest_type'])),
    digest: text(entry['digest']).toUpperCase(),
  };
}

function toContactSet(contacts: RegistrarContacts): Attributes {
  const convert = (contact: RegistrarContact): Attributes => ({
    first_name: contact.firstName,
    last_name: contact.lastName,
    org_name: contact.organization?.trim() || `${contact.firstName} ${contact.lastName}`,
    address1: contact.street,
    city: contact.city,
    state: contact.state?.trim() || contact.city,
    postal_code: contact.postalCode,
    country: contact.countryCode,
    phone: contact.phone,
    email: contact.email,
    lang_pref: 'EN',
  });

  return {
    owner: convert(contacts.owner),
    admin: convert(contacts.admin ?? contacts.owner),
    tech: convert(contacts.tech ?? contacts.owner),
    billing: convert(contacts.billing ?? contacts.owner),
  };
}
