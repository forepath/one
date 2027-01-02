import type { ShipmentResponseDto } from '../../shipments/dto/shipment.dto';

/** Thin shipment payload: carrier and tracking data and the contents as ids (no address, no e-mail). */
export function toShipmentWebhookPayload(shipment: ShipmentResponseDto): Record<string, unknown> {
  return {
    id: shipment.id,
    shipmentNumber: shipment.shipmentNumber,
    userId: shipment.userId,
    status: shipment.status,
    carrier: shipment.carrier,
    carrierLabel: shipment.carrierLabel,
    trackingNumber: shipment.trackingNumber,
    trackingUrl: shipment.trackingUrl,
    shippedAt: shipment.shippedAt,
    deliveredAt: shipment.deliveredAt,
    items: shipment.items.map((item) => ({
      withdrawalRequestId: item.requestId,
      articleId: item.articleId,
      articleNumber: item.articleNumber,
      quantity: item.quantity,
      articleOrderId: item.articleOrderId,
      subscriptionId: item.subscriptionId,
    })),
    createdAt: shipment.createdAt,
  };
}
