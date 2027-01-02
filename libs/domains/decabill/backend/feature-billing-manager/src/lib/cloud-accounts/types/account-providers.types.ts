import type {
  BillingProviderModule,
  ProviderDetailDto,
  ProvisioningCredentials,
} from '@forepath/decabill/backend/util-contributor-host';

/** The providers of this installation. Answered by whoever owns the servers. */
export interface AccountProvidersApi {
  list(): ProviderDetailDto[];
  find(providerId: string): ProviderDetailDto | null;
  /** What the provider can do, `null` without code for it. */
  findModule(providerId: string): BillingProviderModule | null;
  /** Whether the credentials see the server. */
  hasServer(providerId: string, reference: string, credentials: ProvisioningCredentials): Promise<boolean>;
}
