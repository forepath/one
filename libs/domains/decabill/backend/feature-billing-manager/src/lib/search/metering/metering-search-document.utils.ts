import { type TenantSearchDocument, toSearchDocument } from '@decabill/search-api';

import type { MeterEntity } from '../../entities/meter.entity';

export function mapMeterToSearchDocument(meter: MeterEntity): TenantSearchDocument {
  return toSearchDocument('meters', meter, {
    key: meter.key,
    name: meter.name,
    description: meter.description,
    unitLabel: meter.unitLabel,
  });
}
