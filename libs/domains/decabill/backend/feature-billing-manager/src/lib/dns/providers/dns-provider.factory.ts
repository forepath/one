import { DEFAULT_DNS_PROVIDER, type DnsProvider } from '@forepath/decabill/backend/util-contributor-host';
import { Injectable, Logger } from '@nestjs/common';

/** Registry of DNS providers (contributors and `DYNAMIC_DNS_PROVIDERS`), like `PostalProviderFactory`. */
@Injectable()
export class DnsProviderFactory {
  private readonly logger = new Logger(DnsProviderFactory.name);
  private readonly providers = new Map<string, DnsProvider>();

  /** From a contributor. A package from the older `DYNAMIC_*` variable with the same type keeps replacing it. */
  contribute(provider: DnsProvider): void {
    if (!this.providers.has(provider.getType())) this.registerProvider(provider);
  }

  registerProvider(provider: DnsProvider): void {
    const type = provider.getType();

    if (!/^[a-z0-9][a-z0-9-]{0,62}$/.test(type)) {
      this.logger.error(`Refusing DNS provider with invalid type '${type}'`);

      return;
    }

    if (this.providers.has(type)) {
      this.logger.warn(`DNS provider '${type}' is already registered. Overwriting.`);
    }

    this.providers.set(type, provider);
    this.logger.log(`Registered DNS provider: ${type}`);
  }

  /** Registered provider or `null` (unknown types never reach provider code). */
  findProvider(type: string | null | undefined): DnsProvider | null {
    return type ? (this.providers.get(type) ?? null) : null;
  }

  getProvider(type: string): DnsProvider {
    const provider = this.findProvider(type);

    if (!provider) {
      const available = Array.from(this.providers.keys()).join(', ');

      throw new Error(`DNS provider '${type}' not found. Available: ${available || 'none'}`);
    }

    return provider;
  }

  getRegisteredTypes(): string[] {
    return Array.from(this.providers.keys());
  }

  list(): DnsProvider[] {
    return Array.from(this.providers.values());
  }

  /** Provider type configured for the current tenant (`BILLING_DEFAULT_DNS_PROVIDER`, default `cloudflare`). */
  resolveDefaultType(): string {
    return process.env.BILLING_DEFAULT_DNS_PROVIDER?.trim() || DEFAULT_DNS_PROVIDER;
  }
}
