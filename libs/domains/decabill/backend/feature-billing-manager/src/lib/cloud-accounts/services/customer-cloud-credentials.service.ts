import {
  CustomerCloudCredentialsMissingError,
  buildStrictProviderDefaults,
  getProvisioningCredentials,
  normalizeStoredProviderDefaults,
  type ProvisioningCredentials,
} from '@forepath/decabill/backend/util-contributor-host';
import { getRequiredTenantId } from '@forepath/decabill/backend/util-tenant-query';
import { BadRequestException, Injectable } from '@nestjs/common';
import { isUUID } from 'class-validator';
import { DataSource } from 'typeorm';

import { CustomerCloudAccountEntity } from '../entities/customer-cloud-account.entity';

/** The parts of a subscription item that decide which provider credentials it uses. */
export interface CredentialSubject {
  customerCloudAccountId?: string | null;
  serviceType?: { providerDefaults?: Record<string, string> | null } | null;
}

/** Thrown when a service's customer cloud account cannot be used (deleted, other provider, resolver missing). */
export class CustomerCloudAccountUnavailableError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'CustomerCloudAccountUnavailableError';
  }
}

/**
 * Resolves the provider credentials of a service: the customer cloud account it runs in (strict, never the platform
 * account's env tokens), else the service type's platform provider defaults (then env), exactly as before.
 *
 * Every provider call of a subscription item (provision, teardown, power actions, suspension, metrics, updates,
 * server type changes, add-ons) goes through this resolver, so a customer cloud service can never act on the
 * platform account by accident.
 */
@Injectable()
export class CustomerCloudCredentialsService {
  constructor(private readonly dataSource: DataSource) {}

  /** The account of a customer cloud item (any tenant: jobs run without request context); null for platform items. */
  async accountOf(
    subject: Pick<CredentialSubject, 'customerCloudAccountId'>,
  ): Promise<CustomerCloudAccountEntity | null> {
    const accountId = subject.customerCloudAccountId?.trim();

    if (!accountId) {
      return null;
    }

    const account = await this.dataSource
      .getRepository(CustomerCloudAccountEntity)
      .findOne({ where: { id: accountId } });

    if (!account) {
      throw new CustomerCloudAccountUnavailableError(`Customer cloud account ${accountId} no longer exists`);
    }

    return account;
  }

  /**
   * Provider defaults map for catalog / availability calls of the item: the account's credentials (strict) or the
   * service type's platform defaults.
   */
  async providerDefaultsFor(subject: CredentialSubject, providerId?: string | null): Promise<Record<string, string>> {
    const account = await this.accountOf(subject);

    if (!account) {
      return normalizeStoredProviderDefaults(subject.serviceType?.providerDefaults ?? undefined);
    }

    if (providerId && account.providerId !== providerId) {
      throw new CustomerCloudAccountUnavailableError(
        `Customer cloud account ${account.id} belongs to provider ${account.providerId}, not ${providerId}`,
      );
    }

    return buildStrictProviderDefaults(account.credentials);
  }

  /** Provisioning credentials of the item for `providerId` (strict for customer cloud items). */
  async credentialsFor(subject: CredentialSubject, providerId: string): Promise<ProvisioningCredentials> {
    return getProvisioningCredentials(providerId, await this.providerDefaultsFor(subject, providerId));
  }

  /**
   * Strict provider defaults of one of the customer's own accounts: order forms read the catalog (server types,
   * regions, OS images, prices) of the account, so the platform needs no credentials of its provider.
   */
  async providerDefaultsOfOwnAccount(params: {
    userId: string | null | undefined;
    accountId: string;
    providerId: string;
  }): Promise<Record<string, string>> {
    const account =
      params.userId && isUUID(params.accountId)
        ? await this.dataSource.getRepository(CustomerCloudAccountEntity).findOne({
            where: { id: params.accountId, tenantId: getRequiredTenantId(), userId: params.userId },
          })
        : null;

    if (!account || account.providerId !== params.providerId) {
      throw new BadRequestException('The selected cloud account was not found');
    }

    return this.providerDefaultsOfAccount(account);
  }

  /** Strict provider defaults of an account (orders, verification). */
  providerDefaultsOfAccount(account: Pick<CustomerCloudAccountEntity, 'credentials'>): Record<string, string> {
    return buildStrictProviderDefaults(account.credentials);
  }
}

/**
 * Credentials of an item when the resolver may be absent (optional injection in older services): platform items keep
 * the service type defaults; customer cloud items fail closed without the resolver.
 */
export async function resolveItemCredentials(
  resolver: CustomerCloudCredentialsService | undefined | null,
  subject: CredentialSubject,
  providerId: string,
): Promise<ProvisioningCredentials> {
  if (subject.customerCloudAccountId) {
    if (!resolver) {
      throw new CustomerCloudCredentialsMissingError(providerId);
    }

    return await resolver.credentialsFor(subject, providerId);
  }

  return getProvisioningCredentials(providerId, subject.serviceType?.providerDefaults ?? undefined);
}

/** Provider defaults of an item when the resolver may be absent (see {@link resolveItemCredentials}). */
export async function resolveItemProviderDefaults(
  resolver: CustomerCloudCredentialsService | undefined | null,
  subject: CredentialSubject,
  providerId?: string | null,
): Promise<Record<string, string>> {
  if (subject.customerCloudAccountId) {
    if (!resolver) {
      throw new CustomerCloudCredentialsMissingError(providerId ?? undefined);
    }

    return await resolver.providerDefaultsFor(subject, providerId);
  }

  return normalizeStoredProviderDefaults(subject.serviceType?.providerDefaults ?? undefined);
}
