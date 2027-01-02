import { searchRecords, type SearchRecordsProvider } from '@forepath/agenstra/backend/util-contributor-host';
import { accept, type ContributionHost } from '@forepath/shared/backend/util-contributors';

import { AgenstraSearchRecordsRegistry } from '../search/agenstra-search-records.registry';

function registerSearchRecords({ get }: ContributionHost, provider: SearchRecordsProvider): void {
  get(AgenstraSearchRecordsRegistry).register(provider);
}

/** The search index has the records, too. */
export const acceptSearchRecords = accept(searchRecords, registerSearchRecords);
