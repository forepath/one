import { type HostQuickSearchSource, ofTenant } from '@forepath/decabill/backend/util-contributor-host';

import { DatevExportEntity } from '../../entities/datev-export.entity';
import { isDatevExportEnabled } from '../../utils/datev-format.util';

export const datevQuickSearchSources = (): HostQuickSearchSource[] => [
  {
    type: 'datev-exports',
    area: 'admin',
    scopes: ['datev:admin'],
    isEnabled: isDatevExportEnabled,
    scoped: (context) => ofTenant(DatevExportEntity, 'entry')(context).andWhere('entry.file_name IS NOT NULL'),
    select: { id: 'entry.id', title: 'entry.file_name', number: 'entry.file_name' },
    columns: ['entry.file_name'],
    orderBy: 'entry.created_at',
    index: { entityType: 'datev-exports', idColumn: 'entry.id', fields: ['fileName'] },
  },
];
