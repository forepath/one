import {
  type HostQuickSearchSource,
  ofTenant,
  type QuickSearchEntity,
} from '@forepath/decabill/backend/util-contributor-host';

import { AddonEntity } from '../../entities/addon.entity';
import { MeterEntity } from '../../entities/meter.entity';
import { ScriptEntity } from '../../entities/script.entity';
import { ServicePlanEntity } from '../../entities/service-plan.entity';
import { ServiceTypeEntity } from '../../entities/service-type.entity';

/** Catalog records: tenant rows with a name, an optional key and a page in the administration. */
function catalog(
  type: 'service-plans' | 'service-types' | 'addons' | 'scripts' | 'meters',
  entity: QuickSearchEntity,
): HostQuickSearchSource {
  const hasKey = type !== 'service-plans';

  return {
    type,
    area: 'admin',
    scopes: ['catalog:admin'],
    scoped: ofTenant(entity, 'entry'),
    select: { id: 'entry.id', title: 'entry.name', ...(hasKey ? { subtitle: 'entry.key' } : {}) },
    columns: ['entry.name', ...(hasKey ? ['entry.key'] : [])],
    orderBy: 'entry.updated_at',
    index: { entityType: type, idColumn: 'entry.id', fields: [...(hasKey ? ['key'] : []), 'name', 'description'] },
  };
}

export const catalogQuickSearchSources = (): HostQuickSearchSource[] => [
  catalog('service-plans', ServicePlanEntity),
  catalog('service-types', ServiceTypeEntity),
  catalog('addons', AddonEntity),
  catalog('scripts', ScriptEntity),
  catalog('meters', MeterEntity),
];
