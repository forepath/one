import * as documents from '@decabill/documents-api';
import { AUDIT_LOGS, ISSUER_PROFILES, TENANTS } from '@decabill/platform-api';
import * as host from '@forepath/decabill/backend/util-contributor-host';
import { MODULE_METADATA } from '@nestjs/common/constants';
import { getMetadataArgsStorage } from 'typeorm';

import { DnsZoneGrantEntity } from '../dns/entities/dns-zone-grant.entity';
import { DnsZoneEntity } from '../dns/entities/dns-zone.entity';
import { SubscriptionItemEntity } from '../entities/subscription-item.entity';
import { SubscriptionEntity } from '../entities/subscription.entity';
import { ArticleOrderEntity } from '../shop/entities/article-order.entity';

import { ContributorPlatformModule } from './contributor-platform.module';

jest.mock('../contributors/billing-contributor-host.module', () => ({ BillingContributorHostModule: class {} }));

describe('HOST_TABLES', () => {
  it('are the tables of our entities, and one of the area profiles', () => {
    const tableOf = (entity: object) => getMetadataArgsStorage().tables.find(({ target }) => target === entity)?.name;

    expect({
      customerProfiles: 'billing_customer_profiles',
      subscriptions: tableOf(SubscriptionEntity),
      services: tableOf(SubscriptionItemEntity),
      articleOrders: tableOf(ArticleOrderEntity),
      dnsZones: tableOf(DnsZoneEntity),
      dnsZoneGrants: tableOf(DnsZoneGrantEntity),
    }).toEqual(host.HOST_TABLES);
  });
});

describe('ContributorPlatformModule', () => {
  const read = (key: string): unknown[] => Reflect.getMetadata(key, ContributorPlatformModule);

  it('exports tokens only, each with an existing service behind it', () => {
    const exported = read(MODULE_METADATA.EXPORTS);
    const offers = read(MODULE_METADATA.PROVIDERS).filter(
      (provider): provider is { provide: unknown; useExisting: unknown } => typeof provider === 'object',
    );

    expect(exported.some((entry) => typeof entry === 'function')).toBe(false);
    expect(offers.map(({ provide }) => provide)).toEqual(exported);
    // These three come from the area platform, which offers them under its own tokens.
    expect(
      offers
        .filter(({ useExisting }) => typeof useExisting !== 'function')
        .map(({ provide, useExisting }) => [provide, useExisting]),
    ).toEqual([
      [host.AUDIT_LOG, AUDIT_LOGS],
      [host.TENANT_VIEWS, TENANTS],
      [host.ISSUER, ISSUER_PROFILES],
    ]);
  });

  it('offers every token of the host API that no area offers', () => {
    const exported = read(MODULE_METADATA.EXPORTS);

    expect(exported).toEqual(
      expect.arrayContaining([
        host.SERVICES,
        host.SUBSCRIPTIONS,
        host.NODE_EXECUTION,
        host.AUDIT_LOG,
        host.DNS_ZONES,
        host.DNS_ZONE_GRANTS,
        host.DNS_ZONE_OFFERS,
        host.DNS_ZONE_HOSTING,
        host.CUSTOMER_DNS_ACCOUNTS,
        host.SERVICE_HOSTNAMES,
        host.HOSTNAME_LEASES,
        host.HOSTNAME_RECORDS,
        host.USERS,
        host.USER_CONFIRMATION,
        host.CURRENCY_RATES,
        host.PROVIDER_CREDENTIALS,
        host.REGISTRARS,
        host.SERVICE_LIFECYCLE,
        host.TENANT_VIEWS,
        host.ISSUER,
        host.ADDRESS_EMAILS,
        host.SERVICE_MEASUREMENTS,
        host.PROVIDERS,
        host.NODE_AGENTS,
        host.CURRENCY_RATES,
      ]),
    );
    expect(new Set(exported).size).toBe(exported.length);
  });

  it('offers what the documents need from the application', () => {
    expect(read(MODULE_METADATA.EXPORTS)).toEqual(
      expect.arrayContaining([
        documents.DOCUMENT_RECORD_SOURCES,
        documents.REFERENCE_OWNER_SOURCES,
        documents.DOCUMENT_DELIVERY,
      ]),
    );
  });
});
