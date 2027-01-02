import type { SearchIndexSource } from '@forepath/search-index-api';
import type { DataSource } from 'typeorm';

import { AddonEntity } from '../../entities/addon.entity';
import { ScriptEntity } from '../../entities/script.entity';
import { ServicePlanEntity } from '../../entities/service-plan.entity';
import { ServiceTypeEntity } from '../../entities/service-type.entity';
import { tenantIndexSource } from '../utils/search-rows.utils';

import {
  mapAddonToSearchDocument,
  mapScriptToSearchDocument,
  mapServicePlanToSearchDocument,
  mapServiceTypeToSearchDocument,
} from './catalog-search-document.utils';
import { ADDONS_SEARCH, SCRIPTS_SEARCH, SERVICE_PLANS_SEARCH, SERVICE_TYPES_SEARCH } from './catalog-search.constants';

export const catalogIndexSources = (dataSource: DataSource): SearchIndexSource[] => [
  tenantIndexSource(dataSource, SERVICE_PLANS_SEARCH, ServicePlanEntity, mapServicePlanToSearchDocument),
  tenantIndexSource(dataSource, SERVICE_TYPES_SEARCH, ServiceTypeEntity, mapServiceTypeToSearchDocument),
  tenantIndexSource(dataSource, ADDONS_SEARCH, AddonEntity, mapAddonToSearchDocument),
  tenantIndexSource(dataSource, SCRIPTS_SEARCH, ScriptEntity, mapScriptToSearchDocument),
];
