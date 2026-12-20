import { Injectable } from '@nestjs/common';

import type { TrustScoreProvider } from './trust-score-provider.interface';
import type { TrustSubjectKind } from './trust-score.types';

@Injectable()
export class TrustScoreProviderRegistry {
  private readonly providers = new Map<string, TrustScoreProvider>();

  register(provider: TrustScoreProvider): void {
    this.providers.set(provider.id, provider);
  }

  /** Providers evaluating the given profile kind (default: customers, the original scope of the registry). */
  getProviders(kind: TrustSubjectKind = 'customer'): TrustScoreProvider[] {
    return Array.from(this.providers.values()).filter((provider) => (provider.kinds ?? ['customer']).includes(kind));
  }
}
