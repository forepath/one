import { InventoryArticleImageEntity } from '../../inventory/entities/inventory-article-image.entity';
import { ShipmentEntity } from '../../shipments/entities/shipment.entity';

import { ArticleOrderLineEntity } from './article-order-line.entity';
import { ArticleOrderEntity } from './article-order.entity';
import { CustomerDeliveryAddressEntity } from './customer-delivery-address.entity';
import { ServicePlanImageEntity } from './service-plan-image.entity';

export { ArticleOrderEntity } from './article-order.entity';
export { ArticleOrderLineEntity } from './article-order-line.entity';
export { CustomerDeliveryAddressEntity } from './customer-delivery-address.entity';
export { ServicePlanImageEntity } from './service-plan-image.entity';
export { InventoryArticleImageEntity } from '../../inventory/entities/inventory-article-image.entity';
export { ShipmentEntity } from '../../shipments/entities/shipment.entity';

/** Shop, order and shipment tables (TypeORM registration of the app and the billing module). */
export const SHOP_ENTITIES = [
  ArticleOrderEntity,
  ArticleOrderLineEntity,
  CustomerDeliveryAddressEntity,
  InventoryArticleImageEntity,
  ServicePlanImageEntity,
  ShipmentEntity,
];
