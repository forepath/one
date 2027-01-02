import type { WebhookEventTexts } from '@forepath/notification-delivery-api';

/** A function, so that the translations are loaded before `$localize` runs. */
export function inventoryEventTexts(): WebhookEventTexts {
  return {
    'article.created': {
      label: $localize`:@@webhookEvent-article-created-label:Article created`,
      description: $localize`:@@webhookEvent-article-created-description:An inventory article was created.`,
    },
    'article.deleted': {
      label: $localize`:@@webhookEvent-article-deleted-label:Article deleted`,
      description: $localize`:@@webhookEvent-article-deleted-description:An inventory article was deleted.`,
    },
    'article.low_stock': {
      label: $localize`:@@webhookEvent-article-low_stock-label:Article stock low`,
      description: $localize`:@@webhookEvent-article-low_stock-description:The stock of an inventory article fell to or below its reorder point.`,
    },
    'article.updated': {
      label: $localize`:@@webhookEvent-article-updated-label:Article updated`,
      description: $localize`:@@webhookEvent-article-updated-description:An inventory article was changed.`,
    },
    'inventory_lending.created': {
      label: $localize`:@@webhookEvent-inventory_lending-created-label:Lending created`,
      description: $localize`:@@webhookEvent-inventory_lending-created-description:An inventory article was lent out.`,
    },
    'inventory_lending.returned': {
      label: $localize`:@@webhookEvent-inventory_lending-returned-label:Lending returned`,
      description: $localize`:@@webhookEvent-inventory_lending-returned-description:A lent inventory article was returned.`,
    },
    'inventory_movement.created': {
      label: $localize`:@@webhookEvent-inventory_movement-created-label:Inventory movement created`,
      description: $localize`:@@webhookEvent-inventory_movement-created-description:A stock movement of an inventory article was recorded.`,
    },
    'warehouse.compartment.created': {
      label: $localize`:@@webhookEvent-warehouse-compartment-created-label:Compartment created`,
      description: $localize`:@@webhookEvent-warehouse-compartment-created-description:Sent when a compartment is created in a warehouse.`,
    },
    'warehouse.compartment.deleted': {
      label: $localize`:@@webhookEvent-warehouse-compartment-deleted-label:Compartment deleted`,
      description: $localize`:@@webhookEvent-warehouse-compartment-deleted-description:Sent when a compartment of a warehouse is deleted.`,
    },
    'warehouse.compartment.updated': {
      label: $localize`:@@webhookEvent-warehouse-compartment-updated-label:Compartment updated`,
      description: $localize`:@@webhookEvent-warehouse-compartment-updated-description:Sent when a compartment of a warehouse is changed.`,
    },
    'warehouse.created': {
      label: $localize`:@@webhookEvent-warehouse-created-label:Warehouse created`,
      description: $localize`:@@webhookEvent-warehouse-created-description:Sent when a warehouse is created.`,
    },
    'warehouse.deleted': {
      label: $localize`:@@webhookEvent-warehouse-deleted-label:Warehouse deleted`,
      description: $localize`:@@webhookEvent-warehouse-deleted-description:Sent when a warehouse is deleted.`,
    },
    'warehouse.updated': {
      label: $localize`:@@webhookEvent-warehouse-updated-label:Warehouse updated`,
      description: $localize`:@@webhookEvent-warehouse-updated-description:Sent when the details of a warehouse are changed.`,
    },
  };
}
