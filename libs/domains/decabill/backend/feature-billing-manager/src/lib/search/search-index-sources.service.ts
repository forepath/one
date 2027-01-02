import { SEARCH_INDEX_SOURCES } from '@decabill/search-api';
import type { SearchIndexSource, SearchSourcesApi } from '@forepath/search-index-api';
import { Registrations } from '@forepath/shared/backend/util-contributors';
import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';

import { catalogIndexSources } from './catalog/catalog.search';
import { datevIndexSources } from './datev/datev.search';
import { documentIndexSources } from './documents/documents.search';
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

/** All records that are in the search index. Areas that are libraries add theirs. */
@Injectable()
export class SearchIndexSourcesService implements SearchSourcesApi {
  private readonly sources: readonly SearchIndexSource[];

  constructor(
    dataSource: DataSource,
    private readonly registrations: Registrations,
  ) {
    this.sources = [
      catalogIndexSources,
      datevIndexSources,
      documentIndexSources,
      invoiceIndexSources,
      meterIndexSources,
      offerIndexSources,
      projectIndexSources,
      promotionIndexSources,
      subscriptionIndexSources,
      userIndexSources,
    ].flatMap((sourcesOf) => sourcesOf(dataSource));
  }

  listSources(): readonly SearchIndexSource[] {
    return [
      ...this.sources,
      ...this.registrations.contributions(SEARCH_INDEX_SOURCES).flatMap(({ value }) => [...value.listSources()]),
    ].sort((a, b) => positionOf(a) - positionOf(b));
  }
}
