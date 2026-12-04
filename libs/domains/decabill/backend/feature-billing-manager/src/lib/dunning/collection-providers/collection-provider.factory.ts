import { Injectable, Logger } from '@nestjs/common';

import { DEFAULT_COLLECTION_PROVIDER } from '../constants/collection.constants';

import type { CollectionProvider } from './collection-provider.interface';

/** Registry of collection providers (built-in `manual` plus `DYNAMIC_COLLECTION_PROVIDERS`), like `PostalProviderFactory`. */
@Injectable()
export class CollectionProviderFactory {
  private readonly logger = new Logger(CollectionProviderFactory.name);
  private readonly providers = new Map<string, CollectionProvider>();

  registerProvider(provider: CollectionProvider): void {
    const type = provider.getType();

    if (this.providers.has(type)) {
      this.logger.warn(`Collection provider '${type}' is already registered. Overwriting.`);
    }

    this.providers.set(type, provider);
    this.logger.log(`Registered collection provider: ${type}`);
  }

  /** Registered provider or `null` (unknown types never reach provider code). */
  findProvider(type: string): CollectionProvider | null {
    return this.providers.get(type) ?? null;
  }

  getRegisteredTypes(): string[] {
    return Array.from(this.providers.keys());
  }

  /** Provider type configured for the current tenant (`BILLING_DEFAULT_COLLECTION_PROVIDER`, default `manual`). */
  resolveDefaultType(): string {
    return process.env.BILLING_DEFAULT_COLLECTION_PROVIDER?.trim() || DEFAULT_COLLECTION_PROVIDER;
  }

  /** The current tenant's default provider when registered and configured; otherwise `null`. */
  getDefaultConfiguredProvider(): CollectionProvider | null {
    const provider = this.findProvider(this.resolveDefaultType());

    return provider?.isConfigured() ? provider : null;
  }
}
