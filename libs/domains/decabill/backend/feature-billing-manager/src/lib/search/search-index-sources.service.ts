import type { SearchIndexSource, SearchSourcesApi } from '@forepath/search-index-api';
import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';

import { catalogIndexSources } from './catalog/catalog.search';
import { customerIndexSources } from './customers/customers.search';
import { datevIndexSources } from './datev/datev.search';
import { documentIndexSources } from './documents/documents.search';
import { employeeIndexSources } from './employees/employees.search';
import { invoiceIndexSources } from './invoices/invoices.search';
import { meterIndexSources } from './metering/metering.search';
import { offerIndexSources } from './offers/offers.search';
import { projectIndexSources } from './projects/projects.search';
import { promotionIndexSources } from './promotions/promotions.search';
import { SEARCH_INDEX_ORDER } from './search-index.constants';
import { subscriptionIndexSources } from './subscriptions/subscriptions.search';
import { userIndexSources } from './users/users.search';

const positionOf = ({ kind }: SearchIndexSource): number => {
  const position = SEARCH_INDEX_ORDER.indexOf(kind.entityType);

  return position < 0 ? SEARCH_INDEX_ORDER.length : position;
};

/** All records that are in the search index. An area that becomes a library takes its file along. */
@Injectable()
export class SearchIndexSourcesService implements SearchSourcesApi {
  private readonly sources: readonly SearchIndexSource[];

  constructor(dataSource: DataSource) {
    this.sources = [
      catalogIndexSources,
      customerIndexSources,
      datevIndexSources,
      documentIndexSources,
      employeeIndexSources,
      invoiceIndexSources,
      meterIndexSources,
      offerIndexSources,
      projectIndexSources,
      promotionIndexSources,
      subscriptionIndexSources,
      userIndexSources,
    ]
      .flatMap((sourcesOf) => sourcesOf(dataSource))
      .sort((a, b) => positionOf(a) - positionOf(b));
  }

  listSources(): readonly SearchIndexSource[] {
    return this.sources;
  }
}
