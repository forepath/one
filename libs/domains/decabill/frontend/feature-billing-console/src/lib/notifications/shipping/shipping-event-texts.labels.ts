import type { WebhookEventTexts } from '@forepath/notification-delivery-api';

/** A function, so that the translations are loaded before `$localize` runs. */
export function shippingEventTexts(): WebhookEventTexts {
  return {
    'shipment.delivered': {
      label: $localize`:@@webhookEvent-shipment-delivered-label:Shipment delivered`,
      description: $localize`:@@webhookEvent-shipment-delivered-description:Sent when an administrator marks a shipment as delivered.`,
    },
    'shipment.shipped': {
      label: $localize`:@@webhookEvent-shipment-shipped-label:Shipment shipped`,
      description: $localize`:@@webhookEvent-shipment-shipped-description:Sent when a shipment is handed to the delivery service, with carrier and tracking number.`,
    },
  };
}
