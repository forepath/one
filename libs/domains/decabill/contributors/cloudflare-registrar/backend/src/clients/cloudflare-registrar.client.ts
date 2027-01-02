import { randomBytes } from 'node:crypto';
import { resolveNs } from 'node:dns/promises';

import {
  type DomainRegistrarApi,
  parseRegistrarPrice,
  type ProvisioningCredentials,
  type RegisterDomainInput,
  type RegistrarAvailability,
  type RegistrarCapabilities,
  type RegistrarContacts,
  type RegistrarDomain,
  RegistrarError,
  type RegistrarTld,
  requestRegistrar,
  requireProviderCredentialValues,
  type TransferDomainInput,
} from '@forepath/decabill/backend/util-contributor-host';
import type { Method } from 'axios';

import { CLOUDFLARE_REGISTRAR_PROVIDER_ID } from '../constants/cloudflare-registrar.constants';
import type { CfCheck, CfEnvelope, CfExtension, CfRegistration, CfWorkflow } from '../types/cloudflare-registrar.types';
import { refusal, toContacts, toDomain, workflowFailure } from '../utils/cloudflare-registrar.utils';

const API_BASE = 'https://api.cloudflare.com/client/v4';
const ACCOUNT_ID_PATTERN = /^[0-9a-f]{32}$/;
const PAGE_SIZE = 50;
const MAX_PAGES = 100;
const MAX_NAMES_PER_CHECK = 20;
/**
 * Domains always use the nameservers of the zone in the same Cloudflare account, and Cloudflare publishes the keys of
 * that zone itself. The API has no transfer code, lock or renewal order: Cloudflare renews by itself.
 */
const CAPABILITIES: RegistrarCapabilities = {
  register: true,
  transferIn: true,
  contacts: true,
  nameservers: false,
  dnssec: true,
  transferLock: false,
  privacy: true,
  authCode: false,
  autoRenewControl: true,
  renewal: 'automatic',
};

/** Cloudflare Registrar API (`/accounts/{id}/registrar`). */
export class CloudflareRegistrarClient implements DomainRegistrarApi {
  async listTlds(credentials: ProvisioningCredentials, tlds?: readonly string[]): Promise<RegistrarTld[]> {
    const offered = (await this.extensions(credentials)).filter((tld) => !tlds?.length || tlds.includes(tld));
    const result: RegistrarTld[] = [];

    for (let index = 0; index < offered.length; index += MAX_NAMES_PER_CHECK) {
      // Any ordinary name has the standard price of the ending.
      const names = new Map(
        offered
          .slice(index, index + MAX_NAMES_PER_CHECK)
          .map((tld) => [`q${randomBytes(8).toString('hex')}.${tld}`, tld]),
      );

      for (const entry of await this.check([...names.keys()], credentials)) {
        const tld = names.get(entry.name);
        const renew = parseRegistrarPrice(entry.pricing?.renewal_cost);

        if (!tld || !entry.registrable || renew === null) continue;

        result.push({
          tld,
          prices: {
            currency: entry.pricing?.currency ?? 'USD',
            register: parseRegistrarPrice(entry.pricing?.registration_cost),
            renew,
            // A transfer adds one year at the price of a renewal.
            transfer: renew,
          },
          capabilities: CAPABILITIES,
          contactFields: [],
        });
      }
    }

    return result;
  }

  async checkAvailability(name: string, credentials: ProvisioningCredentials): Promise<RegistrarAvailability> {
    if (name.includes('xn--')) return 'invalid';

    const [entry] = await this.check([name], credentials);

    if (!entry) return 'unknown';

    if (entry.tier === 'premium' || entry.reason === 'domain_premium') return 'premium';

    if (entry.registrable) return 'available';

    return entry.reason === 'domain_unavailable' ? 'taken' : 'invalid';
  }

  async getDomain(name: string, credentials: ProvisioningCredentials): Promise<RegistrarDomain | null> {
    const registration = await this.optional<CfRegistration>(credentials, `/registrar/registrations/${name}`);

    if (!registration) return await this.pendingOrder(name, credentials);

    const domain = toDomain(registration);
    const change = await this.optional<{ context?: { cor_required?: boolean; cor_status?: string } }>(
      credentials,
      `/registrar/registrations/${name}/contacts/update-status`,
    );
    const nameservers = await this.nameserversOf(name, credentials);

    return {
      ...domain,
      ...(nameservers.length > 0 ? { nameservers } : {}),
      ownerVerificationPending: change?.context?.cor_required === true && change.context.cor_status === 'pending',
    };
  }

  async listDomains(credentials: ProvisioningCredentials): Promise<RegistrarDomain[]> {
    const domains: RegistrarDomain[] = [];
    let cursor = '';

    for (let page = 1; page <= MAX_PAGES; page++) {
      const { result, result_info: info } = await this.request<CfRegistration[]>(
        credentials,
        'GET',
        '/registrar/registrations',
        { params: { per_page: String(PAGE_SIZE), ...(cursor ? { cursor } : {}) } },
      );

      domains.push(...(result ?? []).map(toDomain));

      if (!info?.cursor || info.cursor === cursor) break;

      cursor = info.cursor;
    }

    return domains;
  }

  async register(input: RegisterDomainInput, credentials: ProvisioningCredentials): Promise<RegistrarDomain> {
    const { result } = await this.request<CfWorkflow>(credentials, 'POST', '/registrar/registrations', {
      body: {
        domain_name: input.name,
        years: input.years,
        auto_renew: false,
        privacy_mode: input.privacy === false ? 'off' : 'redaction',
        contacts: toContacts(input.contacts),
      },
    });

    if (result?.state === 'failed') throw workflowFailure(result);

    if (result?.state === 'succeeded') {
      const domain = await this.getDomain(input.name, credentials).catch(() => null);

      if (domain) return domain;
    }

    return { name: input.name, status: 'pending_registration' };
  }

  async transferIn(input: TransferDomainInput, credentials: ProvisioningCredentials): Promise<RegistrarDomain> {
    const { result } = await this.request<CfWorkflow>(
      credentials,
      'POST',
      `/registrar/registrations/${input.name}/transfer-in`,
      {
        body: {
          auto_renew: false,
          contacts: toContacts(input.contacts),
          ...(input.authCode ? { auth_code: Buffer.from(input.authCode, 'utf8').toString('base64') } : {}),
        },
      },
    );

    if (result?.state === 'failed') throw workflowFailure(result);

    return { name: input.name, status: 'pending_transfer_in' };
  }

  async setAutoRenew(name: string, enabled: boolean, credentials: ProvisioningCredentials): Promise<void> {
    await this.request(credentials, 'PATCH', `/registrar/registrations/${name}`, { body: { auto_renew: enabled } });
  }

  async setContacts(name: string, contacts: RegistrarContacts, credentials: ProvisioningCredentials): Promise<void> {
    const { result } = await this.request<CfWorkflow>(
      credentials,
      'PATCH',
      `/registrar/registrations/${name}/contacts`,
      { body: { contacts: toContacts(contacts) } },
    );

    if (result?.state === 'failed') throw workflowFailure(result);
  }

  // Requests

  private async extensions(credentials: ProvisioningCredentials): Promise<string[]> {
    const tlds: string[] = [];
    let cursor = '';

    for (let page = 1; page <= MAX_PAGES; page++) {
      const { result, result_info: info } = await this.request<CfExtension[]>(
        credentials,
        'GET',
        '/registrar/extensions',
        { params: { per_page: String(PAGE_SIZE), ...(cursor ? { cursor } : {}) } },
      );

      for (const { metadata, registration_schema: schema } of result ?? []) {
        const tld = (metadata?.name || metadata?.tld || '').toLowerCase().replace(/^\./, '');
        // Endings that need extra data or consents the add-on does not ask for.
        const special = schema?.required?.some((key) => ['contact_extensions', 'acknowledgements'].includes(key));

        if (tld && !special) tlds.push(tld);
      }

      if (!info?.cursor || info.cursor === cursor) break;

      cursor = info.cursor;
    }

    return [...new Set(tlds)];
  }

  private async check(domains: string[], credentials: ProvisioningCredentials): Promise<CfCheck[]> {
    const { result } = await this.request<{ domains?: CfCheck[] }>(credentials, 'POST', '/registrar/domain-check', {
      body: { domains },
    });

    return result?.domains ?? [];
  }

  private async pendingOrder(name: string, credentials: ProvisioningCredentials): Promise<RegistrarDomain | null> {
    for (const [path, status] of [
      ['registration-status', 'pending_registration'],
      ['transfer-in-status', 'pending_transfer_in'],
    ] as const) {
      const workflow = await this.optional<CfWorkflow>(credentials, `/registrar/registrations/${name}/${path}`);

      if (workflow?.state) return { name, status: workflow.state === 'failed' ? 'failed' : status };
    }

    return null;
  }

  /** The registrar does not report them: read from the zone, or from public DNS when the token may not read zones. */
  private async nameserversOf(name: string, credentials: ProvisioningCredentials): Promise<string[]> {
    const { accountId } = this.account(credentials);

    try {
      const { result } = await this.request<{ name: string; name_servers?: string[] }[]>(credentials, 'GET', null, {
        params: { name, 'account.id': accountId },
      });
      const zone = result?.find((entry) => entry.name.toLowerCase() === name);

      if (zone?.name_servers?.length) return zone.name_servers.map((host) => host.toLowerCase());
    } catch {
      // Not allowed: ask DNS.
    }

    try {
      return (await resolveNs(name)).map((host) => host.toLowerCase()).sort();
    } catch {
      return [];
    }
  }

  private async optional<T>(credentials: ProvisioningCredentials, path: string): Promise<T | null> {
    try {
      return (await this.request<T>(credentials, 'GET', path)).result ?? null;
    } catch (error) {
      if (error instanceof RegistrarError && error.code === 'not_found') return null;

      throw error;
    }
  }

  private account(credentials: ProvisioningCredentials): { token: string; accountId: string } {
    const values = requireProviderCredentialValues(CLOUDFLARE_REGISTRAR_PROVIDER_ID, credentials);
    const token = values['CLOUDFLARE_REGISTRAR_API_TOKEN']?.trim() ?? '';
    const accountId = values['CLOUDFLARE_REGISTRAR_ACCOUNT_ID']?.trim().toLowerCase() ?? '';

    if (!token || !ACCOUNT_ID_PATTERN.test(accountId)) {
      throw new RegistrarError('Cloudflare Registrar is not configured', 'refused', 'credentials_rejected');
    }

    return { token, accountId };
  }

  /** `path` below the account; null stands for the list of zones. */
  private async request<T>(
    credentials: ProvisioningCredentials,
    method: Method,
    path: string | null,
    options: { params?: Record<string, string>; body?: unknown } = {},
  ): Promise<CfEnvelope<T>> {
    const { token, accountId } = this.account(credentials);
    const { status, data } = await requestRegistrar<CfEnvelope<T>>('Cloudflare Registrar', {
      method,
      url: path === null ? `${API_BASE}/zones` : `${API_BASE}/accounts/${accountId}${path}`,
      ...(options.params ? { params: options.params } : {}),
      ...(options.body === undefined ? {} : { data: options.body }),
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    });

    if (typeof data !== 'object' || data === null) {
      throw new RegistrarError('Cloudflare Registrar: unexpected answer', 'unknown', 'unreachable');
    }

    if (status >= 400 || data.success === false) throw refusal(status, data.errors ?? []);

    return data;
  }
}
