import { normalizeDnsError } from '@forepath/decabill/frontend/data-access-billing-console';

interface DnsErrorBody {
  code?: unknown;
  message?: unknown;
  relation?: unknown;
  parent?: { id?: unknown; name?: unknown };
  offer?: { zoneName?: unknown; subscriptionId?: unknown; itemId?: unknown };
  owner?: { label?: unknown };
  limit?: unknown;
}

function bodyOf(error: unknown): DnsErrorBody | null {
  const body = (error as { error?: unknown } | null)?.error;

  return body && typeof body === 'object' ? (body as DnsErrorBody) : null;
}

const text = (value: unknown): string => (typeof value === 'string' || typeof value === 'number' ? String(value) : '');

/** Localized text of a failed DNS request: known `code`s, else the server's message. */
export function dnsErrorMessage(error: unknown): string {
  const body = bodyOf(error);
  const parent = text(body?.parent?.name);

  switch (body?.code) {
    case 'DNS_DOMAIN_COVERED_BY_OWN':
      if (body.relation === 'same') {
        return $localize`:@@featureDnsManager-errorOwnSame:You already have the domain ${parent}:domain:.`;
      }

      return body.relation === 'parent'
        ? $localize`:@@featureDnsManager-errorOwnParent:This name is part of your domain ${parent}:domain:. Add it there as a record.`
        : $localize`:@@featureDnsManager-errorOwnChild:Your domain ${parent}:domain: is part of this domain. Remove it first.`;
    case 'DNS_DOMAIN_COVERED_BY_OFFER':
      return $localize`:@@featureDnsManager-errorOffer:Subdomains of ${text(body.offer?.zoneName)}:zone: are added in the DNS tab of a service.`;
    case 'DNS_DOMAIN_ALREADY_MANAGED':
      return $localize`:@@featureDnsManager-errorManaged:This domain is already managed.`;
    case 'DNS_DOMAINS_NOT_ALLOWED':
      return $localize`:@@featureDnsManager-errorNotAllowed:Own domains are not available.`;
    case 'DNS_DOMAIN_LIMIT_REACHED':
      return $localize`:@@featureDnsManager-errorLimit:The maximum of ${text(body.limit)}:count: own domains is reached.`;
    case 'DNS_DOMAIN_ASSIGNED':
      return $localize`:@@featureDnsManager-errorAssigned:The domain is still assigned to services. Remove it from them first.`;
    case 'DNS_DOMAIN_USED_BY_ADDON':
      return $localize`:@@featureDnsManager-errorUsed:${text(body.owner?.label)}:addon: still uses this domain on the service.`;
    case 'DNS_DOMAIN_READ_ONLY':
      return $localize`:@@featureDnsManager-errorReadOnly:This domain is read-only.`;
    case 'DNS_ACCOUNT_PROHIBITED':
      return $localize`:@@featureDnsManager-errorAccountProhibited:The plan does not allow domains in your own DNS account.`;
    case 'DNS_ACCOUNT_REQUIRED':
      return $localize`:@@featureDnsManager-errorAccountRequired:The plan of this service needs domains in your own DNS account.`;
    case 'DNS_ACCOUNT_UNAVAILABLE':
      return $localize`:@@featureDnsManager-errorAccountUnavailable:The DNS account of this domain cannot be used at the moment. Check it under Cloud accounts.`;
    default:
      return normalizeDnsError(error);
  }
}

/** Where a refused domain can be found instead: the caller's own domain, or the DNS tab of a service. */
export function dnsErrorLink(error: unknown): string[] | null {
  const body = bodyOf(error);

  if (body?.code === 'DNS_DOMAIN_COVERED_BY_OWN' && text(body.parent?.id)) {
    return ['/addons', 'domains', text(body.parent?.id)];
  }

  if (body?.code === 'DNS_DOMAIN_COVERED_BY_OFFER' && text(body.offer?.subscriptionId) && text(body.offer?.itemId)) {
    return ['/subscriptions', text(body.offer?.subscriptionId), 'services', text(body.offer?.itemId), 'dns-manager'];
  }

  return null;
}
