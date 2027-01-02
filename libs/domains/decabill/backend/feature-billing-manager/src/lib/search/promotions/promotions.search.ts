import type { SearchIndexSource } from '@forepath/search-index-api';
import type { DataSource } from 'typeorm';

import { PromotionEntity } from '../../entities/promotion.entity';
import { tenantIndexSource } from '../utils/search-rows.utils';

import { mapPromotionToSearchDocument } from './promotions-search-document.utils';
import { PROMOTIONS_SEARCH } from './promotions-search.constants';

export const promotionIndexSources = (dataSource: DataSource): SearchIndexSource[] => [
  tenantIndexSource(dataSource, PROMOTIONS_SEARCH, PromotionEntity, mapPromotionToSearchDocument),
];
