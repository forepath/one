import type { SearchIndexSource } from '@forepath/search-index-api';
import type { DataSource } from 'typeorm';

import { DatevExportEntity } from '../../entities/datev-export.entity';
import { tenantIndexSource } from '../utils/search-rows.utils';

import { mapDatevExportToSearchDocument } from './datev-search-document.utils';
import { DATEV_EXPORTS_SEARCH } from './datev-search.constants';

export const datevIndexSources = (dataSource: DataSource): SearchIndexSource[] => [
  tenantIndexSource(dataSource, DATEV_EXPORTS_SEARCH, DatevExportEntity, mapDatevExportToSearchDocument),
];
