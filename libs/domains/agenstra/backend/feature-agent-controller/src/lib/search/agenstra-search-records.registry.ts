import type { SearchRecordsProvider } from '@forepath/agenstra/backend/util-contributor-host';
import { Injectable } from '@nestjs/common';

/** Records of contributors in the search index. */
@Injectable()
export class AgenstraSearchRecordsRegistry {
  private readonly providers = new Map<string, SearchRecordsProvider>();

  register(provider: SearchRecordsProvider): void {
    this.providers.set(provider.entityType, provider);
  }

  find(entityType: string): SearchRecordsProvider | null {
    return this.providers.get(entityType) ?? null;
  }

  listEntityTypes(): string[] {
    return [...this.providers.keys()];
  }
}
