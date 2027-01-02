import type { SearchIndexSource } from '@forepath/search-index-api';
import type { DataSource } from 'typeorm';

import { MeterEntity } from '../../entities/meter.entity';
import { tenantIndexSource } from '../utils/search-rows.utils';

import { mapMeterToSearchDocument } from './metering-search-document.utils';
import { METERS_SEARCH } from './metering-search.constants';

export const meterIndexSources = (dataSource: DataSource): SearchIndexSource[] => [
  tenantIndexSource(dataSource, METERS_SEARCH, MeterEntity, mapMeterToSearchDocument),
];
