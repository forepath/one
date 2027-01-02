import { CUSTOMER_EMAILS, type CustomerEmailsApi } from '@decabill/notifications-api';
import type { OutputLanguage } from '@forepath/shared/backend/util-i18n';
import { Inject, Injectable } from '@nestjs/common';

import type { ShipmentResponseDto } from '../../shipments/dto/shipment.dto';

import { formatShipmentQuantity } from './shipment-quantity.utils';
import { SHIPPING_EMAIL_ROUTING } from './shipping-emails.constants';

@Injectable()
export class ShippingEmailsService {
  constructor(@Inject(CUSTOMER_EMAILS) private readonly emails: CustomerEmailsApi<OutputLanguage>) {}

  /** The shipment is on its way. */
  async publishShipmentShipped(shipment: ShipmentResponseDto): Promise<void> {
    await this.emails.send({
      eventType: 'shipment.shipped',
      userId: shipment.userId,
      routing: SHIPPING_EMAIL_ROUTING['shipment.shipped'],
      templateKey: 'shipment-shipped',
      context: ({ language }) => ({
        shipmentNumber: shipment.shipmentNumber,
        ...(shipment.carrierLabel ? { carrierLabel: shipment.carrierLabel } : {}),
        ...(shipment.trackingNumber ? { trackingNumber: shipment.trackingNumber } : {}),
        ...(shipment.trackingUrl ? { trackingUrl: shipment.trackingUrl } : {}),
        items: shipment.items.map((item) => ({
          name: item.name,
          articleNumber: item.articleNumber,
          quantity: formatShipmentQuantity(item.quantity, language),
        })),
      }),
    });
  }
}
