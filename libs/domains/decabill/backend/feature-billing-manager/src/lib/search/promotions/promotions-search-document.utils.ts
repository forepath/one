import { type TenantSearchDocument, toSearchDocument } from '@decabill/search-api';

import type { PromotionEntity } from '../../entities/promotion.entity';

export function mapPromotionToSearchDocument(promotion: PromotionEntity): TenantSearchDocument {
  return toSearchDocument('promotions', promotion, {
    code: promotion.code,
    name: promotion.name,
    description: promotion.description,
  });
}
