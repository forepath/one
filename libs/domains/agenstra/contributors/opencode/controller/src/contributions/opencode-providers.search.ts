import type { SearchDocument, SearchRecordsProvider } from '@forepath/agenstra/backend/util-contributor-host';
import { Injectable } from '@nestjs/common';

import { OPENCODE_PROVIDERS_SEARCH_TYPE } from '../constants/opencode-providers.constants';
import { OpencodeProvidersRepository } from '../repositories/opencode-providers.repository';
import { toProviderSearchDocument } from '../utils/opencode-providers.utils';

@Injectable()
export class OpencodeProvidersSearch implements SearchRecordsProvider {
  readonly entityType = OPENCODE_PROVIDERS_SEARCH_TYPE;

  constructor(private readonly repository: OpencodeProvidersRepository) {}

  async listDocuments(offset: number, limit: number): Promise<SearchDocument[]> {
    return (await this.repository.listForIndex(offset, limit)).map((row) => toProviderSearchDocument(row));
  }
}
