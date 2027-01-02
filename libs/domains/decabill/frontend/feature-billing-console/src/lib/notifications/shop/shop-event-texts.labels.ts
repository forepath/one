import type { WebhookEventTexts } from '@forepath/notification-delivery-api';

/** A function, so that the translations are loaded before `$localize` runs. */
export function shopEventTexts(): WebhookEventTexts {
  return {
    'article_order.backordered': {
      label: $localize`:@@webhookEvent-article_order-backordered-label:Article order backordered`,
      description: $localize`:@@webhookEvent-article_order-backordered-description:Sent when a shop order waits for stock (backorder).`,
    },
    'article_order.cancelled': {
      label: $localize`:@@webhookEvent-article_order-cancelled-label:Article order cancelled`,
      description: $localize`:@@webhookEvent-article_order-cancelled-description:Sent when a customer cancels a shop order before it was invoiced.`,
    },
    'article_order.confirmed': {
      label: $localize`:@@webhookEvent-article_order-confirmed-label:Article order confirmed`,
      description: $localize`:@@webhookEvent-article_order-confirmed-description:Sent when a shop order is confirmed and invoiced.`,
    },
    'article_order.created': {
      label: $localize`:@@webhookEvent-article_order-created-label:Article order created`,
      description: $localize`:@@webhookEvent-article_order-created-description:Sent when a customer places a shop order.`,
    },
    'article_order.declined': {
      label: $localize`:@@webhookEvent-article_order-declined-label:Article order declined`,
      description: $localize`:@@webhookEvent-article_order-declined-description:Sent when an administrator declines a shop order.`,
    },
    'article_order.shipped': {
      label: $localize`:@@webhookEvent-article_order-shipped-label:Article order shipped`,
      description: $localize`:@@webhookEvent-article_order-shipped-description:Sent when every article of a shop order is in a dispatched shipment.`,
    },
    'article_order.withdrawn': {
      label: $localize`:@@webhookEvent-article_order-withdrawn-label:Article order withdrawn`,
      description: $localize`:@@webhookEvent-article_order-withdrawn-description:Sent when a customer withdraws a shop order before its fulfilment started.`,
    },
    'checkout.completed': {
      label: $localize`:@@webhookEvent-checkout-completed-label:Checkout completed`,
      description: $localize`:@@webhookEvent-checkout-completed-description:Sent when a customer orders the cart, with the article order and subscriptions placed.`,
    },
  };
}
